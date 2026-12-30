// Local pages standing in for the hard cases: Excel Online, tables loaded later, forms, dialogs.
import http from 'node:http';

const html = (title, body) => `<!doctype html><meta charset=utf-8><title>${title}</title><body>${body}`;

const pages = (other) => ({
  '/form': html('Form', `<h1>Zamówienie</h1><form onsubmit="event.preventDefault(); out.textContent = JSON.stringify(Object.fromEntries(new FormData(this)))">
    <label>Imię <input name=name value=stare></label><label>Uwagi <textarea name=notes></textarea></label>
    <label>Kraj <select name=country><option>Polska<option>Dania<option>Islandia</select></label>
    <label><input type=checkbox name=ok> Zgoda</label><label>Data <input type=date name=when></label>
    <button>Zapisz</button></form><p id=out></p>`),
  '/ajax': html('ACL', `<h1>Edge ACL</h1><div id=box>Loading...</div><label>IP <input id=ip></label><button onclick="add()">Add IP</button>
    <script>let rows = Array.from({length: 40}, (_, i) => ['10.0.0.' + i, 'reason ' + i]);
    const draw = () => box.innerHTML = '<table><tr><th>IP</th><th>Comment</th></tr>' + rows.map(r => '<tr><td>' + r.join('</td><td>') + '</td></tr>').join('') + '</table>';
    fetch('/slow').then(() => draw());
    const add = () => fetch('/slow', {method: 'POST'}).then(() => { rows.push([ip.value, 'new']); draw(); });</script>`),
  '/excel': html('Workbook', `<h1>Host</h1><button>Host button</button><iframe title=Workbook width=700 height=400 src="${other}/grid"></iframe>`),
  // Like Excel Online: Enter stays in the column, and a list of functions that shows up late hijacks a hasty Tab or Enter.
  '/sheet': html('Sheet', `<div id=sheet role=application aria-label=Sheet tabindex=0 style="width:600px;height:300px;background:#eee"></div><pre id=dump></pre>
    <script>const cells = {}; let c = 0, r = 1, now = '', at = 0;
    const put = () => { if (now) cells['ABCDEF'[c] + r] = now[0] === '=' && Date.now() - at < 300 ? 'WRONG' : now; now = ''; dump.textContent = JSON.stringify(cells); };
    sheet.onkeydown = (e) => { e.preventDefault();
      if (e.key === 'Tab') { put(); c++; } else if (e.key === 'Enter') { put(); r++; } else if (e.key === 'ArrowLeft') { put(); c = Math.max(0, c - 1); }
      else if (e.key.length === 1) { now += e.key; at = Date.now(); } };</script>`),
  '/grid': html('Grid', `<div id=canvas role=application aria-label=Grid tabindex=0 style="width:600px;height:300px;background:#eee"></div><pre id=dump></pre>
    <script>const cells = {}; let r = 1, c = 0, buf = '';
    const commit = () => { if (buf) cells['ABCDEF'[c] + r] = buf; buf = ''; dump.textContent = JSON.stringify(cells); };
    canvas.addEventListener('keydown', e => { if (!e.isTrusted) return; e.preventDefault();
      if (e.key === 'Enter') { commit(); r++; c = 0; } else if (e.key === 'Tab') { commit(); c++; }
      else if (e.key === 'ArrowDown') { commit(); r++; } else if (e.key.length === 1) buf += e.key; });</script>`),
  '/misc': html('Misc', `<button onclick="out.textContent = confirm('Usunąć?') ? 'usunięto' : 'zostało'">Usuń</button><p id=out></p>
    <a href="/form" target=_blank>Nowa karta</a><a href="${other}/grid">Inna strona</a>
    <button>Edytuj</button><button>Edytuj</button><div id=host></div><button id=low>Pod spodem</button>
    <div id=cover style="position:fixed;display:none;inset:0;background:#0008"></div><button onclick="cover.style.display='block'">Zasłoń</button>
    <input type=file style="display:none" onchange="out.textContent = 'plik ' + this.files[0].name + ' ' + this.files[0].size">
    <script>host.attachShadow({mode:'open'}).innerHTML = '<button onclick="this.textContent=\\'Kliknięty\\'">Cień</button>';</script>`),
});

export async function startPages() {
  const listen = (host, handler) => new Promise((ok) => { const s = http.createServer(handler).listen(0, host, () => ok(s)); });
  let site = {};
  const handler = (q, a) => {
    const path = q.url.split('?')[0];
    if (path === '/slow') { setTimeout(() => a.end('{}'), 700); return; }
    if (path === '/cookie') { a.setHeader('set-cookie', `who=${q.url.split('?')[1]}`); a.end(html('Cookie', `<p>cookie: ${q.headers.cookie ?? 'none'}</p>`)); return; }
    a.setHeader('content-type', 'text/html; charset=utf-8');
    a.setHeader('content-security-policy', "script-src 'unsafe-inline'"); // no eval, as on many real sites
    a.statusCode = site[path] ? 200 : 404;
    a.end(site[path] ?? '');
  };
  const main = await listen('localhost', handler), other = await listen('127.0.0.1', handler);
  const urls = { main: `http://localhost:${main.address().port}`, other: `http://127.0.0.1:${other.address().port}` };
  site = pages(urls.other);
  return { ...urls, stop: () => { for (const s of [main, other]) { s.closeAllConnections(); s.close(); } } };
}
