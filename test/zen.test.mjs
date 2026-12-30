import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import test, { after, before } from 'node:test';
import { chrome, launchZen } from './fixture/launch.mjs';
import { startPages } from './fixture/pages.mjs';

let zenApp, web, zen, call, cfgFile;
const root = path.dirname(import.meta.dirname);
const setCfg = (extra) => fs.writeFileSync(cfgFile, JSON.stringify({ port: zenApp.port, access: 'listed', notify: false, prompts: false, sites: { '*': { localhost: 'act' }, Praca: { '127.0.0.1': 'act' } }, ...extra }));

before(async () => {
  [zenApp, web] = await Promise.all([launchZen(), startPages()]);
  cfgFile = process.env.CLAUDE_IN_ZEN_CONFIG = path.join(zenApp.dir, 'config.json');
  process.env.CLAUDE_IN_ZEN_STATE = path.join(zenApp.dir, 'state');
  setCfg();
  const { Zen } = await import('../src/zen.mjs');
  const { callTool } = await import('../src/mcp.mjs');
  zen = new Zen();
  call = (name, args) => callTool(zen, name, args);
}, { timeout: 60000 });
after(async () => { await zen?.close(); web?.stop(); await zenApp?.stop(); });

const go = (container, page, steps, more = {}) => call('zen_do', { container, url: web.main + page, steps, ...more });

test('containers have the right names and separate cookies', async () => {
  assert.match((await call('zen_tabs', { action: 'list' })).text, /Containers: default, Work, Praca, Klient, Klient Admin\n/);
  await call('zen_tabs', { action: 'open', container: 'Praca', url: `${web.main}/cookie?anna` });
  await call('zen_tabs', { action: 'open', container: 'Klient', url: `${web.main}/cookie?ben` });
  await zen.close();
  const ids = await chrome(zenApp.marionette, `return Object.fromEntries([...gBrowser.tabs].map(t => [t.linkedBrowser.currentURI.spec.split('?')[1], t.userContextId]))`);
  assert.equal(ids.anna, 9);
  assert.equal(ids.ben, 6);
  assert.match((await call('zen_read', { container: 'Praca', url: `${web.main}/cookie?anna`, what: 'text' })).text, /cookie: who=anna/);
  assert.match((await call('zen_read', { container: 'Work', url: `${web.main}/cookie?x`, what: 'text' })).text, /cookie: none/);
});

test('fills in and submits a form', async () => {
  const r = await go('Praca', '/form', [
    { type: 'textbox "Imię"', text: 'Łucja Żółć' }, { type: 'textbox "Uwagi"', text: 'raz\ndwa' }, { select: 'select "Kraj"', option: 'Dania' },
    { check: 'checkbox "Zgoda"' }, { type: 'textbox "Data"', text: '2026-12-29' }, { click: 'button "Zapisz"' }]);
  assert.equal(r.failed, false, r.text);
  assert.ok(r.text.replaceAll('\\', '').includes('{"name":"Łucja Żółć","notes":"razndwa","country":"Dania","ok":"on","when":"2026-12-29"}'), r.text);
  const got = await go('Praca', '/form', [{ type: 'css=[name=name]', text: 'Ala', submit: true }, { js: 'document.querySelector("#out").textContent' }]);
  assert.match(got.text, /"name":"Ala"/);
});

test('a form that only listens to change sees the typed text', async (t) => {
  const r = await go('Praca', '/form', [
    { js: 'const n = document.querySelector("[name=name]"); n.addEventListener("change", () => { document.querySelector("#out").textContent = "zmiana: " + n.value; }); return "focus " + document.hasFocus()' },
    { type: 'css=[name=name]', text: 'lv' }, { key: 'Tab' }, { js: 'document.querySelector("#out").textContent' }]);
  t.diagnostic(r.text.match(/focus \w+/)?.[0]);
  assert.match(r.text, /zmiana: lv/, r.text);
});

test('types into a cross-origin frame that only takes keys, like Excel Online', async () => {
  const r = await go('Praca', '/excel', [
    { click: 'application "Grid"', frame: '/grid' }, { text: 'IP\tPowód\n10.1.2.3\tskaner\n', frame: '/grid' },
    { js: 'dump.textContent', frame: '/grid' }]);
  assert.match(r.text, /\{"A1":"IP","B1":"Powód","A2":"10\.1\.2\.3","B2":"skaner"\}/, r.text);
  const followed = await go('Praca', '/excel', [{ click: 'application "Grid"' }, { text: 'bez\twskazania\n' }, { key: 'x' }, { key: 'Enter' }, { js: 'dump.textContent', frame: '/grid' }]);
  assert.match(followed.text, /\{"A1":"bez","B1":"wskazania","A2":"x"\}/, followed.text);
});

test('grid types rows of a sheet from the same column and formulas at a safe pace', async () => {
  const r = await go('Praca', '/sheet', [{ click: 'application "Sheet"' }, { text: 'Kawa\t3\t=B1*2\nSuma\t\t=SUM(C1)\n', grid: true }, { js: 'dump.textContent' }]);
  assert.match(r.text, /\{"A1":"Kawa","B1":"3","C1":"=B1\*2","A2":"Suma","C2":"=SUM\(C1\)"\}/, r.text);
});

test('Tab never carries typed text out of the page into the address bar', async () => {
  const typed = await go('Praca', '/form', [{ js: 'document.querySelector("input").focus()' }, { text: 'raz\tdwa\n' }]);
  assert.match(typed.text, /2\. type FAILED: What has the focus doesn't take tabs/, typed.text);
  const pressed = await go('Praca', '/form', [{ js: 'const all = document.querySelectorAll("a,button,input,select,textarea"); all[all.length - 1].focus()' }, { key: 'Tab Tab Tab Tab Tab' }]);
  assert.match(pressed.text, /2\. key FAILED: Tab went past the last control/, pressed.text);
});

test('waits for AJAX tables and reads only matching rows', async () => {
  const r = await go('Praca', '/ajax', [
    { wait: { text: 'reason 39' } }, { type: 'textbox "IP"', text: '203.0.113.7' }, { click: 'button "Add IP"' },
    { wait: { text: '203.0.113.7' } }, { read: 'table', find: '203.0' }], { capture: true });
  assert.match(r.text, /1 of 41 rows\nIP\tComment\n203\.0\.113\.7\tnew/, r.text);
  assert.match(r.text, /POST http:\/\/localhost:\d+\/slow 200/);
  assert.equal((await go('Praca', '/ajax', [{ wait: { idle: true } }, { read: 'table', find: 'reason 7' }])).failed, false);
});

test('runs JavaScript: expressions, statements, promises, errors, under a strict CSP', async () => {
  const js = async (code) => (await go('Praca', '/form', [{ js: code }], { after: 'none' })).text;
  assert.match(await js('({a: [1, 2]})'), /js: \{"a":\[1,2\]\}/);
  assert.match(await js('const x = await fetch("/slow"); return x.status'), /js: 200/);
  assert.match(await js('nope.x'), /FAILED: page error: ReferenceError/);
});

test('dialogs are dismissed unless accepted; shadow DOM, new tabs, doubles, covers', async () => {
  assert.match((await go('Praca', '/misc', [{ click: 'button "Usuń"' }])).text, /dismissed[\s\S]*zostało/);
  assert.match((await go('Praca', '/misc', [{ click: 'button "Usuń"', dialog: 'accept' }])).text, /accepted[\s\S]*usunięto/);
  assert.match((await go('Praca', '/misc', [{ click: 'button "Cień"' }])).text, /Kliknięty/);
  assert.match((await go('Praca', '/misc', [{ click: 'button "Edytuj"' }])).text, /2 elements match.*r\d+/);
  const mask = 'const c = document.querySelector("#cover"); c.style.display = "block"; setTimeout(() => { c.style.display = "none"; }, 1500)';
  assert.match((await go('Praca', '/misc', [{ js: mask }, { click: 'button "Pod spodem"' }])).text, /2\. click: clicked/);
  assert.match((await go('Praca', '/misc', [{ click: 'button "Zasłoń"' }, { click: 'button "Pod spodem"' }])).text, /2\. click FAILED: .*covered by div#cover/);
  assert.match((await go('Praca', '/misc', [{ click: 'link "Nowa karta"' }])).text, /opened a new tab: t\d+/);
});

test('a site not allowed in this container is neither opened nor read after a click', async () => {
  await assert.rejects(call('zen_read', { container: 'Klient', url: `${web.other}/grid` }), /isn't allowed/);
  const r = await go('Klient', '/misc', [{ click: 'link "Inna strona"' }, { read: 'text' }]);
  assert.match(r.text, /2\. read FAILED: 127\.0\.0\.1 isn't allowed/);
  assert.match(r.text, /so it wasn't read/);
  assert.match((await call('zen_read', { container: 'Klient', url: `${web.main}/excel` })).text, /frame "Workbook" \[site not allowed\]/);
});

test('refs survive the end of a session', async () => {
  const id = (await call('zen_tabs', { action: 'open', container: 'Praca', url: `${web.main}/misc` })).text.split(' ')[0];
  const ref = /(r\d+) button "Cień"/.exec((await call('zen_read', { tab: id })).text)[1];
  const second = [...(await call('zen_read', { tab: id })).text.matchAll(/(r\d+) button "Edytuj"/g)][1][1];
  await zen.close();
  assert.equal((await call('zen_do', { tab: id, steps: [{ click: second }, { click: ref }] })).failed, false);
  await call('zen_tabs', { action: 'close', tab: id });
});

test("the user's tabs can't be closed or sent elsewhere", async () => {
  const list = (await call('zen_tabs', { action: 'list' })).text;
  const theirs = /^(t\d+)(?!.*opened by Claude)/m.exec(list.split('\n').slice(1).join('\n'))?.[1]
    ?? 't1';
  await assert.rejects(call('zen_tabs', { action: 'close', tab: theirs }), /user's tab/);
  assert.match((await call('zen_do', { tab: theirs, steps: [{ goto: web.main }] })).text, /user's tab/);
});

test('shows a frame, a label and a cursor while working, and cleans up', async () => {
  const r = await go('Praca', '/misc', [{ click: 'button "Cień"' }, { shot: true, overlay: true }, { shot: true }]);
  assert.notEqual(r.images[0], r.images[1]);
  if (process.env.CIZ_SHOTS) r.images.forEach((d, i) => fs.writeFileSync(path.join(process.env.CIZ_SHOTS, `overlay${i}.jpg`), Buffer.from(d, 'base64')));
  const kept = await go('Praca', '/misc', [{ click: 'button "Cień"' }], { keep: true });
  const id = kept.text.split('\n')[0];
  await new Promise((ok) => setTimeout(ok, 1500));
  assert.match((await call('zen_do', { tab: id, steps: [{ js: 'document.documentElement.children.length' }] })).text, /js: 3/); // head, body and the frame of this very call
  await call('zen_tabs', { action: 'close', tab: id });
});

test('saves a recipe and runs it with other values', async () => {
  const steps = [{ type: 'textbox "Imię"', text: '{{kto}}' }, { click: 'button "Zapisz"' }];
  assert.match((await go('Praca', '/form', steps, { vars: { kto: 'Ala' }, save: 'zapis' })).text, /Ala[\s\S]*Saved as recipe "zapis"/);
  assert.match((await call('zen_do', { recipe: 'zapis', vars: { kto: 'Ola' } })).text, /name\\*":\\*"Ola/);
  await assert.rejects(call('zen_do', { recipe: 'zapis' }), /need vars: kto/);
  await go('Praca', '/form', [{ js: '1' }], { after: 'none', save: 'cichy' });
  assert.doesNotMatch((await call('zen_do', { recipe: 'cichy' })).text, /Zamówienie/);
  assert.match((await call('zen_tabs', { action: 'list' })).text, /Recipes: .*zapis/);
});

test('uploads only from allowed folders', async () => {
  const dir = path.join(zenApp.dir, 'up');
  fs.mkdirSync(dir);
  fs.writeFileSync(path.join(dir, 'a.txt'), 'abc');
  fs.symlinkSync('/etc/hosts', path.join(dir, 'link.txt'));
  const up = async (f) => (await go('Praca', '/misc', [{ upload: true, files: [path.join(dir, f)] }])).text;
  assert.match(await up('a.txt'), /FAILED: .*isn't in a folder/);
  setCfg({ uploads: [dir] });
  assert.match(await up('a.txt'), /plik a\.txt 3/);
  assert.match(await up('link.txt'), /FAILED: .*isn't in a folder/);
  setCfg();
});

test('takes a screenshot', async () => {
  const r = await go('Praca', '/form', [{ shot: true }, { shot: 'button "Zapisz"' }]);
  assert.equal(r.images.length, 2, r.text);
  assert.ok(Buffer.from(r.images[0], 'base64').length > 1000);
});

test('waits for a session held by another tool, and leaves it alone', async () => {
  await zen.close();
  const { Bidi } = await import('../src/bidi.mjs');
  const other = await Bidi.connect(`ws://127.0.0.1:${zenApp.port}/session`);
  await other.send('session.new', { capabilities: {} });
  setTimeout(() => other.send('session.end').then(() => other.close()), 2500);
  const began = Date.now();
  await call('zen_tabs', { action: 'list' });
  assert.ok(Date.now() - began > 2300);
  await new Promise((r) => setTimeout(r, 1600)); // released again shortly after the call
  const again = await Bidi.connect(`ws://127.0.0.1:${zenApp.port}/session`);
  await again.send('session.new', { capabilities: {} });
  await again.send('session.end'); again.close();
});

test('recovers the session of a killed claude-in-zen', async () => {
  await zen.close();
  const child = spawn(process.execPath, [path.join(root, 'bin/claude-in-zen.mjs'), 'js', 'Praca', `${web.main}/form`, 'await new Promise(r => setTimeout(r, 20000))'], { stdio: 'ignore' });
  await new Promise((r) => setTimeout(r, 2500));
  child.kill('SIGKILL');
  await new Promise((r) => setTimeout(r, 300));
  const began = Date.now();
  await call('zen_tabs', { action: 'list' });
  assert.ok(Date.now() - began < 8000);
});

test('speaks MCP over stdio', async () => {
  await zen.close();
  const child = spawn(process.execPath, [path.join(root, 'bin/claude-in-zen.mjs'), 'mcp'], { stdio: ['pipe', 'pipe', 'inherit'] });
  let out = '';
  child.stdout.on('data', (d) => (out += d));
  const say = (m) => child.stdin.write(JSON.stringify({ jsonrpc: '2.0', ...m }) + '\n');
  say({ id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18' } });
  say({ method: 'notifications/initialized' });
  say({ id: 2, method: 'tools/list' });
  say({ id: 3, method: 'tools/call', params: { name: 'zen_read', arguments: { container: 'Praca', url: `${web.main}/form`, find: 'Zapisz' } } });
  while (out.trim().split('\n').length < 3) await new Promise((r) => setTimeout(r, 100));
  child.stdin.end();
  assert.equal(await new Promise((r) => child.on('exit', r)), 0);
  const [a, b, c] = out.trim().split('\n').map((l) => JSON.parse(l));
  assert.equal(a.result.serverInfo.name, 'claude-in-zen');
  assert.equal(b.result.tools.length, 3);
  assert.match(c.result.content[0].text, /button "Zapisz"/);
});

test('the audit log holds no typed text, scripts or queries', () => {
  const log = fs.readFileSync(path.join(process.env.CLAUDE_IN_ZEN_STATE, 'audit.jsonl'), 'utf8');
  assert.match(log, /"step":"type"/);
  assert.doesNotMatch(fs.readFileSync(path.join(process.env.CLAUDE_IN_ZEN_STATE, `tabs-${zenApp.port}.json`), 'utf8'), /http|localhost/);
  assert.doesNotMatch(log, /Łucja|dump\.textContent|203\.0|\?anna/);
});
