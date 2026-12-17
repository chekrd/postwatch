import { Hono } from 'hono';
import { z } from 'zod';
import type { ListQuery, Marks, Store, View } from './db.ts';
import { swiftbarMenu } from './menu.ts';
import { renderPage } from './page.ts';
import type { Poller } from './poll.ts';
import type { Source } from './sources/types.ts';

export interface AppDeps {
  store: Store;
  poller: Poller;
  sources: Source[];
  baseUrl: string;
  now: () => number;
  onUnreadChange: () => void;
}

const LOCAL_HOSTS = new Set(['127.0.0.1', 'localhost']);
const VIEWS: View[] = ['all', 'unread', 'useful', 'skipped'];

const isLocal = (url: string | undefined) => {
  if (!url) return true;
  try {
    return LOCAL_HOSTS.has(new URL(url).hostname);
  } catch {
    return false;
  }
};

const MarkBody = z.object({ read: z.boolean().optional(), useful: z.boolean().optional(), skipped: z.boolean().optional() }).strict();

export function createApp({ store, poller, sources, baseUrl, now, onUnreadChange }: AppDeps) {
  const app = new Hono();
  const at = () => new Date(now()).toISOString();

  const tracked = <T>(change: () => T): T => {
    const before = store.unreadCount();
    const result = change();
    if (store.unreadCount() !== before) onUnreadChange();
    return result;
  };

  const sourceStates = () => sources.map((s) => ({ id: s.id, label: s.label, home: s.home, ...store.sourceState(s.id) }));

  // The server has no login; it answers only requests made to it under a local name, from pages loaded from this
  // machine, so a website open in the same browser cannot reach it through a DNS name that points here.
  app.use('*', async (c, next) => {
    if (!isLocal(c.req.url) || !isLocal(c.req.header('origin'))) return c.json({ error: 'not allowed' }, 403);
    return next();
  });

  app.get('/', async (c) => {
    const view = VIEWS.find((v) => v === c.req.query('view')) ?? 'all';
    const source = sources.find((s) => s.id === c.req.query('source'))?.id ?? null;
    const query: ListQuery = { view, source, search: (c.req.query('q') ?? '').slice(0, 200) };
    return c.html(await renderPage({ posts: store.list(query), counts: store.counts(), query, sources: sourceStates(), now: now() }));
  });

  app.get('/go/:id', (c) => {
    const id = Number(c.req.param('id'));
    const post = store.post(id);
    if (!post) return c.text('No such post', 404);
    if (post.readAt === null) tracked(() => store.mark(id, { read: true }, at()));
    return c.redirect(post.url, 302);
  });

  app.post('/api/posts/:id', async (c) => {
    const body = MarkBody.safeParse(await c.req.json().catch(() => null));
    if (!body.success) return c.json({ error: 'read, useful and skipped must be true or false' }, 400);
    const marks: Marks = {};
    if (body.data.read !== undefined) marks.read = body.data.read;
    if (body.data.useful !== undefined) marks.useful = body.data.useful;
    if (body.data.skipped !== undefined) marks.skipped = body.data.skipped;
    const post = tracked(() => store.mark(Number(c.req.param('id')), marks, at()));
    if (!post) return c.json({ error: 'no such post' }, 404);
    return c.json({ post, counts: store.counts() });
  });

  app.post('/api/read-all', (c) => {
    const marked = tracked(() => store.readAll(at()));
    return c.json({ marked, counts: store.counts() });
  });

  app.get('/swiftbar', (c) =>
    c.text(swiftbarMenu({ unread: store.unreadCount(), sources: sourceStates(), baseUrl, now: now() }), 200, { 'content-type': 'text/plain; charset=utf-8' }),
  );

  const status = () => ({ polling: poller.polling, unread: store.unreadCount(), sources: sourceStates() });

  app.get('/api/status', (c) => c.json(status()));

  app.post('/api/refresh', (c) => {
    void poller.run(true);
    return c.json(status(), 202);
  });

  return app;
}
