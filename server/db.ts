import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync, type SQLOutputValue } from 'node:sqlite';
import type { SourceItem } from './sources/types.ts';

type Row = Record<string, SQLOutputValue>;

// Each step runs once, in order; `PRAGMA user_version` counts the steps a database has had. Only ever append.
const MIGRATIONS = [
  `
  CREATE TABLE post (
    id INTEGER PRIMARY KEY,
    source TEXT NOT NULL,
    url TEXT NOT NULL UNIQUE,
    title TEXT NOT NULL,
    summary TEXT,
    category TEXT,
    published_on TEXT NOT NULL,
    first_seen_at TEXT NOT NULL,
    read_at TEXT,
    useful_at TEXT
  );
  CREATE INDEX post_published ON post (published_on DESC, id DESC);
  CREATE TABLE source_state (
    source TEXT PRIMARY KEY,
    last_ok_at TEXT,
    last_error TEXT,
    last_error_at TEXT,
    last_count INTEGER
  );
  `,
];

function migrate(db: DatabaseSync) {
  const done = Number(db.prepare('PRAGMA user_version').get()?.user_version ?? 0);
  for (let step = done; step < MIGRATIONS.length; step++) {
    db.exec('BEGIN');
    try {
      db.exec(MIGRATIONS[step]!);
      db.exec(`PRAGMA user_version = ${step + 1}`);
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
  }
}

export interface Post {
  id: number;
  source: string;
  url: string;
  title: string;
  summary: string | null;
  category: string | null;
  publishedOn: string;
  firstSeenAt: string;
  readAt: string | null;
  usefulAt: string | null;
}

export interface SourceState {
  lastOkAt: string | null;
  lastError: string | null;
  lastErrorAt: string | null;
  lastCount: number | null;
}

export type View = 'all' | 'unread' | 'useful';

export interface ListQuery {
  view: View;
  source: string | null;
  search: string;
}

export interface Counts {
  all: number;
  unread: number;
  useful: number;
}

const text = (v: SQLOutputValue | undefined) => (v == null ? null : String(v));

const postOf = (r: Row): Post => ({
  id: Number(r.id),
  source: String(r.source),
  url: String(r.url),
  title: String(r.title),
  summary: text(r.summary),
  category: text(r.category),
  publishedOn: String(r.published_on),
  firstSeenAt: String(r.first_seen_at),
  readAt: text(r.read_at),
  usefulAt: text(r.useful_at),
});

const likePattern = (search: string) => `%${search.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;

export function openStore(path: string) {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path, { timeout: 10_000 });
  db.exec('PRAGMA journal_mode = WAL');
  migrate(db);

  const byUrl = db.prepare('SELECT 1 FROM post WHERE url = ?');
  const byId = db.prepare('SELECT * FROM post WHERE id = ?');
  const anyOfSource = db.prepare('SELECT 1 FROM post WHERE source = ? LIMIT 1');
  const insert = db.prepare(`
    INSERT INTO post (source, url, title, summary, category, published_on, first_seen_at, read_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const update = db.prepare('UPDATE post SET title = ?, summary = ?, category = ? WHERE url = ?');
  const setRead = db.prepare('UPDATE post SET read_at = CASE WHEN ?1 THEN COALESCE(read_at, ?2) END WHERE id = ?3');
  const setUseful = db.prepare('UPDATE post SET useful_at = CASE WHEN ?1 THEN COALESCE(useful_at, ?2) END WHERE id = ?3');
  const readAll = db.prepare('UPDATE post SET read_at = ? WHERE read_at IS NULL');
  const counts = db.prepare(`
    SELECT COUNT(*) AS all_count, COUNT(*) FILTER (WHERE read_at IS NULL) AS unread, COUNT(*) FILTER (WHERE useful_at IS NOT NULL) AS useful
    FROM post
  `);
  const stateOf = db.prepare('SELECT last_ok_at, last_error, last_error_at, last_count FROM source_state WHERE source = ?');
  const saveState = db.prepare(`
    INSERT INTO source_state (source, last_ok_at, last_error, last_error_at, last_count) VALUES (?, ?, ?, ?, ?)
    ON CONFLICT (source) DO UPDATE SET last_ok_at = excluded.last_ok_at, last_error = excluded.last_error,
      last_error_at = excluded.last_error_at, last_count = excluded.last_count
  `);

  const post = (id: number): Post | null => {
    const row = byId.get(id);
    return row ? postOf(row) : null;
  };

  return {
    known: (url: string) => byUrl.get(url) !== undefined,

    hasPosts: (source: string) => anyOfSource.get(source) !== undefined,

    // New URLs are added and known ones get their current title, summary and category. Read and useful marks are never
    // touched. A new post published before `readBefore` starts read. Returns how many posts were new.
    ingest(source: string, items: SourceItem[], at: string, readBefore: string | null = null): number {
      let added = 0;
      db.exec('BEGIN');
      try {
        for (const item of items) {
          if (byUrl.get(item.url)) {
            update.run(item.title, item.summary, item.category, item.url);
            continue;
          }
          const readAt = readBefore !== null && item.publishedOn < readBefore ? at : null;
          insert.run(source, item.url, item.title, item.summary, item.category, item.publishedOn, at, readAt);
          added++;
        }
        db.exec('COMMIT');
      } catch (err) {
        db.exec('ROLLBACK');
        throw err;
      }
      return added;
    },

    post,

    list({ view, source, search }: ListQuery): Post[] {
      const where: string[] = [];
      const params: string[] = [];
      if (view === 'unread') where.push('read_at IS NULL');
      if (view === 'useful') where.push('useful_at IS NOT NULL');
      if (source) {
        where.push('source = ?');
        params.push(source);
      }
      if (search.trim()) {
        where.push("(title LIKE ? ESCAPE '\\' OR summary LIKE ? ESCAPE '\\')");
        params.push(likePattern(search.trim()), likePattern(search.trim()));
      }
      const sql = `SELECT * FROM post ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY published_on DESC, id DESC`;
      return db.prepare(sql).all(...params).map(postOf);
    },

    counts(): Counts {
      const row = counts.get()!;
      return { all: Number(row.all_count), unread: Number(row.unread), useful: Number(row.useful) };
    },

    unreadCount: () => Number(counts.get()!.unread),

    // Returns the post as it is after the change, or null when there is no such post.
    mark(id: number, marks: { read?: boolean; useful?: boolean }, at: string): Post | null {
      if (marks.read !== undefined) setRead.run(marks.read ? 1 : 0, at, id);
      if (marks.useful !== undefined) setUseful.run(marks.useful ? 1 : 0, at, id);
      return post(id);
    },

    readAll: (at: string) => Number(readAll.run(at).changes),

    sourceState(source: string): SourceState {
      const row = stateOf.get(source);
      return {
        lastOkAt: text(row?.last_ok_at),
        lastError: text(row?.last_error),
        lastErrorAt: text(row?.last_error_at),
        lastCount: row?.last_count == null ? null : Number(row.last_count),
      };
    },

    setSourceState(source: string, state: SourceState) {
      saveState.run(source, state.lastOkAt, state.lastError, state.lastErrorAt, state.lastCount);
    },
  };
}

export type Store = ReturnType<typeof openStore>;
