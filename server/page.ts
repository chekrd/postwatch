import { html, raw } from 'hono/html';
import type { Counts, ListQuery, Post } from './db.ts';

export interface PageSource {
  id: string;
  label: string;
  home: string;
  lastError: string | null;
  lastErrorAt: string | null;
}

export interface PageInput {
  posts: Post[];
  counts: Counts;
  query: ListQuery;
  sources: PageSource[];
  now: number;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function shortDate(day: string, now: number): string {
  const [year, month, date] = day.split('-');
  const label = `${MONTHS[Number(month) - 1] ?? month} ${date}`;
  return Number(year) === new Date(now).getUTCFullYear() ? label : `${label} ${year}`;
}

const STYLE = `
:root { color-scheme: light dark; --muted: #8a8a8a; --accent: #c15f3c; --line: #8884; }
* { box-sizing: border-box; }
body { margin: 0 auto; max-width: 960px; padding: 16px 20px 48px; font: 15px/1.4 -apple-system, BlinkMacSystemFont, sans-serif; }
header { display: flex; flex-wrap: wrap; gap: 12px; align-items: center; padding-bottom: 12px; border-bottom: 1px solid var(--line); }
header h1 { font-size: 18px; margin: 0 8px 0 0; }
nav a { padding: 3px 10px; border-radius: 12px; text-decoration: none; color: inherit; }
nav a.on { background: var(--line); font-weight: 600; }
form { display: flex; gap: 8px; align-items: center; margin: 0; }
input[type=search] { width: 200px; }
button { font: inherit; cursor: pointer; }
.warn { margin: 10px 0 0; padding: 6px 10px; border-radius: 6px; background: #f5a62333; }
ul { list-style: none; margin: 0; padding: 0; }
li { display: grid; grid-template-columns: 20px 1fr auto auto 24px 24px; gap: 4px 12px; padding: 10px 0; border-bottom: 1px solid var(--line); align-items: baseline; }
.dot, .star, .skip { border: 0; background: none; padding: 0; font-size: 14px; color: var(--accent); }
.title { color: inherit; text-decoration: none; }
.title:hover { text-decoration: underline; }
.unread .title { font-weight: 650; }
.read .title, .read .summary, .skipped .title, .skipped .summary { color: var(--muted); }
.skipped .title { text-decoration: line-through; }
.read .dot, .skipped .dot { color: transparent; }
.read .dot:hover, .skipped .dot:hover { color: var(--muted); }
.skip { color: var(--muted); }
.skipped .skip { color: var(--accent); }
.read .skip { visibility: hidden; }
.summary { grid-column: 2 / 7; font-size: 13px; color: var(--muted); margin: 0; }
.meta, .date { font-size: 13px; color: var(--muted); white-space: nowrap; }
.empty { padding: 24px 0; color: var(--muted); }
`;

const SCRIPT = `
const tab = (name) => document.querySelector('[data-count="' + name + '"]');
const setCounts = (counts) => {
  for (const name of ['unread', 'useful', 'skipped']) tab(name).textContent = counts[name];
  document.title = counts.unread ? 'Postwatch (' + counts.unread + ')' : 'Postwatch';
};
const show = (row, post) => {
  const state = post.readAt !== null ? 'read' : post.skippedAt !== null ? 'skipped' : 'unread';
  for (const name of ['unread', 'read', 'skipped']) row.classList.toggle(name, name === state);
  row.dataset.useful = post.usefulAt === null ? '' : '1';
  const star = row.querySelector('.star');
  star.textContent = post.usefulAt === null ? '\\u2606' : '\\u2605';
  star.title = post.usefulAt === null ? 'Mark useful' : 'Remove useful mark';
};
const send = async (url, body) => {
  const res = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body ?? {}) });
  if (!res.ok) throw new Error(url + ' answered ' + res.status);
  return res.json();
};
document.addEventListener('click', async (event) => {
  const target = event.target;
  if (!(target instanceof Element)) return;
  if (target.closest('#read-all')) {
    await send('/api/read-all');
    location.reload();
    return;
  }
  const row = target.closest('[data-id]');
  if (!row) return;
  const id = row.dataset.id;
  if (target.closest('.title')) {
    for (const name of ['unread', 'skipped']) {
      if (!row.classList.contains(name)) continue;
      row.classList.replace(name, 'read');
      const count = tab(name);
      count.textContent = Math.max(0, Number(count.textContent) - 1);
    }
    return;
  }
  const body = target.closest('.dot')
    ? { read: row.classList.contains('unread') }
    : target.closest('.star')
      ? { useful: !row.dataset.useful }
      : target.closest('.skip')
        ? { skipped: !row.classList.contains('skipped') }
        : null;
  if (!body) return;
  const result = await send('/api/posts/' + id, body);
  show(row, result.post);
  setCounts(result.counts);
});
`;

const hrefOf = (query: ListQuery, changes: Partial<ListQuery>) => {
  const next = { ...query, ...changes };
  const params = new URLSearchParams();
  if (next.view !== 'all') params.set('view', next.view);
  if (next.source) params.set('source', next.source);
  if (next.search) params.set('q', next.search);
  const text = params.toString();
  return text ? `/?${text}` : '/';
};

export async function renderPage({ posts, counts, query, sources, now }: PageInput): Promise<string> {
  const labels = new Map(sources.map((s) => [s.id, s.label]));
  const tabs: [ListQuery['view'], string, number | null][] = [
    ['all', 'All', null],
    ['unread', 'Unread', counts.unread],
    ['useful', 'Useful', counts.useful],
    ['skipped', 'Skipped', counts.skipped],
  ];
  const failing = sources.filter((s) => s.lastError !== null);

  const rows = posts.map(
    (p) => html`<li data-id="${p.id}" data-useful="${p.usefulAt === null ? '' : '1'}" class="${p.readAt !== null ? 'read' : p.skippedAt !== null ? 'skipped' : 'unread'}">
  <button class="dot" title="Toggle read">●</button>
  <a class="title" href="/go/${p.id}" target="_blank" rel="noopener">${p.title}</a>
  <span class="meta">${labels.get(p.source) ?? p.source}${p.category ? ` · ${p.category}` : ''}</span>
  <span class="date">${shortDate(p.publishedOn, now)}</span>
  <button class="star" title="${p.usefulAt === null ? 'Mark useful' : 'Remove useful mark'}">${p.usefulAt === null ? '☆' : '★'}</button>
  <button class="skip" title="Not going to read">✕</button>
  ${p.summary ? html`<p class="summary">${p.summary}</p>` : ''}
</li>`,
  );

  const page = await html`<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${counts.unread ? `Postwatch (${counts.unread})` : 'Postwatch'}</title>
<style>${raw(STYLE)}</style>
</head>
<body>
<header>
  <h1>Posts</h1>
  <nav>${tabs.map(
    ([view, label, count]) =>
      html`<a class="${query.view === view ? 'on' : ''}" href="${hrefOf(query, { view })}">${label}${count === null ? '' : html` <span data-count="${view}">${count}</span>`}</a>`,
  )}</nav>
  <form method="get" action="/">
    ${query.view === 'all' ? '' : html`<input type="hidden" name="view" value="${query.view}">`}
    <label>Source <select name="source" onchange="this.form.submit()">
      <option value="">any</option>
      ${sources.map((s) => html`<option value="${s.id}" ${query.source === s.id ? raw('selected') : ''}>${s.label}</option>`)}
    </select></label>
    <input type="search" name="q" placeholder="Search" value="${query.search}">
  </form>
  <button id="read-all">Mark all read</button>
</header>
${failing.map((s) => html`<p class="warn">⚠ <a href="${s.home}">${s.label}</a>: last fetch failed: ${s.lastError}</p>`)}
${posts.length ? html`<ul>${rows}</ul>` : html`<p class="empty">No posts here.</p>`}
<script>${raw(SCRIPT)}</script>
</body>
</html>`;
  return page.toString();
}
