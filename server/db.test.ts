import assert from 'node:assert/strict';
import { test } from 'node:test';
import { openStore } from './db.ts';
import type { SourceItem } from './sources/types.ts';

const item = (slug: string, publishedOn = '2026-12-16', over: Partial<SourceItem> = {}): SourceItem => ({
  url: `https://example.test/${slug}`,
  title: `Post ${slug}`,
  summary: `About ${slug}`,
  category: null,
  publishedOn,
  ...over,
});

const AT = '2026-12-17T10:00:00.000Z';

test('ingest adds new posts, updates known ones and keeps their marks', () => {
  const store = openStore(':memory:');
  assert.equal(store.ingest('s', [item('a'), item('b')], AT), 2);
  const a = store.list({ view: 'all', source: null, search: '' }).find((p) => p.url.endsWith('/a'))!;
  store.mark(a.id, { read: true, useful: true }, AT);

  assert.equal(store.ingest('s', [item('a', '2026-12-16', { title: 'Renamed', category: 'News' }), item('c')], '2026-12-18T10:00:00.000Z'), 1);
  const after = store.post(a.id)!;
  assert.equal(after.title, 'Renamed');
  assert.equal(after.category, 'News');
  assert.equal(after.readAt, AT);
  assert.equal(after.usefulAt, AT);
  assert.equal(after.firstSeenAt, AT);
  assert.deepEqual(store.counts(), { all: 3, unread: 2, useful: 1, skipped: 0 });
});

test('a new post published before readBefore starts read', () => {
  const store = openStore(':memory:');
  store.ingest('s', [item('old', '2026-11-30'), item('edge', '2026-12-03'), item('new', '2026-12-16')], AT, '2026-12-03');
  const read = store.list({ view: 'all', source: null, search: '' }).map((p) => [p.title, p.readAt !== null]);
  assert.deepEqual(read, [
    ['Post new', false],
    ['Post edge', false],
    ['Post old', true],
  ]);
});

test('lists by view, source and search, newest first', () => {
  const store = openStore(':memory:');
  store.ingest('one', [item('alpha', '2026-12-01'), item('beta', '2026-12-02', { summary: '100% useful' })], AT);
  store.ingest('two', [item('gamma', '2026-12-03')], AT);
  const [gamma] = store.list({ view: 'all', source: 'two', search: '' });
  store.mark(gamma!.id, { useful: true }, AT);
  const titles = (q: Parameters<typeof store.list>[0]) => store.list(q).map((p) => p.title);

  assert.deepEqual(titles({ view: 'all', source: null, search: '' }), ['Post gamma', 'Post beta', 'Post alpha']);
  assert.deepEqual(titles({ view: 'useful', source: null, search: '' }), ['Post gamma']);
  assert.deepEqual(titles({ view: 'all', source: 'one', search: '' }), ['Post beta', 'Post alpha']);
  assert.deepEqual(titles({ view: 'all', source: null, search: 'ALPHA' }), ['Post alpha']);
  assert.deepEqual(titles({ view: 'all', source: null, search: '100%' }), ['Post beta']);
  assert.deepEqual(titles({ view: 'all', source: null, search: '0%' }), ['Post beta']);
  assert.deepEqual(titles({ view: 'all', source: null, search: '_' }), []);
});

test('marks can be set and cleared, and read-all reads the rest', () => {
  const store = openStore(':memory:');
  store.ingest('s', [item('a'), item('b')], AT);
  const [b, a] = store.list({ view: 'all', source: null, search: '' });
  assert.equal(store.mark(a!.id, { read: true }, AT)!.readAt, AT);
  assert.equal(store.mark(a!.id, { read: true }, '2026-12-19T00:00:00.000Z')!.readAt, AT);
  assert.equal(store.mark(a!.id, { read: false }, AT)!.readAt, null);
  assert.equal(store.mark(999, { read: true }, AT), null);
  assert.equal(store.readAll(AT), 2);
  assert.equal(store.unreadCount(), 0);
  assert.equal(store.post(b!.id)!.readAt, AT);
});

test('a skipped post is neither unread nor read, until it is opened or put back', () => {
  const store = openStore(':memory:');
  store.ingest('s', [item('a'), item('b'), item('c')], AT);
  const [c, b, a] = store.list({ view: 'all', source: null, search: '' });
  const titles = (view: 'unread' | 'skipped') => store.list({ view, source: null, search: '' }).map((p) => p.title);

  assert.equal(store.mark(a!.id, { skipped: true }, AT)!.skippedAt, AT);
  store.mark(b!.id, { skipped: true }, AT);
  assert.deepEqual(store.counts(), { all: 3, unread: 1, useful: 0, skipped: 2 });
  assert.deepEqual(titles('skipped'), ['Post b', 'Post a']);

  assert.equal(store.readAll(AT), 1);
  assert.equal(store.post(c!.id)!.readAt, AT);
  assert.equal(store.post(a!.id)!.readAt, null);

  const opened = store.mark(a!.id, { read: true }, AT)!;
  assert.deepEqual([opened.readAt, opened.skippedAt], [AT, null]);
  const putBack = store.mark(b!.id, { read: false }, AT)!;
  assert.deepEqual([putBack.readAt, putBack.skippedAt], [null, null]);
  assert.deepEqual(titles('unread'), ['Post b']);
  assert.deepEqual(store.counts(), { all: 3, unread: 1, useful: 0, skipped: 0 });
});

test('keeps source state', () => {
  const store = openStore(':memory:');
  assert.deepEqual(store.sourceState('s'), { lastOkAt: null, lastError: null, lastErrorAt: null, lastCount: null });
  store.setSourceState('s', { lastOkAt: AT, lastError: 'boom', lastErrorAt: AT, lastCount: 3 });
  assert.deepEqual(store.sourceState('s'), { lastOkAt: AT, lastError: 'boom', lastErrorAt: AT, lastCount: 3 });
});
