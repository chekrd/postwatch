import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createApp } from './app.ts';
import { openStore, type Post } from './db.ts';
import { createPoller } from './poll.ts';
import type { FetchContext, Source, SourceItem } from './sources/types.ts';

const NOW = Date.parse('2026-12-17T12:00:00Z');
const HOUR = 3_600_000;
const BASE = 'http://127.0.0.1:7460';

const item = (slug: string, publishedOn: string): SourceItem => ({
  url: `https://example.test/${slug}`,
  title: `Post ${slug}`,
  summary: `About ${slug}`,
  category: 'News',
  publishedOn,
});

const noNetwork = (async () => {
  throw new Error('no network in tests');
}) as typeof fetch;

function setup(fetchItems: Source['fetchItems']) {
  let now = NOW;
  const store = openStore(':memory:');
  const fake: Source = { id: 'fake', label: 'Fake news', home: 'https://example.test/', fetchItems };
  let refreshes = 0;
  const onUnreadChange = () => refreshes++;
  const clock = () => now;
  const poller = createPoller(store, [fake], { fetch: noNetwork, now: clock, everyMs: 3 * HOUR, retryAfterMs: HOUR, firstRunUnreadDays: 14, onUnreadChange });
  const app = createApp({ store, poller, sources: [fake], baseUrl: BASE, now: clock, onUnreadChange });
  return {
    app,
    poller,
    store,
    refreshes: () => refreshes,
    advance: (ms: number) => {
      now += ms;
    },
  };
}

const posts = (store: ReturnType<typeof openStore>) => store.list({ view: 'all', source: null, search: '' });
const local = (path: string, init?: RequestInit) => new Request(`${BASE}${path}`, init);
const postJson = (path: string, body: unknown) =>
  local(path, { method: 'POST', headers: { 'content-type': 'application/json', origin: BASE }, body: JSON.stringify(body) });

test('the first run starts posts older than 14 days read, later runs add every new post unread', async () => {
  const contexts: FetchContext[] = [];
  let answer = [item('new', '2026-12-10'), item('edge', '2026-12-03'), item('old', '2026-11-20')];
  const { store, poller, refreshes, advance } = setup(async (ctx) => {
    contexts.push(ctx);
    return answer;
  });
  await poller.run();

  assert.equal(contexts[0]!.firstRun, true);
  assert.deepEqual(posts(store).map((p) => [p.title, p.readAt === null]), [
    ['Post new', true],
    ['Post edge', true],
    ['Post old', false],
  ]);
  assert.equal(refreshes(), 1);

  answer = [item('gap', '2026-11-01'), item('new', '2026-12-10')];
  advance(3 * HOUR);
  await poller.run();
  assert.equal(contexts[1]!.firstRun, false);
  assert.equal(contexts[1]!.known('https://example.test/new'), true);
  assert.equal(store.post(posts(store).find((p) => p.title === 'Post gap')!.id)!.readAt, null);
  assert.equal(refreshes(), 2);
});

test('a source is fetched again only after 3 hours', async () => {
  let calls = 0;
  const { poller, advance } = setup(async () => {
    calls++;
    return [item(`p${calls}`, '2026-12-16')];
  });
  await poller.run();
  advance(2 * HOUR);
  await poller.run();
  assert.equal(calls, 1);
  advance(HOUR);
  await poller.run();
  assert.equal(calls, 2);
  await poller.run(true);
  assert.equal(calls, 3);
});

test('an empty answer is a failure, shown in status and in the menu, and keeps the posts', async () => {
  let answer: SourceItem[] = [item('a', '2026-12-16')];
  const { app, store, poller, advance, refreshes } = setup(async () => answer);
  await poller.run();
  answer = [];
  advance(3 * HOUR);
  await poller.run();

  assert.equal(posts(store).length, 1);
  assert.equal(refreshes(), 1);
  const status = (await (await app.request(local('/api/status'))).json()) as { unread: number; sources: { id: string; lastError: string; lastOkAt: string }[] };
  assert.equal(status.unread, 1);
  assert.equal(status.sources[0]!.lastError, 'returned no posts');
  assert.equal(status.sources[0]!.lastOkAt, '2026-12-17T12:00:00.000Z');

  const menu = await (await app.request(local('/swiftbar'))).text();
  assert.match(menu, /^1 \| sfimage=newspaper\n/);
  assert.match(menu, /\n⚠ Fake news: last fetch failed just now \| tooltip="returned no posts"\n$/);
});

test('a thrown error is recorded, and the source is retried after an hour', async () => {
  let calls = 0;
  const { store, poller, advance } = setup(async () => {
    calls++;
    throw new Error('example.test answered 503');
  });
  await poller.run();
  advance(30 * 60_000);
  await poller.run();
  assert.equal(calls, 1);
  advance(30 * 60_000);
  await poller.run();
  assert.equal(calls, 2);
  assert.equal(store.sourceState('fake').lastError, 'example.test answered 503');
});

test('/go/<id> marks the post read and redirects to it', async () => {
  const { app, store, poller, refreshes } = setup(async () => [item('a', '2026-12-16')]);
  await poller.run();
  const [post] = posts(store);

  const res = await app.request(local(`/go/${post!.id}`));
  assert.equal(res.status, 302);
  assert.equal(res.headers.get('location'), 'https://example.test/a');
  assert.equal(store.post(post!.id)!.readAt, '2026-12-17T12:00:00.000Z');
  assert.equal(refreshes(), 2);

  await app.request(local(`/go/${post!.id}`));
  assert.equal(refreshes(), 2);
  assert.equal((await app.request(local('/go/999'))).status, 404);
});

test('POST /api/posts/<id> sets and clears the read and useful marks', async () => {
  const { app, store, poller, refreshes } = setup(async () => [item('a', '2026-12-16'), item('b', '2026-12-15')]);
  await poller.run();
  const [a] = posts(store);

  const res = await app.request(postJson(`/api/posts/${a!.id}`, { read: true, useful: true }));
  const body = (await res.json()) as { post: Post; counts: { unread: number; useful: number } };
  assert.equal(res.status, 200);
  assert.equal(body.post.readAt, '2026-12-17T12:00:00.000Z');
  assert.equal(body.post.usefulAt, '2026-12-17T12:00:00.000Z');
  assert.deepEqual(body.counts, { all: 2, unread: 1, useful: 1, skipped: 0 });
  assert.equal(refreshes(), 2);

  await app.request(postJson(`/api/posts/${a!.id}`, { useful: false }));
  assert.equal(refreshes(), 2);
  await app.request(postJson(`/api/posts/${a!.id}`, { read: false }));
  assert.equal(refreshes(), 3);
  assert.deepEqual(store.counts(), { all: 2, unread: 2, useful: 0, skipped: 0 });

  const skipped = (await (await app.request(postJson(`/api/posts/${a!.id}`, { skipped: true }))).json()) as { post: Post; counts: unknown };
  assert.equal(skipped.post.readAt, null);
  assert.equal(skipped.post.skippedAt, '2026-12-17T12:00:00.000Z');
  assert.deepEqual(skipped.counts, { all: 2, unread: 1, useful: 0, skipped: 1 });
  assert.match(await (await app.request(local('/?view=skipped'))).text(), /class="skipped"/);

  assert.equal((await app.request(postJson(`/api/posts/${a!.id}`, { read: 'yes' }))).status, 400);
  assert.equal((await app.request(postJson('/api/posts/999', { read: true }))).status, 404);
});

test('POST /api/read-all reads every post', async () => {
  const { app, store, poller, refreshes } = setup(async () => [item('a', '2026-12-16'), item('b', '2026-12-15')]);
  await poller.run();
  const body = (await (await app.request(postJson('/api/read-all', {}))).json()) as { marked: number };
  assert.equal(body.marked, 2);
  assert.equal(store.unreadCount(), 0);
  assert.equal(refreshes(), 2);
  assert.match(await (await app.request(local('/swiftbar'))).text(), /^ \| sfimage=newspaper\n/);
});

test('the page lists posts with their state and filters by view, source and search', async () => {
  const { app, store, poller } = setup(async () => [item('alpha', '2026-12-16'), item('beta', '2025-10-07')]);
  await poller.run();
  const beta = posts(store).find((p) => p.title === 'Post beta')!;
  store.mark(beta.id, { read: true, useful: true }, '2026-12-17T12:00:00.000Z');

  const page = await (await app.request(local('/'))).text();
  assert.match(page, /<title>Postwatch \(1\)<\/title>/);
  assert.match(page, /class="unread"[^]*?href="\/go\/\d+"[^>]*>Post alpha<\/a>[^]*?Fake news · News[^]*?Dec 16</);
  assert.match(page, /class="read"[^]*?Post beta[^]*?Oct 07 2025[^]*?★/);

  const useful = await (await app.request(local('/?view=useful'))).text();
  assert.doesNotMatch(useful, /Post alpha/);
  assert.match(useful, /Post beta/);
  const search = await (await app.request(local('/?q=alp&source=fake'))).text();
  assert.match(search, /Post alpha/);
  assert.doesNotMatch(search, /Post beta/);
});

test('the page escapes post text', async () => {
  const { app, poller } = setup(async () => [{ ...item('x', '2026-12-16'), title: '<script>alert(1)</script>' }]);
  await poller.run();
  const page = await (await app.request(local('/'))).text();
  assert.match(page, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
});

test('requests under another host name or from another origin are refused', async () => {
  const { app } = setup(async () => [item('a', '2026-12-16')]);
  assert.equal((await app.request('http://rebound.example:7460/swiftbar')).status, 403);
  assert.equal((await app.request(local('/api/read-all', { method: 'POST', headers: { origin: 'https://evil.example' } }))).status, 403);
  assert.equal((await app.request(local('/api/read-all', { method: 'POST' }))).status, 200);
});
