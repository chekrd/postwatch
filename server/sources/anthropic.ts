import { z } from 'zod';
import { MAX_PAGES } from '../config.ts';
import { getJson } from './http.ts';
import type { FetchContext, Source, SourceItem } from './types.ts';

const SITE = 'https://www.anthropic.com';

const Listing = z.object({
  hasNextPage: z.boolean(),
  posts: z.array(
    z.object({
      title: z.string().nullish(),
      slug: z.object({ current: z.string() }).nullish(),
      linkedUrl: z.string().nullish(),
      summary: z.string().nullish(),
      publishedOn: z.string().nullish(),
      topicTag: z.object({ name: z.string() }).nullish(),
      newsCategories: z.array(z.string()).nullish(),
    }),
  ),
});

type Post = z.infer<typeof Listing>['posts'][number];

const capitalized = (slug: string) => {
  const words = slug.replaceAll('-', ' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
};

function itemOf(post: Post, kind: string): SourceItem | null {
  const path = post.linkedUrl || (post.slug?.current ? `/${kind}/${post.slug.current}` : null);
  const title = post.title?.trim();
  if (!path || !title || !post.publishedOn || !/^\d{4}-\d{2}-\d{2}$/.test(post.publishedOn)) return null;
  const firstCategory = post.newsCategories?.[0];
  return {
    url: new URL(path, SITE).href,
    title,
    summary: post.summary?.trim() || null,
    category: post.topicTag?.name ?? (firstCategory ? capitalized(firstCategory) : null),
    publishedOn: post.publishedOn,
  };
}

export async function listingItems(kind: string, { fetch, known, firstRun }: FetchContext): Promise<SourceItem[]> {
  const items = new Map<string, SourceItem>();
  for (let page = 1; ; page++) {
    const parsed = Listing.safeParse(await getJson(fetch, `${SITE}/listing/${kind}/default/${page}`));
    if (!parsed.success) throw new Error(`listing ${kind} page ${page} has an unexpected shape: ${parsed.error.issues[0]?.message ?? 'unknown'}`);
    let reachedKnown = false;
    for (const post of parsed.data.posts) {
      const item = itemOf(post, kind);
      if (!item) continue;
      if (known(item.url)) reachedKnown = true;
      if (!items.has(item.url)) items.set(item.url, item);
    }
    if (firstRun || reachedKnown || !parsed.data.hasNextPage || page >= MAX_PAGES) break;
  }
  return [...items.values()];
}

export const anthropicNews: Source = {
  id: 'anthropic-news',
  label: 'Anthropic news',
  home: `${SITE}/news`,
  fetchItems: (ctx) => listingItems('news', ctx),
};

export const anthropicResearch: Source = {
  id: 'anthropic-research',
  label: 'Anthropic research',
  home: `${SITE}/research`,
  fetchItems: (ctx) => listingItems('research', ctx),
};
