export interface MenuSource {
  label: string;
  lastError: string | null;
  lastErrorAt: string | null;
}

export interface MenuInput {
  unread: number;
  sources: MenuSource[];
  baseUrl: string;
  now: number;
}

export function ago(at: string | null, now: number): string {
  if (at === null) return '';
  const minutes = Math.max(0, Math.round((now - Date.parse(at)) / 60_000));
  if (minutes < 1) return ' just now';
  if (minutes < 60) return ` ${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 48) return ` ${hours} h ago`;
  return ` ${Math.round(hours / 24)} d ago`;
}

// SwiftBar reads `|` as the start of the parameters and quotes as their delimiters.
const plain = (text: string) => text.replace(/[|"\n\r]/g, ' ').replace(/\s+/g, ' ').trim();

export function swiftbarMenu({ unread, sources, baseUrl, now }: MenuInput): string {
  const lines = [
    `${unread > 0 ? unread : ''} | sfimage=newspaper`,
    '---',
    `Open posts | href=${baseUrl}/`,
    `Mark all read | bash=/usr/bin/curl param1=-fsS param2=-X param3=POST param4=${baseUrl}/api/read-all terminal=false refresh=true`,
  ];
  const failing = sources.filter((s) => s.lastError !== null);
  if (failing.length > 0) {
    lines.push('---');
    for (const s of failing) lines.push(`⚠ ${plain(s.label)}: last fetch failed${ago(s.lastErrorAt, now)} | tooltip="${plain(s.lastError ?? '')}"`);
  }
  return `${lines.join('\n')}\n`;
}
