import { USER_AGENT } from '../config.ts';

const TIMEOUT_MS = 30_000;

async function get(fetcher: typeof fetch, url: string, accept: string): Promise<Response> {
  const res = await fetcher(url, { headers: { 'user-agent': USER_AGENT, accept }, signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!res.ok) throw new Error(`${new URL(url).hostname} answered ${res.status}`);
  return res;
}

export const getText = async (fetcher: typeof fetch, url: string) => (await get(fetcher, url, 'application/rss+xml, application/xml, */*')).text();

export const getJson = async (fetcher: typeof fetch, url: string): Promise<unknown> => (await get(fetcher, url, 'application/json')).json();
