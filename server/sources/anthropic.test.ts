import assert from 'node:assert/strict';
import { test } from 'node:test';
import { anthropicNews, anthropicResearch } from './anthropic.ts';
import type { FetchContext } from './types.ts';

const post = (slug: string | null, over: Record<string, unknown> = {}) => ({
  _id: Math.random().toString(36),
  title: `Post ${slug}`,
  slug: slug === null ? null : { _type: 'slug', current: slug },
  linkedUrl: null,
  summary: `About ${slug}.`,
  publishedOn: '2026-12-16',
  topicTag: { name: 'Partnerships', topic: 'anthropic' },
  newsCategories: ['announcements'],
  ...over,
});

const page = (posts: unknown[], hasNextPage: boolean) => () => new Response(JSON.stringify({ posts, hasNextPage, total: 292 }));

function fetcher(pages: (() => Response)[]) {
  const urls: string[] = [];
  const headers: Headers[] = [];
  const fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    urls.push(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url);
    headers.push(new Headers(init?.headers));
    const next = pages[urls.length - 1];
    if (!next) throw new Error('no more pages');
    return next();
  }) as typeof globalThis.fetch;
  return { fetch, urls, headers };
}

const context = (fetch: typeof globalThis.fetch, known: string[] = [], firstRun = false): FetchContext => ({
  fetch,
  known: (url) => known.includes(url),
  firstRun,
});

test('builds the post URL from linkedUrl when set, else from the slug', async () => {
  const { fetch, urls, headers } = fetcher([
    page(
      [
        post('model-hardware-standard-arm'),
        post('claude-haiku-5-5', { linkedUrl: '/claude-haiku-5-5', topicTag: null, newsCategories: ['physical-ai'] }),
        post(null, { linkedUrl: 'https://institute.anthropic.com/your-thoughts-on-ai', summary: null, topicTag: null, newsCategories: null }),
        post(null, { title: 'No address' }),
      ],
      false,
    ),
  ]);
  const items = await anthropicNews.fetchItems(context(fetch));

  assert.deepEqual(urls, ['https://www.anthropic.com/listing/news/default/1']);
  assert.equal(headers[0]!.get('user-agent'), 'Mozilla/5.0 (compatible; feed-reader/0.1)');
  assert.deepEqual(items, [
    {
      url: 'https://www.anthropic.com/news/model-hardware-standard-arm',
      title: 'Post model-hardware-standard-arm',
      summary: 'About model-hardware-standard-arm.',
      category: 'Partnerships',
      publishedOn: '2026-12-16',
    },
    { url: 'https://www.anthropic.com/claude-haiku-5-5', title: 'Post claude-haiku-5-5', summary: 'About claude-haiku-5-5.', category: 'Physical ai', publishedOn: '2026-12-16' },
    { url: 'https://institute.anthropic.com/your-thoughts-on-ai', title: 'Post null', summary: null, category: null, publishedOn: '2026-12-16' },
  ]);
});

test('research posts live under /research', async () => {
  const { fetch, urls } = fetcher([page([post('multi-agent-governance')], false)]);
  const items = await anthropicResearch.fetchItems(context(fetch));
  assert.equal(urls[0], 'https://www.anthropic.com/listing/research/default/1');
  assert.equal(items[0]!.url, 'https://www.anthropic.com/research/multi-agent-governance');
});

test('pages on until a page holds a known post, and keeps that whole page', async () => {
  const { fetch, urls } = fetcher([page([post('a'), post('b')], true), page([post('c'), post('d')], true), page([post('e')], true)]);
  const items = await anthropicNews.fetchItems(context(fetch, ['https://www.anthropic.com/news/d']));
  assert.equal(urls.length, 2);
  assert.deepEqual(items.map((i) => i.title), ['Post a', 'Post b', 'Post c', 'Post d']);
});

test('stops when hasNextPage is false', async () => {
  const { fetch, urls } = fetcher([page([post('a')], true), page([post('b')], false), page([post('c')], true)]);
  await anthropicNews.fetchItems(context(fetch));
  assert.equal(urls.length, 2);
});

test('stops at page 5', async () => {
  const pages = Array.from({ length: 7 }, (_, n) => page([post(`p${n}`)], true));
  const { fetch, urls } = fetcher(pages);
  const items = await anthropicNews.fetchItems(context(fetch));
  assert.deepEqual(urls.at(-1), 'https://www.anthropic.com/listing/news/default/5');
  assert.equal(items.length, 5);
});

test('reads page 1 only on the first run', async () => {
  const { fetch, urls } = fetcher([page([post('a')], true), page([post('b')], true)]);
  await anthropicNews.fetchItems(context(fetch, [], true));
  assert.equal(urls.length, 1);
});

test('fails when any page fails, so a gap is never stored as closed', async () => {
  const { fetch } = fetcher([page([post('a')], true), () => new Response('busy', { status: 503 })]);
  await assert.rejects(anthropicNews.fetchItems(context(fetch)), /www\.anthropic\.com answered 503/);
});

test('fails on an unexpected shape', async () => {
  const { fetch } = fetcher([() => new Response(JSON.stringify({ items: [] }))]);
  await assert.rejects(anthropicNews.fetchItems(context(fetch)), /unexpected shape/);
});
