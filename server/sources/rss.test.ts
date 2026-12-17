import assert from 'node:assert/strict';
import { test } from 'node:test';
import { articleItems } from './claude-articles.ts';
import { devItems } from './claude-dev.ts';
import { dayOf, decode } from './rss.ts';

const DEV = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0"><channel>
<title>claude.dev Blog</title>
<description>Feed description, not an item.</description>
<item>
<title>Our PRs doubled every 45 days. Here&apos;s how code review kept up.</title>
<link>https://claude.dev/blog/our-prs-doubled-every-45-days/</link>
<guid isPermaLink="true">https://claude.dev/blog/our-prs-doubled-every-45-days/</guid>
<pubDate>Tue, 08 Dec 2026 12:00:00 GMT</pubDate>
<description>How we decide which changes need a &quot;human&quot; reviewer.</description>
<dc:creator>Someone</dc:creator>
<category>Engineering</category>
</item>
<item>
<title><![CDATA[Tips & tricks]]></title>
<link>https://claude.dev/blog/tips/</link>
<pubDate>Fri, 10 Apr 2026 12:00:00 GMT</pubDate>
</item>
<item>
<title>No date</title>
<link>https://claude.dev/blog/no-date/</link>
</item>
</channel></rss>`;

const ARTICLES = `<rss version="2.0"><channel>
  <title>Claude articles</title>
  <item>
    <title>How the Claude Code team uses Artifacts</title>
    <link>https://claude.com/resources/articles/how-the-claude-code-team-uses-artifacts</link>
    <guid>https://claude.com/resources/articles/how-the-claude-code-team-uses-artifacts</guid>
    <pubDate>Wed, 16 Dec 2026 17:28:45 GMT</pubDate>
  </item>
</channel></rss>`;

test('reads claude.dev items with summary and category, and skips undated ones', () => {
  assert.deepEqual(devItems(DEV), [
    {
      url: 'https://claude.dev/blog/our-prs-doubled-every-45-days/',
      title: "Our PRs doubled every 45 days. Here's how code review kept up.",
      summary: 'How we decide which changes need a "human" reviewer.',
      category: 'Engineering',
      publishedOn: '2026-12-08',
    },
    { url: 'https://claude.dev/blog/tips/', title: 'Tips & tricks', summary: null, category: null, publishedOn: '2026-04-10' },
  ]);
});

test('reads claude.com articles, which have no summary', () => {
  assert.deepEqual(articleItems(ARTICLES), [
    {
      url: 'https://claude.com/resources/articles/how-the-claude-code-team-uses-artifacts',
      title: 'How the Claude Code team uses Artifacts',
      summary: null,
      category: 'Article',
      publishedOn: '2026-12-16',
    },
  ]);
});

test('decodes named and numeric entities and leaves unknown ones', () => {
  assert.equal(decode('a &amp; b &#8217; &#x2014; &nbsp;'), 'a & b \u2019 \u2014 &nbsp;');
});

test('a publication date becomes its UTC day', () => {
  assert.equal(dayOf('Wed, 16 Dec 2026 23:30:00 GMT'), '2026-12-16');
  assert.equal(dayOf('not a date'), null);
});
