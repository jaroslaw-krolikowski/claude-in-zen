// Functions that run inside pages, in a sandbox the page can't tamper with.
import fs from 'node:fs';

export const WALK = fs.readFileSync(new URL('./walker.js', import.meta.url), 'utf8').replace(/^(\s*\/\/.*\n)+/, '');

export const INFO = '() => [location.href, document.title, document.readyState]';

// [status, tag, what covers the click point, input type, isEditable]
export const PREPARE = `(el) => {
  if (!el.isConnected) return ["gone"];
  el.scrollIntoView({block: "center", inline: "center", behavior: "instant"});
  const r = el.getBoundingClientRect();
  if (!r.width || !r.height) return ["hidden", el.tagName];
  const top = el.getRootNode().elementFromPoint?.(r.left + r.width / 2, r.top + r.height / 2);
  const ok = !top || el === top || el.contains(top) || top.contains(el) || top.control === el;
  return ["ok", el.tagName, ok ? "" : top.tagName.toLowerCase() + (top.id ? "#" + top.id : ""),
    el.tagName === "INPUT" ? el.type : "", el.isContentEditable, !!(el.disabled || el.readOnly)];
}`;

export const SELECT_ALL = `(el) => {
  if (typeof el.select === "function") el.select();
  else if (el.isContentEditable) getSelection().selectAllChildren(el);
}`;

// Date, color and range inputs have native UI that can't be typed into.
export const SET_VALUE = `(el, v) => {
  const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
  const old = el.value;
  el.focus();
  set.call(el, v);
  if (v && !el.value) { set.call(el, old); return null; }
  el.dispatchEvent(new Event("input", {bubbles: true}));
  el.dispatchEvent(new Event("change", {bubbles: true}));
  return el.value;
}`;
// While Zen is behind other apps Firefox never fires blur, nor the change event many forms wait for.
export const COMMIT = `(el) => {
  if ("value" in el && !document.hasFocus()) el.dispatchEvent(new Event("change", {bubbles: true}));
}`;
// The frame that holds the keyboard focus inside this document, if any.
export const FOCUSED_FRAME = `() => {
  let e = document.activeElement;
  while (e?.shadowRoot?.activeElement) e = e.shadowRoot.activeElement;
  return e && /^I?FRAME$/.test(e.tagName) ? e.contentWindow : null;
}`;
// Watches Tab while text is typed freely. A page that doesn't handle it would let the focus go on into the browser's
// own address bar, and the rest of the text with it. Returns whether that was stopped since the last call.
export const TAB_GUARD = `(on) => {
  const g = globalThis.cizTab ??= {hit: false, stop: (e) => {
    if (g.hit && e.isTrusted) { e.preventDefault(); e.stopImmediatePropagation(); }
  }, tab: (e) => { if (e.key === "Tab" && e.isTrusted && !e.defaultPrevented) { e.preventDefault(); g.hit = true; } }};
  const hit = g.hit;
  g.hit = false;
  clearTimeout(g.timer);
  if (on) g.timer = setTimeout(() => { g.hit = false; window.removeEventListener("keydown", g.tab); }, 60000); // if the tool dies
  for (const f of ["addEventListener", "removeEventListener"].slice(on ? 0 : 1, on ? 1 : 2)) {
    window[f]("keydown", g.stop, true); window[f]("keypress", g.stop, true); window[f]("keydown", g.tab);
  }
  return hit;
}`;
// After a pressed Tab: did the focus leave the page for the browser's own controls?
export const LEFT_PAGE = '() => !document.activeElement || document.activeElement === document.body';
export const VALUE = '(el) => "value" in el ? el.value : el.innerText';

// Picks an option of a native <select>: exact text or value first, else the only one containing it.
export const PICK = `(el, want) => {
  const norm = (s) => s.replace(/\\s+/g, " ").trim().toLowerCase();
  const all = [...el.options], w = norm(want);
  let hit = all.filter((o) => norm(o.text) === w || o.value === want);
  if (!hit.length) hit = all.filter((o) => norm(o.text).includes(w));
  if (hit.length !== 1) return [false, (hit.length ? hit : all).slice(0, 20).map((o) => o.text.trim())];
  if (hit[0].disabled || el.disabled) return [false, ["(disabled)"]];
  if (!hit[0].selected) {
    el.focus();
    hit[0].selected = true;
    el.dispatchEvent(new Event("input", {bubbles: true}));
    el.dispatchEvent(new Event("change", {bubbles: true}));
  }
  return [true, hit[0].text.trim()];
}`;

export const CHECKED = `(el) => {
  const c = "checked" in el ? el : el.control || el.querySelector?.("input[type=checkbox],input[type=radio]") || el;
  return "checked" in c ? c.checked : c.getAttribute("aria-checked") === "true";
}`;

export const QUERY = `(css) => {
  const found = [], roots = [document];
  for (let i = 0; i < roots.length; i++) {
    found.push(...roots[i].querySelectorAll(css));
    for (const el of roots[i].querySelectorAll("*")) if (el.shadowRoot) roots.push(el.shadowRoot);
  }
  return found.filter((el) => el.getClientRects().length).slice(0, 20);
}`;

// File inputs are usually hidden behind a styled button.
export const FILE_INPUTS = `(css) => {
  const found = [], roots = [document];
  for (let i = 0; i < roots.length; i++) {
    found.push(...roots[i].querySelectorAll("input[type=file]"));
    for (const el of roots[i].querySelectorAll("*")) if (el.shadowRoot) roots.push(el.shadowRoot);
  }
  return found.filter((el) => !css || el.matches(css));
}`;

export const HAS_TEXT = '(t) => (document.body?.innerText || "").replace(/\\s+/g, " ").toLowerCase().includes(t.replace(/\\s+/g, " ").toLowerCase())';

export const TEXT = `(max, el) => {
  const articles = document.querySelectorAll("article");
  const root = el || document.querySelector("main, [role=main]") || (articles.length === 1 ? articles[0] : document.body);
  const t = (root?.innerText || "").replace(/[ \\t]+\\n/g, "\\n").replace(/\\n{2,}/g, "\\n").trim();
  return [t.slice(0, max), t.length];
}`;
export const TEXT_AROUND = `(find, max) => {
  const lines = (document.body?.innerText || "").split("\\n").map((l) => l.trim()).filter(Boolean);
  const hits = lines.flatMap((l, i) => l.toLowerCase().includes(find.toLowerCase()) ? [i] : []);
  const keep = new Set(hits.flatMap((i) => [i - 1, i, i + 1]));
  return [lines.filter((_, i) => keep.has(i)).join("\\n").slice(0, max), hits.length];
}`;

// Tables and ARIA grids as tab-separated rows: [name, rows matching, rows in all, text] each.
export const TABLES = `(find, max, el) => {
  const clean = (s) => (s || "").replace(/\\s+/g, " ").trim();
  const cell = (c) => {
    const f = c.querySelector("input:not([type=hidden]),select,textarea");
    const v = f && (f.type === "checkbox" || f.type === "radio" ? (f.checked ? "[x]" : "[ ]")
      : f.tagName === "SELECT" ? f.selectedOptions[0]?.text : f.type === "password" ? "•••" : f.value);
    return clean([c.innerText, f && f.tagName !== "SELECT" ? v : ""].filter(Boolean).join(" ")) || clean(v);
  };
  const SEL = "table,[role=grid],[role=table],[role=treegrid]";
  const roots = el ? (el.matches(SEL) ? [el] : [...el.querySelectorAll(SEL)]) : [...document.querySelectorAll(SEL)];
  return roots.filter((t) => t.checkVisibility() && !t.querySelector(SEL)).map((t) => {
    const rows = [...t.querySelectorAll("tr,[role=row]")].filter((r) => r.checkVisibility());
    const lines = rows.map((r) => [...r.querySelectorAll("th,td,[role=cell],[role=gridcell],[role=columnheader],[role=rowheader]")].map(cell).join("\\t"));
    const head = rows[0]?.querySelector("th,[role=columnheader]") ? 1 : 0;
    const body = lines.slice(head).filter((l) => l.trim() && (!find || l.toLowerCase().includes(find.toLowerCase())));
    return [clean(t.getAttribute("aria-label") || t.caption?.innerText || t.id), body.length, lines.length - head,
      [...lines.slice(0, head), ...body].join("\\n").slice(0, max)];
  }).filter((t) => t[2] > 0);
}`;

export const SCROLL = `(dir) => {
  const big = [document.scrollingElement, ...document.querySelectorAll("*")].filter((e) => e && e.scrollHeight > e.clientHeight + 40
    && (e === document.scrollingElement || /auto|scroll/.test(getComputedStyle(e).overflowY)))
    .sort((a, b) => b.clientWidth * b.clientHeight - a.clientWidth * a.clientHeight)[0];
  if (!big) return null;
  if (dir === "top") big.scrollTop = 0;
  else if (dir === "bottom") big.scrollTop = big.scrollHeight;
  else big.scrollTop += (dir === "up" ? -0.85 : 0.85) * big.clientHeight;
  return [Math.round(big.scrollTop), big.scrollHeight - big.clientHeight];
}`;
