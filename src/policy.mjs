// Which sites Claude may use, the notification that it's working, and the audit log.
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { words } from './lang.mjs';

const home = os.homedir();
export const CONFIG = process.env.CLAUDE_IN_ZEN_CONFIG || path.join(home, '.config/claude-in-zen/config.json');
export const STATE_DIR = process.env.CLAUDE_IN_ZEN_STATE || path.join(home, '.local/state/claude-in-zen');
const GRANTS = path.join(STATE_DIR, 'grants.json');
const AUDIT = path.join(STATE_DIR, 'audit.jsonl');
const DEFAULTS = {
  port: 9222,
  idleMs: 1000, // how long the WebDriver session stays open after a call
  waitMs: 45000, // how long to wait for someone else's session
  uploads: [], // folders whose files may be uploaded; none by default
  access: 'all', // "all": any site except the blocked ones; "listed": only sites, per container
  blocked: [], // sites Claude never opens or reads, e.g. a bank
  show: true, // work in a tab the user sees; false: in the background
  lang: 'en', // language of the label on the page and of the notification: "en" or "pl"
  notify: true, // a macOS notification when Claude starts working in Zen
  prompts: true, // with "listed": ask in a macOS popup about a site that isn't allowed yet
  sites: { '*': { localhost: 'act', '127.0.0.1': 'act' } }, // container -> site -> "read" | "act"; "*" is any container
};

export class Refused extends Error {}

export function readJson(file) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) {
    if (e.code === 'ENOENT' || file.startsWith(STATE_DIR)) return null;
    throw new Error(`${file}: ${e.message}`);
  }
}
export function writeJson(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2) + '\n', { mode: 0o600 });
  fs.renameSync(tmp, file);
}

export const loadConfig = () => ({ ...DEFAULTS, ...readJson(CONFIG) });

export function allow(container, site, level) {
  if (!['read', 'act', null].includes(level)) throw new Error('level must be read or act');
  const cfg = loadConfig();
  const sites = structuredClone(cfg.sites);
  sites[container] ??= {};
  if (level) sites[container][siteName(site)] = level;
  else delete sites[container][siteName(site)];
  writeJson(CONFIG, { ...readJson(CONFIG), sites });
}

export function block(site, on) {
  const own = readJson(CONFIG) ?? {}, name = siteName(site);
  const blocked = [...(own.blocked ?? []).filter((s) => s !== name), ...(on ? [name] : [])];
  writeJson(CONFIG, { ...own, blocked });
  return blocked;
}

export function siteName(text) {
  const host = new URL(/^https?:\/\//.test(text) ? text : `https://${text}`).hostname.replace(/\.$/, '');
  if (host !== 'localhost' && !host.includes('.') && !host.startsWith('[')) throw new Error(`"${text}" isn't a site name`);
  return host;
}

// The host a URL loads from; null for blank pages, which hold nothing. Node and Zen parse URLs by the same standard.
export function hostOf(url) {
  if (/^about:(blank|srcdoc|newtab|home)?$/.test(url.split(/[?#]/)[0])) return null;
  const u = new URL(url);
  if (!/^https?:$/.test(u.protocol)) throw new Refused(`${u.protocol} addresses are not allowed, only http(s).`);
  return u.hostname.replace(/\.$/, '');
}

const enough = (have, need) => have === 'act' || have === need;
const covers = (site, host) => host === site || host.endsWith(`.${site}`);

export function allowed(cfg, container, url, need) {
  const host = hostOf(url);
  if (host === null) return true;
  if ((cfg.blocked ?? []).some((site) => covers(site, host))) return false;
  if (cfg.access === 'all') return true;
  for (const name of [container, '*']) {
    for (const [site, level] of Object.entries(cfg.sites[name] ?? {})) if (covers(site, host) && enough(level, need)) return true;
  }
  return (readJson(GRANTS) ?? []).some((g) => g.until > Date.now() && g.container === container && covers(g.site, host) && enough(g.level, need));
}

const declined = new Map();
const NO = 'No', HOURS = 'For 12 hours', ALWAYS = 'Always';

function popup(message) {
  if (process.platform !== 'darwin') return Promise.resolve(null);
  const script = ['on run argv', 'activate', 'display dialog (item 1 of argv) buttons {"No", "Always", "For 12 hours"} default button "No" '
    + 'with title "claude-in-zen" with icon note giving up after 40', 'end run'];
  return new Promise((done) => execFile('osascript', [...script.flatMap((l) => ['-e', l]), message], { timeout: 45000 }, (e, out) => {
    if (e || /gave up:true/.test(out)) done(null);
    else done(/button returned:([^,\n]*)/.exec(out)?.[1] ?? null);
  }));
}

// Throws Refused unless the site is allowed in this container, or the user allows it now.
export async function requireSite(cfg, container, url, need, ask = popup) {
  if (allowed(cfg, container, url, need)) return;
  const host = hostOf(url);
  if ((cfg.blocked ?? []).some((site) => covers(site, host))) throw new Refused(`${host} is on the user's blocked list. Don't work around it.`);
  const how = `The user can allow it with: claude-in-zen allow "${container}" ${host} ${need}. Don't run that yourself or work around it.`;
  const key = `${container}|${host}|${need}`;
  if (!cfg.prompts || Date.now() - (declined.get(key) ?? 0) < 600000) throw new Refused(`${host} isn't allowed (${need}) in container ${container}. ${how}`);
  const what = need === 'act' ? 'read, click, type and run JavaScript' : 'only read';
  const answer = await ask(`Claude wants to use ${host} in Zen. Allow it?\n\nThis site isn't allowed in this container yet.\n\nContainer: ${container.replace(/[^\p{L}\p{N} ._-]/gu, '').slice(0, 40)}\nClaude will be able to: ${what}.`);
  if (answer === HOURS) {
    const grants = (readJson(GRANTS) ?? []).filter((g) => g.until > Date.now());
    writeJson(GRANTS, [...grants, { container, site: host, level: need, until: Date.now() + 12 * 3600e3 }]);
  } else if (answer === ALWAYS) {
    allow(container, host, need);
    (cfg.sites[container] ??= {})[host] = need;
  } else {
    if (answer === NO) declined.set(key, Date.now());
    throw new Refused(answer === NO ? `The user said no to ${host} in ${container}. ${how}` : `Nobody answered the popup about ${host} in ${container}. ${how}`);
  }
}

let notified = 0;
export function notify(cfg, text) {
  const quiet = Date.now() - notified < 60000; // once per stretch of work
  notified = Date.now();
  if (quiet || !cfg.notify || process.platform !== 'darwin') return;
  execFile('osascript', ['-e', 'on run argv', '-e', 'display notification (item 1 of argv) with title (item 2 of argv)', '-e', 'end run', text, words(cfg.lang).working], () => {});
}

export const bareUrl = (url) => String(url).split(/[?#]/)[0];

// Never typed text, scripts or query strings: only what kind of step ran, where, and how it ended.
export function audit(entry) {
  try {
    fs.mkdirSync(STATE_DIR, { recursive: true, mode: 0o700 });
    fs.appendFileSync(AUDIT, JSON.stringify({ ts: new Date().toISOString(), ...entry }) + '\n', { mode: 0o600 });
  } catch (e) { console.error(`claude-in-zen: audit log: ${e.message}`); }
}
export const auditTail = (n) => { try { return fs.readFileSync(AUDIT, 'utf8').trim().split('\n').slice(-n).join('\n'); } catch { return ''; } };
