import { execFile } from 'node:child_process';
import { serve } from '@hono/node-server';
import { createApp } from './app.ts';
import {
  BASE_URL,
  DB_PATH,
  FIRST_RUN_UNREAD_DAYS,
  HOST,
  POLL_EVERY_MS,
  PORT,
  RETRY_AFTER_MS,
  SWIFTBAR_PLUGIN,
  SWIFTBAR_REFRESH,
  TICK_MS,
} from './config.ts';
import { openStore } from './db.ts';
import { createPoller } from './poll.ts';
import { SOURCES } from './sources/index.ts';

process.on('unhandledRejection', (err) => console.error('unhandled rejection', err));

const refreshMenu = () => {
  if (!SWIFTBAR_REFRESH) return;
  execFile('/usr/bin/open', ['-g', `swiftbar://refreshplugin?name=${SWIFTBAR_PLUGIN}`], (err) => {
    if (err) console.warn(`SwiftBar refresh failed: ${err.message}`);
  });
};

const store = openStore(DB_PATH);
const poller = createPoller(store, SOURCES, {
  fetch,
  now: Date.now,
  everyMs: POLL_EVERY_MS,
  retryAfterMs: RETRY_AFTER_MS,
  firstRunUnreadDays: FIRST_RUN_UNREAD_DAYS,
  onUnreadChange: refreshMenu,
});
const app = createApp({ store, poller, sources: SOURCES, baseUrl: BASE_URL, now: Date.now, onUnreadChange: refreshMenu });

serve({ fetch: app.fetch, hostname: HOST, port: PORT }, () => {
  console.log(`postwatch listening on ${BASE_URL}`);
  // Catch up now, then look again every half hour: a timer does not run while the Mac sleeps, so the first look after
  // it wakes picks up whatever came due meanwhile.
  void poller.run();
  setInterval(() => void poller.run(), TICK_MS);
});
