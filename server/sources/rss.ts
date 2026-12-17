export interface RssItem {
  title: string;
  link: string;
  description: string;
  category: string;
  pubDate: string;
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };

export const decode = (text: string) =>
  text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, name: string) => {
    if (name.startsWith('#x') || name.startsWith('#X')) return String.fromCodePoint(Number.parseInt(name.slice(2), 16));
    if (name.startsWith('#')) return String.fromCodePoint(Number(name.slice(1)));
    return ENTITIES[name.toLowerCase()] ?? whole;
  });

const tag = (item: string, name: string) =>
  new RegExp(`<${name}(?:\\s[^>]*)?>(?:<!\\[CDATA\\[)?([\\s\\S]*?)(?:\\]\\]>)?</${name}>`).exec(item)?.[1]?.trim() ?? '';

export function rssItems(xml: string): RssItem[] {
  return xml
    .split('<item>')
    .slice(1)
    .map((item) => ({
      title: decode(tag(item, 'title')),
      link: decode(tag(item, 'link')),
      description: decode(tag(item, 'description')),
      category: decode(tag(item, 'category')),
      pubDate: tag(item, 'pubDate'),
    }));
}

export function dayOf(pubDate: string): string | null {
  const at = new Date(pubDate);
  return Number.isNaN(at.getTime()) ? null : at.toISOString().slice(0, 10);
}
