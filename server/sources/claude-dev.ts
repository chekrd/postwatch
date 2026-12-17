import { getText } from './http.ts';
import { dayOf, rssItems } from './rss.ts';
import type { Source, SourceItem } from './types.ts';

const FEED = 'https://claude.dev/rss.xml';

export function devItems(xml: string): SourceItem[] {
  return rssItems(xml).flatMap((item) => {
    const publishedOn = dayOf(item.pubDate);
    if (!item.title || !item.link || !publishedOn) return [];
    return [{ url: item.link, title: item.title, summary: item.description || null, category: item.category || null, publishedOn }];
  });
}

export const claudeDev: Source = {
  id: 'claude-dev',
  label: 'claude.dev',
  home: 'https://claude.dev/',
  fetchItems: async ({ fetch }) => devItems(await getText(fetch, FEED)),
};
