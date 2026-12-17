import type { Store } from './db.ts';
import type { Source } from './sources/types.ts';

export interface PollerDeps {
  fetch: typeof fetch;
  now: () => number;
  everyMs: number;
  retryAfterMs: number;
  firstRunUnreadDays: number;
  onUnreadChange: () => void;
}

const DAY_MS = 86_400_000;

export function createPoller(store: Store, sources: Source[], deps: PollerDeps) {
  const attemptedAt = new Map<string, number>();
  let running: Promise<void> | null = null;

  async function pollOne(source: Source, force: boolean) {
    const state = store.sourceState(source.id);
    const started = deps.now();
    if (!force) {
      if (state.lastOkAt !== null && started - Date.parse(state.lastOkAt) < deps.everyMs) return;
      if (started - (attemptedAt.get(source.id) ?? -Infinity) < deps.retryAfterMs) return;
    }
    attemptedAt.set(source.id, started);
    try {
      const firstRun = !store.hasPosts(source.id);
      const items = await source.fetchItems({ fetch: deps.fetch, known: store.known, firstRun });
      // The Anthropic listings are undocumented; an empty answer means one changed, not that there are no posts.
      if (items.length === 0) throw new Error('returned no posts');
      const at = new Date(deps.now()).toISOString();
      const readBefore = firstRun ? new Date(started - deps.firstRunUnreadDays * DAY_MS).toISOString().slice(0, 10) : null;
      const added = store.ingest(source.id, items, at, readBefore);
      store.setSourceState(source.id, { lastOkAt: at, lastError: null, lastErrorAt: null, lastCount: items.length });
      console.log(`${source.id}: ${items.length} posts, ${added} new`);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      store.setSourceState(source.id, { ...state, lastError: message, lastErrorAt: new Date(deps.now()).toISOString() });
      console.warn(`${source.id} failed: ${message}`);
    }
  }

  async function pollAll(force: boolean) {
    const before = store.unreadCount();
    for (const source of sources) await pollOne(source, force);
    if (store.unreadCount() !== before) deps.onUnreadChange();
  }

  return {
    get polling() {
      return running !== null;
    },
    // Polls the sources that are due, or all of them when forced. A call while a poll runs joins that poll.
    run(force = false): Promise<void> {
      running ??= pollAll(force).finally(() => {
        running = null;
      });
      return running;
    },
  };
}

export type Poller = ReturnType<typeof createPoller>;
