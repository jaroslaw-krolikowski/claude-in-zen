// Zen allows one WebDriver session at a time, shared with any other tools that drive it.
// So a session lives for one call plus a short idle time, and is never taken from whoever holds it.
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { promisify } from 'node:util';
import { Bidi } from './bidi.mjs';
import { STATE_DIR, readJson, writeJson } from './policy.mjs';

const run = promisify(execFile);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const lockFile = (port) => path.join(STATE_DIR, `session-${port}.json`);

const lsof = async (...args) => {
  try { return (await run('lsof', ['-nP', ...args], { timeout: 10000 })).stdout; } catch (e) { return e.stdout ?? ''; }
};

// The remote port has no password: whoever holds it gets every page and typed text. It must be this user's Zen.
export async function checkListener(port) {
  const out = await lsof('-a', '-u', String(process.getuid()), `-iTCP:${port}`, '-sTCP:LISTEN', '-Fpc');
  const names = out.split('\n').filter((l) => l[0] === 'c').map((l) => l.slice(1).toLowerCase());
  if (names.some((n) => /^(zen|firefox)(?![a-z])/.test(n))) return;
  throw new Error(names.length
    ? `Port ${port} is held by "${names[0]}", not Zen. Nothing was sent to it.`
    : `Zen isn't listening on port ${port}. Ask the user to start it with remote control on.`);
}

// Pids other than ours with an open connection to the port, i.e. someone using the session right now.
async function clients(port) {
  const out = await lsof(`-iTCP:${port}`, '-sTCP:ESTABLISHED', '-Fpn');
  const pids = new Set();
  let pid;
  for (const l of out.split('\n')) {
    if (l[0] === 'p') pid = Number(l.slice(1));
    else if (l[0] === 'n' && l.endsWith(`->127.0.0.1:${port}`) && pid !== process.pid) pids.add(pid);
  }
  return [...pids];
}

const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };

// Marionette's DeleteSession frees a session whose client died without ending it.
function marionetteReset(port) {
  return new Promise((ok, no) => {
    const s = net.connect(port, '127.0.0.1');
    let greeted = false;
    s.setTimeout(5000, () => { s.destroy(); no(new Error('Marionette timeout')); });
    s.on('error', no);
    s.on('data', () => {
      if (greeted) { s.end(); ok(); return; }
      greeted = true;
      const m = JSON.stringify([0, 1, 'WebDriver:DeleteSession', {}]);
      s.write(`${m.length}:${m}`);
    });
  });
}

async function recoverOrphan(port) {
  const lock = readJson(lockFile(port));
  // Only a session this tool left behind, and only while nobody is connected.
  if (!lock?.pid || alive(lock.pid) || (await clients(port)).length) return false;
  try {
    await marionetteReset(Number(fs.readFileSync(path.join(lock.profile, 'MarionetteActivePort'), 'utf8')));
  } catch { return false; }
  fs.rmSync(lockFile(port), { force: true });
  return true;
}

export async function openSession({ port, waitMs }) {
  await checkListener(port);
  const deadline = Date.now() + waitMs;
  for (;;) {
    const bidi = await Bidi.connect(`ws://127.0.0.1:${port}/session`);
    try {
      const s = await bidi.send('session.new', {
        capabilities: { alwaysMatch: { unhandledPromptBehavior: { default: 'ignore' } } },
      });
      const profile = s.capabilities['moz:profile'];
      writeJson(lockFile(port), { pid: process.pid, profile });
      return { bidi, profile };
    } catch (e) {
      bidi.close();
      if (e.code !== 'session not created') throw e;
      if (await recoverOrphan(port)) continue;
      if (Date.now() > deadline) {
        const who = await clients(port);
        throw new Error(`Zen's only WebDriver session is busy (${who.length ? `pid ${who.join(', ')}` : 'left open by another tool'}). `
          + `Waited ${waitMs / 1000}s; nothing was done. Try again later.`);
      }
      await sleep(700);
    }
  }
}

export async function endSession(bidi, port) {
  try { await bidi.send('session.end', {}, 3000); } catch { /* already gone */ }
  bidi.close();
  if (readJson(lockFile(port))?.pid === process.pid) fs.rmSync(lockFile(port), { force: true });
}

// Zen lists user contexts as "default" and then its public containers, in containers.json's order.
export function containerNames(profile) {
  const { identities = [] } = readJson(path.join(profile, 'containers.json')) ?? {};
  const builtin = { 'user-context-personal': 'Personal', 'user-context-work': 'Work', 'user-context-banking': 'Banking', 'user-context-shopping': 'Shopping' };
  return ['default', ...identities.filter((i) => i.public).map((i) => i.name || builtin[i.l10nId || i.l10nID] || Object.values(builtin)[i.userContextId - 1] || `container ${i.userContextId}`)];
}
