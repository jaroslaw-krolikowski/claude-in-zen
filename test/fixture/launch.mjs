// A headless Zen of its own: temporary profile and home, its own ports. The user's Zen isn't touched.
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';

const freePort = () => new Promise((ok) => { const s = net.createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => ok(port)); }); });

export async function launchZen({ containers = { Praca: 9, Klient: 6, 'Klient Admin': 7 } } = {}) {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'ciz-zen-')));
  const profile = path.join(dir, 'profile'), home = path.join(dir, 'home');
  fs.mkdirSync(profile); fs.mkdirSync(home);
  const [port, marionette] = [await freePort(), await freePort()];
  fs.writeFileSync(path.join(profile, 'user.js'), Object.entries({
    'marionette.port': marionette, 'remote.prefs.recommended': false, 'zen.welcome-screen.seen': true, 'privacy.userContext.enabled': true,
    'app.update.enabled': false, 'datareporting.policy.dataSubmissionEnabled': false, 'dom.disable_open_during_load': false, 'dom.file.createInChild': true,
  }).map(([k, v]) => `user_pref("${k}", ${v});\n`).join(''));
  const named = (userContextId, name) => ({ icon: 'circle', color: 'blue', name, public: true, userContextId });
  fs.writeFileSync(path.join(profile, 'containers.json'), JSON.stringify({ version: 5, lastUserContextId: 9, identities: [
    { icon: 'briefcase', color: 'orange', l10nId: 'user-context-work', public: true, userContextId: 2 },
    { userContextId: 5, public: false, icon: '', color: '', name: 'userContextIdInternal.thumbnail', accessKey: '' },
    ...Object.entries(containers).map(([name, id]) => named(id, name))] }));
  const child = spawn('/Applications/Zen.app/Contents/MacOS/zen', ['--headless', '--no-remote', '--profile', profile, '--marionette',
    '--remote-debugging-port', String(port), 'about:blank'],
  { env: { ...process.env, MOZ_REMOTE_ALLOW_SYSTEM_ACCESS: '1', HOME: home, CFFIXED_USER_HOME: home }, stdio: 'ignore' });
  for (let i = 0; ; i++) {
    const up = await new Promise((r) => { const s = net.connect(port, '127.0.0.1', () => { s.destroy(); r(true); }).on('error', () => r(false)); });
    if (up) break;
    if (i > 120) { child.kill(); throw new Error('Zen did not start'); }
    await new Promise((r) => setTimeout(r, 250));
  }
  await new Promise((r) => setTimeout(r, 1500));
  const stop = () => new Promise((r) => { child.on('exit', () => {
    // macOS protects the Downloads folder Zen makes in its home against deletion.
    try { execFileSync('chmod', ['-RN', dir]); fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5 }); } catch (e) { console.error(e.message); }
    r();
  }); child.kill(); });
  return { port, marionette, dir, stop };
}

// A script in the browser's own context, to check what BiDi can't show.
export async function chrome(port, script) {
  const s = net.connect(port, '127.0.0.1');
  let buf = Buffer.alloc(0), id = 0;
  const waiting = [];
  s.on('data', (d) => {
    buf = Buffer.concat([buf, d]);
    for (let i; (i = buf.indexOf(58)) > 0;) {
      const n = Number(buf.subarray(0, i));
      if (buf.length < i + 1 + n) return;
      waiting.shift()?.(JSON.parse(buf.subarray(i + 1, i + 1 + n)));
      buf = buf.subarray(i + 1 + n);
    }
  });
  const next = () => new Promise((r) => waiting.push(r));
  const cmd = async (name, p = {}) => { const m = JSON.stringify([0, ++id, name, p]); s.write(`${Buffer.byteLength(m)}:${m}`); const [, , e, r] = await next(); if (e) throw new Error(e.message); return r; };
  await next();
  await cmd('WebDriver:NewSession');
  try { await cmd('Marionette:SetContext', { value: 'chrome' }); return (await cmd('WebDriver:ExecuteScript', { script, args: [] })).value; } finally { await cmd('WebDriver:DeleteSession'); s.destroy(); }
}
