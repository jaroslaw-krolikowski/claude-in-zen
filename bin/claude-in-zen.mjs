#!/usr/bin/env node
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CONFIG, allow, auditTail, block, loadConfig } from '../src/policy.mjs';
import { callTool, serve } from '../src/mcp.mjs';
import { names } from '../src/recipes.mjs';
import { checkListener } from '../src/session.mjs';
import { Zen } from '../src/zen.mjs';

const HELP = `claude-in-zen: Claude Code in the Zen browser, in any of your containers

  mcp                                          MCP server for Claude Code (stdio)
  doctor                                       check the connection and show how to add it to Claude Code
  tabs                                         containers and tabs
  read <container> <url> [--text|--table] [--find X] [--wait X] [--max N]
  do <container> <url> '<steps as JSON>' [--capture] [--keep] [--background]   ("-" reads the steps from standard input)
  js <container> <url> '<expression>'
  recipe [name] [x=value ...]                  run a saved recipe (no name: list them)
  block <site> / unblock <site>                keep Claude off a site / lift that
  sites                                        access settings
  allow <container|*> <site> [read|act]        only for "access": "listed"
  deny <container|*> <site>                    take it back
  log [N]                                      the last steps

Settings: ${CONFIG}`;

const argv = process.argv.slice(2);
const cmd = argv.shift();
const flags = {}, args = [];
while (argv.length) {
  const a = argv.shift();
  if (!a.startsWith('--')) args.push(a);
  else if (['--find', '--wait', '--max'].includes(a)) flags[a.slice(2)] = argv.shift();
  else flags[a.slice(2)] = true;
}

async function tool(name, a) {
  const zen = new Zen();
  const stop = async () => { await zen.close(); process.exit(130); };
  process.on('SIGINT', stop); process.on('SIGTERM', stop);
  try {
    const r = await callTool(zen, name, a);
    console.log(r.text);
    for (const [i, data] of (r.images ?? []).entries()) {
      const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'claude-in-zen-')), `${i + 1}.jpg`);
      fs.writeFileSync(file, Buffer.from(data, 'base64'), { mode: 0o600 });
      console.log(file);
    }
    if (r.failed) process.exitCode = 1;
  } finally { await zen.close(); }
}

try {
  const [container, url, third] = args;
  const need = (n) => { if (args.length < n) throw new Error(`not enough arguments\n\n${HELP}`); };
  switch (cmd) {
    case 'mcp': serve(); break;
    case 'tabs': await tool('zen_tabs', { action: 'list' }); break;
    case 'read': need(2); await tool('zen_read', { container, url, what: flags.table ? 'table' : flags.text ? 'text' : 'outline', find: flags.find, wait: flags.wait, max: flags.max && Number(flags.max) }); break;
    case 'do': need(3); await tool('zen_do', { container, url, steps: JSON.parse(third === '-' ? fs.readFileSync(0, 'utf8') : third), capture: flags.capture, keep: flags.keep, show: flags.background ? false : undefined }); break;
    case 'js': need(3); await tool('zen_do', { container, url, steps: [{ js: third }], after: 'none' }); break;
    case 'recipe':
      if (!args.length) console.log(names().join('\n') || 'no recipes yet');
      else await tool('zen_do', { recipe: args[0], vars: Object.fromEntries(args.slice(1).map((v) => { const i = v.indexOf('='); return [v.slice(0, i), v.slice(i + 1)]; })) });
      break;
    case 'allow': need(2); allow(container, url, third ?? 'read'); console.log(`${url}: ${third ?? 'read'} (${container})`); break;
    case 'deny': need(2); allow(container, url, null); console.log(`${url}: no longer allowed (${container})`); break;
    case 'block': case 'unblock': need(1); console.log(`blocked: ${block(args[0], cmd === 'block').join(', ') || 'nothing'}`); break;
    case 'sites': { const { access, blocked, sites } = loadConfig(); console.log(JSON.stringify({ access, blocked, ...(access === 'all' ? {} : { sites }) }, null, 2)); break; }
    case 'log': console.log(auditTail(Number(args[0] ?? 30))); break;
    case 'doctor': {
      const { port } = loadConfig();
      await checkListener(port);
      console.log(`Zen is listening on port ${port}.`);
      const zen = new Zen();
      try { await zen.use(async () => console.log(`Session works. Containers: ${[...zen.containers.keys()].join(', ')}`)); } finally { await zen.close(); }
      console.log(`Add it to Claude Code:\n  claude mcp add --scope user claude-in-zen -- ${process.execPath.replace(/\/Cellar\/([^/]+)\/[^/]+\//, '/opt/$1/')} ${fileURLToPath(import.meta.url)} mcp`);
      break;
    }
    default: console.log(HELP); if (cmd && cmd !== 'help' && cmd !== '--help') process.exitCode = 2;
  }
} catch (e) { console.error(`claude-in-zen: ${e.message}`); process.exitCode = 1; }
