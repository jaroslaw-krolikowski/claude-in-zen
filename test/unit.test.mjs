import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test, { after } from 'node:test';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ciz-'));
after(() => fs.rmSync(dir, { recursive: true }));
process.env.CLAUDE_IN_ZEN_CONFIG = path.join(dir, 'config.json');
process.env.CLAUDE_IN_ZEN_STATE = path.join(dir, 'state');
const p = await import('../src/policy.mjs');
const { jsFunction, matchTabs, parseKeys, stepKind } = await import('../src/zen.mjs');

const cfg = { access: 'listed', prompts: true, sites: { Praca: { 'firma.com': 'read' }, '*': { localhost: 'act' } } };

test('sites are allowed per container and level', () => {
  assert.equal(p.allowed(cfg, 'Praca', 'https://new.firma.com/x', 'read'), true);
  assert.equal(p.allowed(cfg, 'Praca', 'https://new.firma.com/x', 'act'), false);
  assert.equal(p.allowed(cfg, 'Dom', 'https://new.firma.com/x', 'read'), false);
  assert.equal(p.allowed(cfg, 'Dom', 'http://localhost:1/', 'act'), true);
});
test('lookalike and tricky addresses are not allowed', () => {
  for (const u of ['https://notfirma.com/', 'https://firma.com.evil.example/', 'https://evil.example\\@firma.com/', 'https://firma.com@evil.example/']) {
    assert.equal(p.allowed(cfg, 'Praca', u, 'read'), false, u);
  }
  for (const u of ['file:///etc/passwd', 'javascript:alert(1)', 'about:config', 'data:text/html,x']) assert.throws(() => p.allowed(cfg, 'Praca', u, 'read'), p.Refused, u);
});
test('the popup answer decides, and a no is remembered', async () => {
  await p.requireSite(cfg, 'Praca', 'https://a.example/', 'act', async () => 'For 12 hours');
  assert.equal(p.allowed(cfg, 'Praca', 'https://a.example/', 'act'), true);
  assert.equal(p.allowed(cfg, 'Dom', 'https://a.example/', 'read'), false);
  let asked = 0;
  const no = async () => { asked++; return 'No'; };
  await assert.rejects(p.requireSite(cfg, 'Praca', 'https://b.example/', 'read', no), p.Refused);
  await assert.rejects(p.requireSite(cfg, 'Praca', 'https://b.example/', 'read', no), p.Refused);
  assert.equal(asked, 1);
  await assert.rejects(p.requireSite(cfg, 'Praca', 'https://c.example/', 'read', async () => null), /Nobody answered/);
});
test('always is saved, and the config is private', async () => {
  await p.requireSite({ ...p.loadConfig(), access: 'listed' }, 'Dom', 'https://d.example/', 'read', async () => 'Always');
  assert.equal(p.loadConfig().sites.Dom['d.example'], 'read');
  assert.equal(p.loadConfig().sites['*'].localhost, 'act');
  assert.equal(fs.statSync(p.CONFIG).mode & 0o77, 0);
});
test('by default every site but the blocked ones works without asking', async () => {
  const never = async () => assert.fail('asked');
  await p.requireSite(p.loadConfig(), 'Dom', 'https://new.example/', 'act', never);
  p.block('bank.example', true);
  await assert.rejects(p.requireSite(p.loadConfig(), 'Dom', 'https://www.bank.example/', 'read', never), /blocked/);
  assert.throws(() => p.allowed(p.loadConfig(), 'Dom', 'file:///etc/passwd', 'read'), p.Refused);
  p.block('bank.example', false);
  assert.equal(p.allowed(p.loadConfig(), 'Dom', 'https://www.bank.example/', 'act'), true);
});
test('steps, keys and scripts', () => {
  assert.equal(stepKind({ text: 'a' }), 'type');
  assert.equal(stepKind({ type: 'r1', text: 'a' }), 'type');
  assert.throws(() => stepKind({ click: 'r1', js: '1' }));
  assert.throws(() => stepKind({}));
  assert.equal(parseKeys('ctrl+a Enter').length, 2);
  assert.throws(() => parseKeys('Foo'));
  for (const k of ['cmd+v', 'ctrl+shift+V', 'shift+cmd+v', 'a shift+Insert']) assert.throws(() => parseKeys(k), /clipboard/, k);
  assert.match(jsFunction('1 + 1'), /return \(1 \+ 1/);
  assert.match(jsFunction('const a = 1; return a'), /const a/);
  assert.throws(() => jsFunction('return ('), /parse/);
});
test('recipes fill in variables without turning them into code', async () => {
  const r = await import('../src/recipes.mjs');
  const f = r.fill({ url: 'https://x.pl/?q={{q}}', steps: [{ type: 'css=a', text: '{{q}}' }, { js: 'f({{q}})' }] }, { q: 'a"&b' });
  assert.deepEqual(f, { url: 'https://x.pl/?q=a%22%26b', steps: [{ type: 'css=a', text: 'a"&b' }, { js: 'f("a\\"&b")' }] });
  assert.throws(() => r.fill({ steps: [{ js: '{{z}}' }] }), /need vars: z/);
  assert.throws(() => r.load('../config'), /recipe name/);
  assert.throws(() => r.save('x', { steps: [{ click: 'r1' }] }), /not saved/);
});
test('tabs are matched across sessions only when it is certain', () => {
  const s = [{ id: 't1', uc: 'a', page: '1' }, { id: 't2', uc: 'a', page: '2' }, { id: 't3', uc: 'b', page: '2' }];
  const n = (uc, page) => ({ uc, page });
  assert.deepEqual([...matchTabs(s, [n('b', '2'), n('a', '1'), n('a', '2')]).keys()].sort(), ['t1', 't2', 't3']);
  assert.equal(matchTabs(s, [n('a', '1'), n('a', 'moved'), n('b', '2')]).get('t2').page, 'moved');
  assert.equal(matchTabs(s, [n('a', '1'), n('a', '9'), n('a', '8'), n('b', '2')]).has('t2'), false);
  assert.equal(matchTabs([s[0]], [n('a', '1'), n('a', '1')]).has('t1'), false);
});
