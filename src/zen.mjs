// The engine: tabs, reading pages and running steps in them.
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { unwrap, wrap } from './bidi.mjs';
import { OVERLAY, OVERLAY_HIDE } from './page/overlay.mjs';
import * as page from './page/snippets.mjs';
import { words } from './lang.mjs';
import { STATE_DIR, Refused, allowed, audit, bareUrl, hostOf, loadConfig, notify, readJson, requireSite, writeJson } from './policy.mjs';
import { containerNames, endSession, openSession } from './session.mjs';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const SANDBOX = 'claude-in-zen';
const CALL_MS = 45000; // steps stop before MCP clients give up at 60s
const GONE = new Set(['no such node', 'stale element reference', 'no such frame', 'detached shadow root', 'no such element']);
const KEYS = {
  enter: '\uE007', tab: '\uE004', escape: '\uE00C', esc: '\uE00C', backspace: '\uE003', delete: '\uE017', space: ' ',
  up: '\uE013', down: '\uE015', left: '\uE012', right: '\uE014', arrowup: '\uE013', arrowdown: '\uE015', arrowleft: '\uE012', arrowright: '\uE014',
  home: '\uE011', end: '\uE010', pageup: '\uE00E', pagedown: '\uE00F', insert: '\uE016',
  shift: '\uE008', ctrl: '\uE009', control: '\uE009', alt: '\uE00A', option: '\uE00A', cmd: '\uE03D', meta: '\uE03D',
  ...Object.fromEntries(Array.from({ length: 12 }, (_, i) => [`f${i + 1}`, String.fromCharCode(0xe031 + i)])),
};
const NATIVE_VALUE = new Set(['date', 'time', 'datetime-local', 'month', 'week', 'color', 'range']);
const STEP_KINDS = ['goto', 'back', 'reload', 'click', 'type', 'select', 'check', 'key', 'hover', 'wait', 'js', 'read', 'scroll', 'shot', 'upload'];
const ACTS = new Set(['click', 'type', 'select', 'check', 'key', 'hover', 'js', 'upload']);

export function parseKeys(spec) {
  // Pasting would put the user's own clipboard, perhaps a password, into the page.
  if (/(^|\s)((shift|alt|option)\+)*(cmd|meta|ctrl|control)\+((shift|alt|option)\+)*v(\s|$)|shift\+insert/i.test(spec)) throw new Error('pasting the user\'s clipboard is refused; use type');
  return spec.trim().split(/\s+/).map((chord) => (chord === '+' ? ['+'] : chord.split('+')).map((k) => {
    const code = KEYS[k.toLowerCase()] ?? ([...k].length === 1 ? k : null);
    if (code === null) throw new Error('unknown key name. Use Enter, Tab, Escape, ArrowDown, F2, ctrl+a ...; use type for text');
    return code;
  }));
}

export function stepKind(step) {
  const kinds = STEP_KINDS.filter((k) => k in step);
  if ('text' in step && !kinds.length) return 'type'; // {text} types into whatever has focus
  if (kinds.length !== 1) throw new Error(`each step needs exactly one of: ${STEP_KINDS.join(', ')}`);
  return kinds[0];
}

// Whether code is an expression or statements with return. Only compiled here, never run.
export function jsFunction(code) {
  const Async = (async () => {}).constructor;
  try { new Async(`return (${code}\n)`); return `async () => { return (${code}\n) }`; } catch { /* not an expression */ }
  try { new Async(code); } catch (e) { throw new Error(`js doesn't parse: ${e.message}`); }
  return `async () => { ${code}\n }`;
}

// Addresses can carry tokens, so only their hashes are kept on disk.
const pageHash = (url) => createHash('sha256').update(url).digest('base64url').slice(0, 22);

// Tabs get new ids in every session. Give each saved tab its new context, or drop it when that would be a guess.
export function matchTabs(saved, now) {
  const found = new Map(), used = new Set();
  const same = (a, b) => a.uc === b.uc && a.page === b.page;
  const take = (s, n) => { found.set(s.id, n); used.add(n); };
  for (const s of saved) {
    const twins = saved.filter((x) => same(x, s)), here = now.filter((n) => same(n, s));
    if (twins.length === here.length) take(s, here[twins.indexOf(s)]);
  }
  // A tab that went to another page meanwhile keeps its place, if no tab came or went.
  if (saved.length === now.length) {
    saved.forEach((s, i) => { if (!found.has(s.id) && !used.has(now[i]) && now[i].uc === s.uc) take(s, now[i]); });
  }
  return found;
}

export class Zen {
  #session = null; #queue = Promise.resolve(); #idle = null; #tabs = []; #refs = new Map(); #nextRef = 1;
  #watch = null; #ask;

  left = new Set(); // tabs whose keyboard focus went out of the page

  constructor({ ask } = {}) { this.#ask = ask; }

  // One call at a time; the session closes shortly after the last one.
  use(fn) {
    const result = this.#queue.then(async () => {
      clearTimeout(this.#idle);
      this.cfg = loadConfig();
      this.started = Date.now();
      if (this.#session?.bidi.closed) this.#session = null;
      if (!this.#session) await this.#open();
      try { return await fn(); } catch (e) {
        if (e.code === 'session lost') throw new Error('Another tool took over Zen\'s session in the middle of this call. Read the page before repeating anything.');
        throw e;
      } finally {
        if (!this.#session.bidi.closed) await this.#sync().catch(() => {});
        this.#idle = setTimeout(() => { this.#queue = this.#queue.then(() => this.close()); }, this.cfg.idleMs);
      }
    });
    this.#queue = result.catch(() => {});
    return result;
  }

  preflight(container, url, steps = []) {
    return requireSite(loadConfig(), container, url, steps.some((s) => ACTS.has(stepKind(s))) ? 'act' : 'read', this.#ask);
  }

  async #open() {
    const { port, waitMs } = this.cfg;
    const { bidi, profile } = await openSession({ port, waitMs });
    this.#session = { bidi, port };
    this.#watch = null;
    const ucs = (await this.#send('browser.getUserContexts')).userContexts.map((u) => u.userContext);
    const names = containerNames(profile);
    if (names.length !== ucs.length) throw new Error(`Zen has ${ucs.length} containers but its profile lists ${names.length}; refusing to guess which is which.`);
    this.containers = new Map(names.map((n, i) => [n, ucs[i]]));
    const saved = readJson(this.#tabsFile()) ?? { next: 1, tabs: [] };
    this.nextTab = Math.max(this.nextTab ?? 1, saved.next);
    const now = await this.#tree();
    const found = matchTabs(saved.tabs, now);
    this.#tabs = saved.tabs.filter((t) => found.has(t.id)).map((t) => ({ ...t, ...found.get(t.id) }));
    for (const r of this.#refs.values()) r.node = null; // node ids end with a session; refs are found again by role and name
    await this.#sync();
  }

  async close() {
    clearTimeout(this.#idle);
    const s = this.#session;
    this.#session = null;
    if (s) await endSession(s.bidi, s.port);
  }

  #send(method, params, timeout) { return this.#session.bidi.send(method, params, timeout); }
  #tabsFile() { return path.join(STATE_DIR, `tabs-${this.cfg.port}.json`); }
  async #tree() {
    return (await this.#send('browsingContext.getTree', { maxDepth: 0 })).contexts.map((c) => ({ ctx: c.context, uc: c.userContext, url: c.url, page: pageHash(c.url) }));
  }

  async #sync() {
    const now = await this.#tree();
    this.#tabs = now.map((n) => ({ id: `t${0}`, ...this.#tabs.find((t) => t.ctx === n.ctx), ...n }));
    for (const t of this.#tabs) if (t.id === 't0') t.id = `t${this.nextTab++}`;
    const tabs = this.#tabs.map(({ id, uc, page: hash, own }) => ({ id, uc, page: hash, own }));
    writeJson(this.#tabsFile(), { next: this.nextTab, tabs });
  }

  container(tab) { return [...this.containers].find(([, uc]) => uc === tab.uc)?.[0] ?? 'default'; }

  async #run(ctx, fn, args = [], { main = false, timeout = 15000 } = {}) {
    const r = await this.#send('script.callFunction', {
      functionDeclaration: fn, awaitPromise: true, arguments: args.map(wrap), userActivation: main,
      target: main ? { context: ctx } : { context: ctx, sandbox: SANDBOX },
      serializationOptions: { maxDomDepth: 0 },
    }, timeout);
    if (r.type === 'exception') throw new Error(`page error: ${r.exceptionDetails.text}`);
    return unwrap(r.result);
  }

  // ---- tabs

  async listTabs() {
    await this.#sync();
    const lines = await Promise.all(this.#tabs.map(async (t) => {
      const name = this.container(t);
      const own = t.own ? ' (opened by Claude)' : '';
      let host;
      try { host = hostOf(t.url); } catch { return null; }
      if (!allowed(this.cfg, name, t.url, 'read')) return `${t.id} [${name}] ${host} (site not allowed)${own}`;
      const info = await this.#run(t.ctx, page.INFO, [], { timeout: 2000 }).catch(() => null);
      return `${t.id} [${name}] ${bareUrl(t.url)} ${JSON.stringify(info?.[1] ?? '')}${own}`;
    }));
    return `Containers: ${[...this.containers.keys()].join(', ')}\n${lines.filter(Boolean).join('\n')}`;
  }

  // The tab gets selected at once, but Zen may not answer until its window is focused. Showing must not hold up the work.
  async show(tab) {
    await this.#send('browsingContext.activate', { context: tab.ctx }, 2500).catch((e) => { if (e.code !== 'timeout') throw e; });
  }

  async openTab(container = 'default', url, show = this.cfg.show) {
    const uc = this.containers.get(container);
    if (!uc) throw new Error(`No container "${container}". There are: ${[...this.containers.keys()].join(', ')}`);
    if (url) await this.#site({ uc }, url, 'read');
    const { context } = await this.#send('browsingContext.create', { type: 'tab', userContext: uc, background: !show }).catch((e) => {
      if (/getTabBrowser/.test(e.message)) throw new Error('Zen has no open window. Ask the user to open one (Cmd+N).');
      throw e;
    });
    this.#tabs.push({ id: `t${this.nextTab++}`, ctx: context, uc, url: 'about:blank', own: true });
    const tab = this.#tabs.at(-1);
    if (url) this.#tell(tab, url);
    if (url) await this.#goto(tab, url);
    return tab;
  }

  tab(id) {
    const t = this.#tabs.find((x) => x.id === id);
    if (!t) throw new Error(`No tab ${id}. It was closed, or changed while Claude was away. List tabs again.`);
    return t;
  }

  async closeTab(tab) {
    if (!tab.own) throw new Refused(`${tab.id} is the user's tab; only tabs opened by Claude can be closed.`);
    await this.#send('browsingContext.close', { context: tab.ctx });
    this.#tabs = this.#tabs.filter((t) => t !== tab);
    for (const [k, r] of this.#refs) if (r.tab === tab.id) this.#refs.delete(k);
  }

  async #site(tab, url, need) { await requireSite(this.cfg, this.container(tab), url, need, this.#ask); }

  async #urlOf(ctx) {
    return (await this.#send('browsingContext.getTree', { root: ctx, maxDepth: 0 })).contexts[0].url;
  }

  // Checked again before every step: a click or a redirect may have led somewhere else.
  async #check(tab, need) {
    tab.url = await this.#urlOf(tab.ctx);
    await this.#site(tab, tab.url, need);
  }

  // Events of this tab only; the user's own tabs aren't watched or held.
  async #attach(tab) {
    if (this.#watch?.ctx === tab.ctx) return this.#watch;
    const w = (this.#watch = { ctx: tab.ctx, inflight: new Map(), quiet: Date.now(), nav: 0, loading: false, dialogs: [], answer: null, requests: [], errors: [], opened: [] });
    await this.#send('session.subscribe', {
      contexts: [tab.ctx],
      events: ['browsingContext.navigationStarted', 'browsingContext.load', 'browsingContext.navigationFailed',
        'browsingContext.userPromptOpened', 'network.beforeRequestSent', 'network.responseCompleted', 'network.fetchError', 'log.entryAdded'],
    });
    await this.#send('session.subscribe', { events: ['browsingContext.contextCreated'] });
    this.#session.bidi.on((method, p) => {
      if (this.#watch !== w) return;
      if (method === 'browsingContext.contextCreated') { if (p.originalOpener === w.ctx && !p.parent) w.opened.push(p.context); return; }
      const top = (p.context ?? p.source?.context) === w.ctx;
      if (method === 'browsingContext.navigationStarted' && top) { w.nav++; w.loading = true; }
      else if (/\.(load|navigationFailed)$/.test(method) && top) w.loading = false;
      else if (method === 'network.beforeRequestSent') {
        w.inflight.set(p.request.request, Date.now()); w.quiet = Date.now();
      } else if (method === 'network.responseCompleted' || method === 'network.fetchError') {
        w.inflight.delete(p.request.request); w.quiet = Date.now();
        const type = p.request.initiatorType;
        if (type === 'fetch' || type === 'xmlhttprequest' || p.navigation || p.response?.status >= 400 || p.errorText) {
          w.requests.push(`${p.request.method} ${bareUrl(p.request.url)} ${p.response?.status ?? p.errorText}`);
        }
      } else if (method === 'log.entryAdded' && p.level === 'error') w.errors.push(String(p.text).slice(0, 200));
      else if (method === 'browsingContext.userPromptOpened') {
        const yes = w.answer?.accept ?? false;
        w.dialogs.push(`${p.type} ${JSON.stringify(p.message.slice(0, 300))} -> ${yes ? 'accepted' : 'dismissed'}`);
        this.#send('browsingContext.handleUserPrompt', { context: p.context, accept: yes, ...(yes && w.answer.text !== undefined ? { userText: w.answer.text } : {}) }).catch(() => {});
      }
    });
    return w;
  }

  async #goto(tab, url) {
    await this.#attach(tab);
    try { await this.#send('browsingContext.navigate', { context: tab.ctx, url, wait: 'complete' }, 30000); } catch (e) {
      if (e.code !== 'timeout') throw new Error(`Couldn't open ${bareUrl(url)}: ${e.message}`);
    }
    tab.url = await this.#urlOf(tab.ctx);
  }

  async #settle(w, before) {
    await sleep(120);
    const start = Date.now();
    while (w.loading && w.nav > before && Date.now() - start < 15000) {
      await sleep(80);
      // A navigation that became a download or was cancelled never reports a load.
      if (Date.now() - start > 1500 && (await this.#run(w.ctx, page.INFO, [], { timeout: 2000 }).catch(() => []))[2] === 'complete') w.loading = false;
    }
  }

  // ---- showing the user what happens

  #tell(tab, url = tab.url) {
    const host = hostOf(url);
    if (host) notify(this.cfg, `${host} (${this.container(tab)})`);
  }

  // Never a reason for a step to fail: a page may be loading or refuse to be drawn on.
  async #overlay(tab, kind, t) {
    const label = words(this.cfg.lang).doing[kind];
    const top = !t || t.ctx === tab.ctx;
    const args = top ? [label, t ? { node: t.node } : null, kind !== 'hover', true] : [label, { node: t.node }, kind !== 'hover', false];
    if (!top) await this.#run(tab.ctx, OVERLAY, [label, null, false, true], { timeout: 2000 }).catch(() => {});
    const seen = await this.#run(t?.ctx ?? tab.ctx, OVERLAY, args, { timeout: 2000 }).catch(() => false);
    if (t) (tab.drawn ??= new Set()).add(t.ctx);
    if (seen && t) await sleep(420); // let the cursor get there, when someone can see it
  }

  async #overlayHide(tab, remove) {
    for (const ctx of new Set([tab.ctx, ...(tab.drawn ?? [])])) await this.#run(ctx, OVERLAY_HIDE, [remove], { timeout: 2000 }).catch(() => {});
    if (remove) tab.drawn = null;
  }

  // ---- reading

  // Every readable document of the tab, top first: [{ctx, url}], and the frames left out.
  async #frames(tab, only, need = 'read') {
    const [root] = (await this.#send('browsingContext.getTree', { root: tab.ctx })).contexts;
    const docs = [], skipped = [];
    const visit = async (c, parentOk, top) => {
      const blank = /^about:(blank|srcdoc)/.test(c.url);
      if (only && !top && c.url.includes(only)) await this.#site(tab, c.url, need);
      const ok = blank ? parentOk : allowed(this.cfg, this.container(tab), c.url, need);
      if (ok) docs.push({ ctx: c.context, url: c.url, top });
      else skipped.push(c.url);
      for (const k of c.children ?? []) await visit(k, ok, false);
    };
    await visit(root, true, true);
    if (only) {
      const hit = docs.filter((d) => d.url.includes(only));
      if (!hit.length) throw new Error(`No frame whose address contains "${only}". Frames: ${[...docs.map((d) => bareUrl(d.url)), ...skipped.map((u) => `${bareUrl(u)} (not allowed)`)].join(', ')}`);
      return { docs: hit, skipped };
    }
    return { docs, skipped };
  }

  #ref(tab, ctx, node, key, nth, count) {
    for (const [id, r] of this.#refs) if (r.tab === tab.id && r.ctx === ctx && r.node === node.node) { Object.assign(r, { key, nth, count }); return id; }
    const id = `r${this.#nextRef++}`;
    this.#refs.set(id, { tab: tab.id, ctx, node: node.node, key, nth, count });
    if (this.#refs.size > 4000) this.#refs.delete(this.#refs.keys().next().value);
    return id;
  }

  // Lines of one document and the frames in it: {depth, line, node, key, ctx}.
  async #walk(ctx, docs, root = null, depth = 0, max = 3000) {
    const [items, total] = await this.#run(ctx, page.WALK, [max, root, max, 4000, 400, false], { timeout: 20000 });
    const lines = [];
    const count = {};
    for (const [d, line, node, frame, key] of items) {
      if (key) count[key] = (count[key] ?? 0) + 1;
      const item = { depth: depth + d, line, node, key, nth: key && count[key], ctx };
      lines.push(item);
      if (!frame) continue;
      if (docs.some((x) => x.ctx === frame.context)) lines.push(...await this.#walk(frame.context, docs, null, depth + d + 1, max).catch(() => []));
      else item.line += ' [site not allowed]';
    }
    for (const l of lines) if (l.ctx === ctx && l.key) l.count = count[l.key];
    return Object.assign(lines, { more: total - items.length });
  }

  #format(tab, lines, max) {
    const out = [];
    let size = 0;
    for (const l of lines) {
      const text = `${' '.repeat(Math.min(l.depth, 8))}${l.key && l.node ? `${this.#ref(tab, l.ctx, l.node, l.key, l.nth, l.count)} ` : ''}${l.line}`;
      size += text.length + 1;
      if (size > max) { out.push(`[${lines.length - out.length} more lines; use find, a target or a larger max]`); break; }
      out.push(text);
    }
    return out.join('\n');
  }

  async read(tab, { what = 'outline', find, target, frame, max = 6000 } = {}) {
    await this.#check(tab, 'read');
    if (!['outline', 'text', 'table'].includes(what)) throw new Error('read is outline, text or table');
    let { docs, skipped } = await this.#frames(tab, frame);
    let root = null;
    if (target) {
      const t = await this.#locate(tab, target, { frame });
      docs = [docs.find((d) => d.ctx === t.ctx) ?? { ctx: t.ctx, url: '' }];
      root = { node: t.node };
    }
    const head = `${tab.id} ${bareUrl(tab.url)}`;
    if (what === 'outline') {
      const all = await this.#frames(tab);
      let lines = await this.#walk(docs[0].ctx, all.docs, root);
      if (find) lines = lines.filter((l) => l.line.toLowerCase().includes(find.toLowerCase()));
      return `${head}\n${this.#format(tab, lines, max) || (find ? `[nothing matches "${find}"]` : '[empty page]')}`;
    }
    const parts = [];
    for (const d of docs) {
      const from = d.top || docs.length === 1 ? '' : `[frame ${bareUrl(d.url)}]\n`;
      if (what === 'text') {
        const [text, n] = find && !root ? await this.#run(d.ctx, page.TEXT_AROUND, [find, max]) : await this.#run(d.ctx, page.TEXT, [max, root]);
        if (text) parts.push(from + text + (find || n <= max ? '' : `\n[${n - max} more characters]`));
      } else {
        for (const [name, hits, rows, text] of await this.#run(d.ctx, page.TABLES, [find ?? '', max, root])) {
          if (!find || hits) parts.push(`${from}table${name ? ` "${name}"` : ''}: ${find ? `${hits} of ` : ''}${rows} rows\n${text}`);
        }
      }
    }
    if (skipped.length) parts.push(`[frames not allowed: ${[...new Set(skipped.map((u) => bareUrl(u)))].join(', ')}]`);
    return `${head}\n${parts.join('\n') || `[no ${what} found]`}`.slice(0, max + 500);
  }

  // ---- finding elements

  // A target is a ref (r12), css=..., or role and name as in the outline: button "Save".
  async #locate(tab, target, { frame, wait = 5000, need = 'read' } = {}) {
    const end = Date.now() + Math.min(wait, Math.max(0, this.started + CALL_MS - Date.now()));
    for (;;) {
      const hits = await this.#matches(tab, target, frame, need);
      if (hits.length === 1) return hits[0];
      if (hits.length > 1) {
        const refs = hits.slice(0, 8).map((h) => (h.key ? `${this.#ref(tab, h.ctx, { node: h.node }, h.key, h.nth, h.count)}${h.near ? ` (${h.near})` : ''}` : '')).filter(Boolean);
        throw new Error(`${hits.length} elements match ${target}${refs.length ? `: ${refs.join(', ')}. Use a ref` : '. Be more specific'}.`);
      }
      if (Date.now() >= end) throw new Error(`Nothing on the page matches ${target}.`);
      await sleep(250);
    }
  }

  async #matches(tab, target, frame, need) {
    if (/^r\d+$/.test(target)) {
      const r = this.#refs.get(target);
      if (!r || r.tab !== tab.id) throw new Error(`Unknown ref ${target} in ${tab.id}. Read the page again.`);
      const { docs } = await this.#frames(tab, undefined, need);
      if (r.node && docs.some((d) => d.ctx === r.ctx)) {
        try {
          if ((await this.#run(r.ctx, '(el) => el.isConnected', [{ node: r.node }])) === true) return [r];
        } catch (e) { if (!GONE.has(e.code)) throw e; }
      }
      // Re-rendered, or from an earlier session: the same role and name, in the same place among its namesakes.
      const found = (await this.#byKey(docs, (k) => k === r.key)).filter((h) => h.nth === r.nth && h.count === r.count);
      if (found.length !== 1) throw new Error(`${target} (${r.key}) is gone or can't be told apart any more. Read the page again.`);
      Object.assign(r, { ctx: found[0].ctx, node: found[0].node });
      return [r];
    }
    const { docs } = await this.#frames(tab, frame, need);
    if (target.startsWith('css=')) {
      const hits = [];
      for (const d of docs) for (const n of await this.#run(d.ctx, page.QUERY, [target.slice(4)])) hits.push({ ctx: d.ctx, node: n.node });
      return hits;
    }
    const m = /^(\w+)\s+"(.*)"$/s.exec(target.trim());
    if (!m) throw new Error(`"${target}" isn't a target. Use a ref like r12, css=..., or role and name like button "Save".`);
    const [role, name] = [m[1].toLowerCase(), m[2].toLowerCase()];
    const part = (k) => { const i = k.indexOf(' "'); return [k.slice(0, i < 0 ? undefined : i), i < 0 ? '' : JSON.parse(k.slice(i + 1)).toLowerCase()]; };
    const byRole = await this.#byKey(docs, (k) => part(k)[0] === role && part(k)[1].includes(name));
    const exact = byRole.filter((h) => part(h.key)[1] === name);
    return exact.length ? exact : byRole;
  }

  async #byKey(docs, test) {
    const hits = [];
    for (const d of docs) {
      let above = '';
      for (const l of await this.#walk(d.ctx, [])) {
        if (l.key && l.node && test(l.key)) hits.push({ ...l, node: l.node.node, near: above });
        if (!l.key) above = l.line.slice(0, 60);
      }
    }
    return hits;
  }

  // ---- acting

  async #input(ctx, actions) { await this.#send('input.performActions', { context: ctx, actions }, 20000); }

  async #ready(tab, target, o) {
    if (!o?.hover) this.left.delete(tab.id); // the click that follows brings the focus back
    const t = await this.#locate(tab, target, { ...o, need: 'act' });
    const prepare = () => this.#run(t.ctx, page.PREPARE, [{ node: t.node }]);
    let ready = await prepare();
    for (let i = 0; ready[0] === 'ok' && ready[2] && i < 16; i++) { await sleep(300); ready = await prepare(); } // loading masks go away by themselves
    const [state, tag, cover, type, editable, locked] = ready;
    if (state !== 'ok') throw new Error(`${target} is ${state === 'gone' ? 'gone' : 'not visible'}. Read the page again.`);
    if (this.doing) await this.#overlay(tab, this.doing, t);
    return { ...t, tag, cover, type, editable, locked };
  }

  async #pointer(t, { double, button = 'left', hover } = {}) {
    const b = { left: 0, middle: 1, right: 2 }[button];
    const press = [{ type: 'pointerDown', button: b }, { type: 'pointerUp', button: b }];
    await this.#input(t.ctx, [{ type: 'pointer', id: 'mouse', actions: [
      { type: 'pointerMove', x: 0, y: 0, origin: { type: 'element', element: { sharedId: t.node } } },
      ...(hover ? [] : press), ...(double ? press : []),
    ] }]);
  }

  // Keys sent to a page don't reach a frame inside it (Excel Online), so follow the focus down to it.
  async #focused(tab, frame) {
    if (this.left.has(tab.id)) throw new Error('The keyboard focus is outside the page. Click something first.');
    let ctx = (await this.#frames(tab, frame, 'act')).docs[0].ctx;
    const { docs } = await this.#frames(tab, undefined, 'act');
    for (;;) {
      const inner = (await this.#run(ctx, page.FOCUSED_FRAME))?.context;
      if (!inner) return ctx;
      if (!docs.some((d) => d.ctx === inner)) throw new Error('The keyboard focus is in a frame that is not allowed.');
      ctx = inner;
    }
  }

  async #keys(ctx, chords) {
    for (let i = 0; i < chords.length; i += 100) {
      const actions = chords.slice(i, i + 100).flatMap((c) => [
        ...c.map((value) => ({ type: 'keyDown', value })), ...[...c].reverse().map((value) => ({ type: 'keyUp', value })),
      ]);
      await this.#input(ctx, [{ type: 'key', id: 'keyboard', actions }]);
    }
  }

  async #click(tab, target, o = {}) {
    const t = await this.#ready(tab, target, o);
    if (t.cover) throw new Error(`${target} is covered by ${t.cover}. Close what covers it first.`);
    if (t.tag === 'SELECT') throw new Error(`${target} is a dropdown; use select.`);
    await this.#pointer(t, o);
    return t;
  }

  async #type(tab, s) {
    const text = String(s.text ?? '');
    let tabs = 0;
    const tabbed = text.includes('\t');
    const chords = [...text.replace(/\r\n/g, '\n')].flatMap((c) => {
      if (c === '\t') { tabs++; return [[KEYS.tab]]; }
      if (c !== '\n') return [[c]];
      const back = s.grid ? tabs : 0; // Excel Online stays in the last column after Enter
      tabs = 0;
      return [[KEYS.enter], ...Array(back).fill([KEYS.left])];
    });
    if (!s.type) { // into whatever has focus: spreadsheets and canvas editors
      const ctx = await this.#focused(tab, s.frame);
      // A spreadsheet's list of functions lags behind fast typing, and Tab or Enter would then accept a wrong one
      // (=B3*C3 became =B3*CEILING). So formulas go in slowly, with a pause before they are confirmed.
      let stopped = false;
      if (tabbed) await this.#run(ctx, page.TAB_GUARD, [true]);
      try {
        let from = 0, formula = false, start = true;
        for (const [i, [key]] of chords.entries()) {
          const moves = key === KEYS.tab || key === KEYS.enter;
          if (start && key === '=') { await this.#keys(ctx, chords.slice(from, i)); from = i; formula = true; }
          if (formula) {
            if (moves) await sleep(500);
            await this.#keys(ctx, [chords[i]]);
            from = i + 1;
            await sleep(moves ? 100 : 40);
          }
          if (moves) formula = false;
          start = moves || (start && key === KEYS.left);
        }
        await this.#keys(ctx, chords.slice(from));
      } finally {
        if (tabbed) stopped = await this.#run(ctx, page.TAB_GUARD, [false]).catch(() => false);
      }
      if (stopped) throw new Error('What has the focus doesn\'t take tabs, so typing stopped at the first one. Click a cell first, or fill fields one by one.');
      if (s.submit) await this.#keys(ctx, [[KEYS.enter]]);
      return `typed ${text.length} characters`;
    }
    const t = await this.#ready(tab, s.type, s);
    if (t.locked) throw new Error(`${s.type} is disabled or read-only.`);
    const el = { node: t.node };
    if (NATIVE_VALUE.has(t.type)) {
      const v = await this.#run(t.ctx, page.SET_VALUE, [el, text]);
      if (v === null) throw new Error(`Not a valid value for a ${t.type} field.`);
      return `set to ${v}`;
    }
    if (!['INPUT', 'TEXTAREA'].includes(t.tag) && !t.editable) throw new Error(`${s.type} isn't a text field.`);
    if (t.tag === 'INPUT' && /[\n\t]/.test(text)) throw new Error('A one-line field can\'t take line breaks or tabs.');
    await this.#pointer(t);
    await this.#run(t.ctx, page.SELECT_ALL, [el]);
    if (s.append) await this.#keys(t.ctx, [[KEYS.right]]);
    await this.#keys(t.ctx, chords.length || s.append ? chords : [[KEYS.backspace]]);
    await this.#run(t.ctx, page.COMMIT, [el]).catch(() => {}); // the field may be gone already
    const now = await this.#run(t.ctx, page.VALUE, [el]).catch(() => null);
    if (s.submit) await this.#keys(t.ctx, [[KEYS.enter]]);
    const as = now === null || t.type === 'password' || now.replace(/\s/g, '').endsWith(text.replace(/\s/g, '')) ? '' : `; the field now holds ${JSON.stringify(now.slice(0, 80))}`;
    return `typed ${text.length} characters${as}`;
  }

  async #select(tab, s) {
    const t = await this.#ready(tab, s.select, s);
    if (t.tag === 'SELECT') {
      const [ok, got] = await this.#run(t.ctx, page.PICK, [{ node: t.node }, s.option]);
      if (!ok) throw new Error(`No single option "${s.option}". Options: ${got.join(' | ')}`);
      return `chose "${got}"`;
    }
    await this.#pointer(t);
    await this.#click(tab, `option "${s.option}"`, s);
    return `chose "${s.option}"`;
  }

  async #wait(tab, w, watch) {
    const c = w.wait;
    if (typeof c === 'number') { await sleep(Math.min(c, 20000)); return 'waited'; }
    const known = ['text', 'gone', 'url', 'target', 'idle'];
    const kinds = Object.keys(c).filter((k) => known.includes(k));
    if (!kinds.length) throw new Error(`wait needs milliseconds or one of: ${known.join(', ')}`);
    const start = Date.now();
    const end = Math.min(start + (w.timeout ?? c.timeout ?? 15000), this.started + CALL_MS);
    const has = async (text) => {
      const { docs } = await this.#frames(tab, w.frame);
      for (const d of docs) if (await this.#run(d.ctx, page.HAS_TEXT, [text]).catch(() => false)) return true;
      return false;
    };
    const holds = {
      text: () => has(c.text), gone: async () => !(await has(c.gone)),
      url: async () => (await this.#urlOf(tab.ctx)).includes(c.url),
      target: async () => (await this.#matches(tab, c.target, w.frame, 'read').catch(() => [])).length > 0,
      idle: async () => !watch.loading && !watch.inflight.size && Date.now() - watch.quiet >= 500,
    };
    for (;;) {
      let left = null;
      for (const k of kinds) if (!(await holds[k]())) { left = k; break; }
      if (!left) return `ready after ${((Date.now() - start) / 1000).toFixed(1)}s`;
      if (Date.now() > end) throw new Error(`Still waiting for ${left} ${left === 'idle' ? `(${watch.inflight.size} requests running)` : JSON.stringify(c[left])} after ${((Date.now() - start) / 1000).toFixed(0)}s.`);
      await sleep(150);
    }
  }

  async #js(tab, s) {
    const fn = jsFunction(s.js);
    const { docs } = await this.#frames(tab, s.frame, 'act');
    const max = s.max ?? 8000;
    const wrapped = `async () => { const v = await (${fn})();
      if (v === undefined) return "undefined";
      const t = typeof v === "string" ? v : v instanceof Node ? (v.outerHTML ?? v.textContent) : (JSON.stringify(v) ?? String(v));
      return t.length > ${max} ? t.slice(0, ${max}) + "\\n[" + (t.length - ${max}) + " more characters]" : t; }`;
    return this.#run(docs[0].ctx, wrapped, [], { main: true, timeout: Math.max(1000, this.started + CALL_MS - Date.now()) });
  }

  async #upload(tab, s) {
    const real = (f) => fs.realpathSync(f.replace(/^~(?=\/)/, os.homedir()));
    const folders = this.cfg.uploads.map(real);
    const files = (s.files ?? []).map((f) => {
      const file = real(f);
      // Symlinks are resolved first, so one can't lead out of the allowed folders.
      if (!folders.some((d) => file.startsWith(d + path.sep)) || !fs.statSync(file).isFile()) {
        throw new Refused(`${f} isn't in a folder the user allows uploads from ("uploads" in the config). Ask the user.`);
      }
      return file;
    });
    if (!files.length) throw new Error('upload needs files');
    const { docs } = await this.#frames(tab, s.frame, 'act');
    const css = typeof s.upload === 'string' ? s.upload.replace(/^css=/, '') : null;
    const hits = [];
    for (const d of docs) for (const n of await this.#run(d.ctx, page.FILE_INPUTS, [css])) hits.push([d.ctx, n.node]);
    if (hits.length !== 1) throw new Error(`${hits.length} file fields match; there must be exactly one.`);
    await this.#send('input.setFiles', { context: hits[0][0], element: { sharedId: hits[0][1] }, files }).catch((e) => {
      if (/InvalidStateError/.test(e.message)) throw new Error('Zen refuses uploads until the user sets dom.file.createInChild to true in about:config.');
      throw e;
    });
    return `chose ${files.map((f) => path.basename(f)).join(', ')}`;
  }

  async #shot(tab, s) {
    const clip = {};
    if (typeof s.shot === 'string') {
      const t = await this.#locate(tab, s.shot, s);
      if (t.ctx !== tab.ctx) throw new Error('An element screenshot works only outside frames; use shot: true.');
      await this.#run(t.ctx, page.PREPARE, [{ node: t.node }]);
      clip.clip = { type: 'element', element: { sharedId: t.node } };
    }
    if (!s.overlay) await this.#overlayHide(tab, false);
    const { data } = await this.#send('browsingContext.captureScreenshot', { context: tab.ctx, origin: 'viewport', format: { type: 'image/jpeg', quality: 0.7 }, ...clip });
    return data;
  }

  // Films the tab, cursor and frame included, while other steps run. For the pictures in the README; returns stop().
  film(tab, onFrame, size) {
    let on = true;
    const viewport = (v) => this.#send('browsingContext.setViewport', { context: tab.ctx, viewport: v });
    const done = (async () => {
      if (size) await viewport(size);
      while (on) {
        const at = Date.now();
        const r = await this.#send('browsingContext.captureScreenshot', { context: tab.ctx, origin: 'viewport', format: { type: 'image/png' } }, 5000).catch(() => null);
        if (r) onFrame(Buffer.from(r.data, 'base64'), at);
        await sleep(Math.max(10, 90 - (Date.now() - at)));
      }
      if (size) await viewport(null);
    })();
    return () => { on = false; return done; };
  }

  async #step(tab, kind, s, watch, images) {
    switch (kind) {
      case 'goto':
        if (!tab.own) throw new Refused(`${tab.id} is the user's tab, so it isn't sent elsewhere. Open the address in a new tab.`);
        await this.#site(tab, s.goto, 'read');
        await this.#goto(tab, s.goto);
        return `at ${bareUrl(tab.url)}`;
      case 'back': case 'reload': {
        if (!tab.own) throw new Refused(`${tab.id} is the user's tab, so its page isn't replaced.`);
        const before = watch.nav;
        if (kind === 'back') await this.#send('browsingContext.traverseHistory', { context: tab.ctx, delta: -1 });
        else await this.#send('browsingContext.reload', { context: tab.ctx, wait: 'complete' });
        await this.#settle(watch, before);
        return `at ${bareUrl(await this.#urlOf(tab.ctx))}`;
      }
      case 'click': await this.#click(tab, s.click, s); return 'clicked';
      case 'type': return this.#type(tab, s);
      case 'select': return this.#select(tab, s);
      case 'check': {
        const t = await this.#ready(tab, s.check, s), want = s.on ?? true;
        const is = () => this.#run(t.ctx, page.CHECKED, [{ node: t.node }]);
        if ((await is()) !== want) { await this.#pointer(t); await sleep(50); }
        if ((await is()) !== want) throw new Error(`${s.check} didn't become ${want ? 'checked' : 'unchecked'}.`);
        return want ? 'checked' : 'unchecked';
      }
      case 'key': {
        const chords = parseKeys(s.key);
        const ctx = await this.#focused(tab, s.frame);
        if (!chords.some((c) => c.includes(KEYS.tab))) { await this.#keys(ctx, chords); return 'pressed'; }
        for (const c of chords) {
          await this.#keys(await this.#focused(tab, s.frame), [c]);
          if (c.includes(KEYS.tab) && await this.#run(tab.ctx, page.LEFT_PAGE)) {
            this.left.add(tab.id);
            throw new Error('Tab went past the last control, out of the page. Click something before typing.');
          }
        }
        return 'pressed';
      }
      case 'upload': return this.#upload(tab, s);
      case 'hover': await this.#pointer(await this.#ready(tab, s.hover, s), { hover: true }); return 'hovering';
      case 'wait': return this.#wait(tab, s, watch);
      case 'js': return this.#js(tab, s);
      case 'read': return (await this.read(tab, { what: s.read === true ? 'outline' : s.read, ...s })).split('\n').slice(1).join('\n');
      case 'scroll': {
        if (!['up', 'down', 'top', 'bottom'].includes(s.scroll)) {
          const t = await this.#locate(tab, s.scroll, s);
          await this.#run(t.ctx, page.PREPARE, [{ node: t.node }]);
          return 'scrolled to it';
        }
        const { docs } = await this.#frames(tab, s.frame);
        const at = await this.#run(docs[0].ctx, page.SCROLL, [s.scroll]);
        await sleep(150);
        return at ? `at ${at[0]} of ${at[1]}px` : 'nothing scrolls here';
      }
      case 'shot': images.push(await this.#shot(tab, s)); return 'screenshot below';
    }
  }

  // Runs steps in order and reports once: a line per step, then what's new on the page.
  async do(tab, steps, { capture = false, after = 'changes' } = {}) {
    if (!Array.isArray(steps) || !steps.length || steps.length > 50) throw new Error('steps must be a list of 1 to 50 steps');
    const kinds = steps.map((s, i) => { try { return stepKind(s); } catch (e) { throw new Error(`step ${i + 1}: ${e.message}. Nothing was run.`); } });
    this.#tell(tab);
    const w = await this.#attach(tab);
    Object.assign(w, { dialogs: [], requests: [], errors: [], opened: [] });
    const out = [], images = [];
    let before = null, failed = false, acted = false;
    const startUrl = tab.url;
    for (const [i, s] of steps.entries()) {
      const kind = kinds[i], began = Date.now();
      let error;
      try {
        if (Date.now() - this.started > CALL_MS) throw new Error('out of time, so this step wasn\'t started');
        if (kind !== 'goto') await this.#check(tab, ACTS.has(kind) ? 'act' : 'read');
        if (ACTS.has(kind) && !before && after === 'changes') before = await this.#lines(tab).catch(() => null);
        acted ||= ACTS.has(kind);
        this.doing = kind;
        if (kind !== 'goto' && typeof s.wait !== 'number' && hostOf(tab.url) !== null) await this.#overlay(tab, kind);
        w.answer = s.dialog ? { accept: s.dialog !== 'dismiss', text: s.dialog === 'accept' ? undefined : s.dialog } : null;
        const nav = w.nav;
        const said = await this.#step(tab, kind, s, w, images);
        if (ACTS.has(kind)) await this.#settle(w, nav);
        out.push(`${i + 1}. ${kind}: ${said}`);
      } catch (e) {
        if (e.code === 'session lost') throw e;
        error = e;
        failed = true;
        out.push(`${i + 1}. ${kind} FAILED: ${e.message}`);
        if (i + 1 < steps.length) out.push(`Not run: steps ${i + 2} to ${steps.length}.`);
      }
      let host = null;
      try { host = hostOf(tab.url); } catch { /* not a site */ }
      audit({ container: this.container(tab), host, step: kind, ok: !error, ms: Date.now() - began, ...(error ? { error: error.constructor === Refused ? 'refused' : 'failed' } : {}) });
      if (error) break;
    }
    this.doing = null;
    await this.#overlayHide(tab, true);
    if (w.dialogs.length) out.push(...w.dialogs.map((d) => `dialog: ${d}`));
    if (w.opened.length) {
      await this.#sync();
      for (const t of this.#tabs) if (w.opened.includes(t.ctx)) { t.own = true; out.push(`opened a new tab: ${t.id}`); }
    }
    tab.url = await this.#urlOf(tab.ctx).catch(() => tab.url);
    if (acted && after !== 'none' && allowed(this.cfg, this.container(tab), tab.url, 'read')) {
      const lines = await this.#lines(tab).catch(() => []);
      const left = new Map();
      if (bareUrl(startUrl) === bareUrl(tab.url)) for (const l of before ?? []) left.set(l.line, (left.get(l.line) ?? 0) + 1);
      const fresh = lines.filter((l) => { const n = left.get(l.line) ?? 0; if (n) left.set(l.line, n - 1); return !n; });
      const text = this.#format(tab, fresh, 2500);
      out.push(text ? `New on ${bareUrl(tab.url)}:\n${text}` : 'Nothing new on the page.');
    } else if (acted && after !== 'none') out.push(`The tab is now on ${bareUrl(tab.url)}, which isn't allowed, so it wasn't read.`);
    if (capture) out.push(`Requests:\n${w.requests.slice(-40).join('\n') || 'none'}`, `Console errors:\n${w.errors.slice(-10).join('\n') || 'none'}`);
    return { text: `${tab.id}\n${out.join('\n')}`, images, failed };
  }

  async #lines(tab) {
    const { docs } = await this.#frames(tab);
    return this.#walk(tab.ctx, docs, null, 0, 1500);
  }
}
