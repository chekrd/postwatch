import { execFileSync } from 'node:child_process';
import { existsSync, lstatSync, mkdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { DATA_DIR, LOG_PATH, ROOT } from '../server/config.ts';

const LABEL = 'dev.postwatch';
const PLIST = join(homedir(), 'Library', 'LaunchAgents', `${LABEL}.plist`);
const DOMAIN = `gui/${process.getuid!()}`;
const TARGET = `${DOMAIN}/${LABEL}`;
// pnpm's real Node path is versioned and pruned on a devEngines bump; its .bin symlink is re-pointed instead.
const PNPM_NODE = join(ROOT, 'node_modules', '.bin', 'node');
const NODE = existsSync(PNPM_NODE) ? PNPM_NODE : process.execPath;
const PLUGIN_SOURCE = join(ROOT, 'scripts', 'postwatch.1m.sh');
const PLUGIN_DIR = process.env.POSTWATCH_SWIFTBAR_DIR ?? join(homedir(), '.config', 'swiftbar');
const PLUGIN_LINK = join(PLUGIN_DIR, 'postwatch.1m.sh');

const escape = (text: string) => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');

const plist = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>${LABEL}</string>
  <key>ProgramArguments</key>
  <array>
    <string>${escape(NODE)}</string>
    <string>${escape(join(ROOT, 'server', 'main.ts'))}</string>
  </array>
  <key>WorkingDirectory</key><string>${escape(ROOT)}</string>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><dict><key>SuccessfulExit</key><false/></dict>
  <key>StandardOutPath</key><string>${escape(LOG_PATH)}</string>
  <key>StandardErrorPath</key><string>${escape(LOG_PATH)}</string>
</dict>
</plist>
`;

const launchctl = (...args: string[]) => execFileSync('/bin/launchctl', args, { stdio: 'inherit' });

const linked = () => {
  try {
    return lstatSync(PLUGIN_LINK).isSymbolicLink();
  } catch {
    return false;
  }
};

function linkPlugin() {
  mkdirSync(PLUGIN_DIR, { recursive: true });
  if (linked()) rmSync(PLUGIN_LINK);
  if (existsSync(PLUGIN_LINK)) return `${PLUGIN_LINK} exists and is not a link; left as it is`;
  symlinkSync(PLUGIN_SOURCE, PLUGIN_LINK);
  return PLUGIN_LINK;
}

function uninstall() {
  try {
    launchctl('bootout', TARGET);
  } catch {
    // not loaded
  }
  rmSync(PLIST, { force: true });
  if (linked()) rmSync(PLUGIN_LINK);
}

function pid() {
  try {
    const state = execFileSync('/bin/launchctl', ['print', TARGET], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
    return /^\s*pid = (\d+)/m.exec(state)?.[1] ?? null;
  } catch {
    return undefined;
  }
}

switch (process.argv[2]) {
  case 'install': {
    uninstall();
    mkdirSync(DATA_DIR, { recursive: true });
    writeFileSync(PLIST, plist);
    launchctl('bootstrap', DOMAIN, PLIST);
    const plugin = linkPlugin();
    console.log(`installed ${PLIST}\nnode: ${NODE}\nlog: ${LOG_PATH}\nSwiftBar plugin: ${plugin}`);
    break;
  }
  case 'uninstall':
    uninstall();
    console.log('uninstalled');
    break;
  case 'restart':
    launchctl('kickstart', '-k', TARGET);
    break;
  case 'status': {
    const running = pid();
    console.log(running === undefined ? 'not installed' : running ? `running, pid ${running}` : 'stopped');
    break;
  }
  default:
    console.error('usage: service.ts install | uninstall | restart | status');
    process.exit(1);
}
