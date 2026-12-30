// Step lists that worked once, kept by name, so the next run costs one short call instead of finding the way again.
import fs from 'node:fs';
import path from 'node:path';
import { CONFIG, readJson, writeJson } from './policy.mjs';

const DIR = path.join(path.dirname(CONFIG), 'recipes');
const file = (name) => {
  if (!/^[\p{L}\p{N}][\p{L}\p{N}_-]{0,60}$/u.test(name)) throw new Error('a recipe name is letters, digits, - and _');
  return path.join(DIR, `${name}.json`);
};

export const names = () => { try { return fs.readdirSync(DIR).filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -5)).sort(); } catch { return []; } };

// {{name}} becomes the variable's value; inside js it becomes a string literal, so a value can't turn into code.
export function fill(recipe, vars = {}) {
  const missing = new Set();
  const put = (text, as) => text.replace(/\{\{(\w+)\}\}/g, (all, k) => {
    if (!Object.hasOwn(vars, k)) { missing.add(k); return all; }
    return as(String(vars[k]));
  });
  const how = (key) => (key === 'js' ? JSON.stringify : key === 'goto' ? encodeURIComponent : (v) => v);
  const walk = (v, key) => (typeof v === 'string' ? put(v, how(key)) : Array.isArray(v) ? v.map((x) => walk(x, key))
    : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x, k)])) : v);
  const out = { ...recipe, steps: walk(recipe.steps) };
  if (recipe.url) out.url = put(recipe.url, encodeURIComponent);
  if (missing.size) throw new Error(`the steps need vars: ${[...missing].join(', ')}`);
  return out;
}

export function load(name) {
  const r = readJson(file(name));
  if (!r) throw new Error(`No recipe "${name}". There are: ${names().join(', ') || 'none'}`);
  return r;
}

export function save(name, { container, url, steps, after }) {
  const ref = steps.flatMap((s) => [...Object.values(s), s.wait?.target]).find((v) => typeof v === 'string' && /^r\d+$/.test(v));
  if (ref) throw new Error(`not saved: ${ref} means nothing later. Use role and name, or css=`);
  writeJson(file(name), { container, url, steps, after });
}
