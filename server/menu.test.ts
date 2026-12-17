import assert from 'node:assert/strict';
import { test } from 'node:test';
import { swiftbarMenu } from './menu.ts';

const NOW = Date.parse('2026-12-17T12:00:00Z');
const BASE = 'http://127.0.0.1:7460';
const ok = { lastError: null, lastErrorAt: null };

test('shows the unread count and the two actions', () => {
  assert.equal(
    swiftbarMenu({ unread: 3, sources: [{ label: 'Anthropic news', ...ok }], baseUrl: BASE, now: NOW }),
    [
      '3 | sfimage=newspaper',
      '---',
      'Open posts | href=http://127.0.0.1:7460/',
      'Mark all read | bash=/usr/bin/curl param1=-fsS param2=-X param3=POST param4=http://127.0.0.1:7460/api/read-all terminal=false refresh=true',
      '',
    ].join('\n'),
  );
});

test('shows no number at 0', () => {
  assert.match(swiftbarMenu({ unread: 0, sources: [], baseUrl: BASE, now: NOW }), /^ \| sfimage=newspaper\n/);
});

test('warns about failing sources only, with the age of the failure', () => {
  const text = swiftbarMenu({
    unread: 1,
    sources: [
      { label: 'Anthropic news', lastError: 'www.anthropic.com answered 503 | "busy"', lastErrorAt: '2026-12-17T10:00:00Z' },
      { label: 'claude.dev', ...ok },
      { label: 'claude.com', lastError: 'returned no posts', lastErrorAt: '2026-12-17T11:55:00Z' },
    ],
    baseUrl: BASE,
    now: NOW,
  });
  const tail = text.trimEnd().split('\n').slice(4);
  assert.deepEqual(tail, [
    '---',
    '⚠ Anthropic news: last fetch failed 2 h ago | tooltip="www.anthropic.com answered 503 busy"',
    '⚠ claude.com: last fetch failed 5 min ago | tooltip="returned no posts"',
  ]);
});
