import { getText } from './http.ts';
import { dayOf, rssItems } from './rss.ts';
import type { Source, SourceItem } from './types.ts';

const FEED = 'https://claude.com/resources/articles/rss.xml';

export function articleItems(xml: string): SourceItem[] {
  return rssItems(xml).flatMap((item) => {
    const publishedOn = dayOf(item.pubDate);
    return item.title && item.link && publishedOn ? [{ url: item.link, title: item.title, summary: null, category: 'Article', publishedOn }] : [];
  });
}

export const claudeArticles: Source = {
  id: 'claude-articles',
  label: 'claude.com',
  home: 'https://claude.com/resources/articles',
  fetchItems: async ({ fetch }) => articleItems(await getText(fetch, FEED)),
};
