import { homedir } from 'node:os';
import { join } from 'node:path';

export const PORT = Number(process.env.POSTWATCH_PORT ?? 7460);
export const HOST = '127.0.0.1';
export const BASE_URL = `http://${HOST}:${PORT}`;

export const ROOT = join(import.meta.dirname, '..');
export const DATA_DIR = process.env.POSTWATCH_DATA_DIR ?? join(homedir(), 'Library', 'Application Support', 'postwatch');
export const DB_PATH = join(DATA_DIR, 'postwatch.db');
export const LOG_PATH = join(DATA_DIR, 'server.log');

export const POLL_EVERY_MS = 3 * 3_600_000;
export const RETRY_AFTER_MS = 3_600_000;
export const TICK_MS = 30 * 60_000;
export const FIRST_RUN_UNREAD_DAYS = 14;
export const MAX_PAGES = 5;

export const SWIFTBAR_PLUGIN = 'postwatch';
export const SWIFTBAR_REFRESH = process.env.POSTWATCH_SWIFTBAR_REFRESH !== '0';

// Outside services get no project or personal name.
export const USER_AGENT = 'Mozilla/5.0 (compatible; feed-reader/0.1)';
