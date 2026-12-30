// Records the README's animations in a Zen of its own, on made-up pages: node docs/demo.mjs [scene ...]
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { launchZen } from '../test/fixture/launch.mjs';
import { Film } from './film.mjs';
import { PAGES } from './pages.mjs';

const WORK = '#2d6a8f', CLIENT = '#8a4a72', PERSONAL = '#4d7a4f';
const SAGE = '#b9ccbd', SAND = '#e3d3bb', SKY = '#bccfdb', ROSE = '#dfc4bd', LILAC = '#cbc5dc';
const pause = (ms) => ({ wait: ms });

const SCENES = {
  async containers({ film, open }) {
    const f = film('What is unread in each of my accounts?', SAGE, [['Mail', 'Work', WORK], ['Mail', 'Client', CLIENT], ['Mail', 'Personal', PERSONAL]]);
    const found = [];
    for (const [i, c] of ['Work', 'Client', 'Personal'].entries()) {
      const t = await open(c, '/mail', c.toLowerCase());
      const said = await f.shoot(t, i, [pause(500), { click: 'button "Unread"' }, pause(700), { read: 'text' }, pause(600)]);
      found.push(`${c} ${said.match(/\bunread\b/g).length}`);
    }
    return [f, `Unread: ${found.join(', ')}`, 1040];
  },
  async spreadsheet({ zen, film, open }) {
    const f = film('Put the coffee order in a sheet and add it up', SAND, [['Sheet', 'Work', WORK]]);
    const t = await open('Work', '/sheet');
    await f.shoot(t, 0, [pause(400), { click: 'application "Sheet"' }, ...['Item\tBags\tPrice\tTotal\n', 'House blend\t3\t24\t=B2*C2\n', 'Decaf\t5\t12\t=B3*C3\n', 'Espresso\t2\t18.5\t=B4*C4\n', 'Total\t\t\t=SUM(D2:D4)\n'].flatMap((text) => [{ text, grid: true }, pause(150)])]);
    const said = (await zen.do(t, [{ js: 'val("D5")' }], { after: 'none' })).text;
    return [f, `Done. The order comes to $${said.match(/js: "?(\d+)/)[1]}`];
  },
  async metrics({ film, open }) {
    const f = film('How did December compare with November?', LILAC, [['Trailhead Analytics', 'Work', WORK]]);
    const t = await open('Work', '/metrics'), got = [];
    for (const option of ['November', 'December']) got.push((await f.shoot(t, 0, [pause(400), { select: 'select "Period"', option }, pause(900), { read: 'text' }])).match(/Sign-ups\s+(\d+)/)[1]);
    return [f, `Sign-ups grew from ${got[0]} to ${got[1]}`];
  },
  async files({ film, open }) {
    const f = film('Sort these files into folders', SKY, [['Drive', 'Work', WORK]]);
    const t = await open('Work', '/files');
    const move = (names, option) => [...names.map((n) => ({ check: `checkbox "${n}"` })), { select: 'select "Move to"', option }, { click: 'button "Move"' }, pause(600)];
    const said = await f.shoot(t, 0, [pause(400), ...move(['invoice-1041.pdf', 'invoice-1042.pdf'], 'Invoices'), ...move(['lake-01.jpg', 'lake-02.jpg'], 'Photos'), { read: 'text' }]);
    return [f, `${[...said.matchAll(/(\d) files/g)].reduce((a, m) => a + Number(m[1]), 0)} files sorted, notes.txt left for you`];
  },
  async calendar({ film, open }) {
    const f = film('Get me ready for Thursday', ROSE, [['Calendar', 'Work', WORK]]);
    const t = await open('Work', '/calendar');
    const book = (name) => [{ click: `button "${name}"` }, pause(700), { click: 'button "Book Room Ash"' }, pause(700)];
    await f.shoot(t, 0, [pause(400), ...book('Budget review'), { click: 'button "Interview: designer"' }, pause(900), ...book('Client call')]);
    return [f, '2 rooms booked. Read the portfolio before 14:00'];
  },
  async research({ film, open }) {
    const names = ['Alder', 'Birch', 'Cedar'];
    const f = film('Which of these team plans is cheapest per seat?', SAND, names.map((n) => [n, 'Personal', PERSONAL]));
    const per = [];
    for (const [i, n] of names.entries()) {
      const t = await open('Personal', `/${n.toLowerCase()}`);
      const said = await f.shoot(t, i, [pause(300), { hover: 'css=#price' }, pause(500), { hover: 'css=#seats' }, pause(700), { read: 'text' }]);
      per.push([n, Number(said.match(/\$(\d+)/)[1]) / Number(said.match(/included\s+(\d+)/)[1])]);
    }
    const [best, price] = per.sort((a, b) => a[1] - b[1])[0];
    return [f, `${best}, at $${price.toFixed(2)} per seat`];
  },
  async crm({ film, open }) {
    const f = film('Log my call with Dana, she wants a demo in January', SAGE, [['Rowan CRM', 'Client', CLIENT]]);
    const t = await open('Client', '/crm');
    const said = await f.shoot(t, 0, [pause(400), { type: 'textbox "Contact"', text: 'Dana Reed' }, { select: 'select "Outcome"', option: 'Interested' }, { type: 'css=input[type=date]', text: '2026-12-29' },
      { type: 'textbox "Next step"', text: 'Demo in January' }, { type: 'textbox "Notes"', text: 'Likes the booking page. Wants to see it with her own data.' }, { click: 'button "Save draft"' }, pause(800), { read: 'text' }]);
    return [f, said.match(/Draft saved.*/)[0]];
  },
  async email({ film, open }) {
    const f = film('Find the newsletters in my inbox', SKY, [['Mail', 'Personal', PERSONAL]]);
    const t = await open('Personal', '/promo');
    const said = await f.shoot(t, 0, [pause(400), ...['Shoe outlet', 'Travel deals', 'Gadget weekly'].flatMap((n) => [{ check: `checkbox "${n}"` }, pause(250)]), { hover: 'button "Delete selected"' }, pause(900), { read: 'text' }]);
    return [f, `${said.match(/(\d) selected/)[1]} newsletters selected. Shall I delete them?`];
  },
  async testing({ film, open }) {
    const f = film('Why does the discount code fail?', LILAC, [['Local shop', 'Work', WORK]]);
    const t = await open('Work', '/shop');
    const said = await f.shoot(t, 0, [pause(400), { type: 'textbox "Discount code"', text: 'WINTER' }, { click: 'button "Apply"' }, pause(1200)], { capture: true });
    const [, status] = said.match(/POST \S*\/api\/discount (\d+)/), [error] = said.match(/discount\.rate is undefined/);
    return [f, `POST /api/discount returns ${status}: ${error}`];
  },
};

const server = http.createServer((q, a) => {
  const { pathname, searchParams } = new URL(q.url, 'http://localhost');
  const who = searchParams.get('who') ?? q.headers.cookie?.match(/who=(\w+)/)?.[1];
  if (pathname.startsWith('/api')) { a.statusCode = 500; a.end(); return; }
  a.setHeader('content-type', 'text/html; charset=utf-8');
  if (searchParams.has('who')) { a.writeHead(302, { 'set-cookie': `who=${who}`, location: pathname }); a.end(); return; } // each container signs in once
  a.end(PAGES[pathname]?.(who) ?? '');
});
await new Promise((r) => server.listen(0, 'localhost', r));
const app = await launchZen({ containers: { Work: 9, Client: 6, Personal: 7 } });
try {
  process.env.CLAUDE_IN_ZEN_STATE = path.join(app.dir, 'state');
  fs.writeFileSync(process.env.CLAUDE_IN_ZEN_CONFIG = path.join(app.dir, 'config.json'), JSON.stringify({ port: app.port, notify: false }));
  const { Zen } = await import('../src/zen.mjs');
  const zen = new Zen();
  const film = (task, back, tabs) => new Film(zen, { task, back, tabs: tabs.map(([title, container, color]) => ({ title, container, color })) });
  const open = async (container, page, who) => zen.openTab(container, `http://localhost:${server.address().port}${page}${who ? `?who=${who}` : ''}`);
  for (const name of process.argv.length > 2 ? process.argv.slice(2) : Object.keys(SCENES)) {
    try {
      const [f, answer, width] = await zen.use(() => SCENES[name]({ zen, film, open }));
      console.log(f.save(path.join(import.meta.dirname, `${name}.gif`), answer, width));
    } catch (e) { console.log(`${name} FAILED: ${e.message}`); process.exitCode = 1; }
  }
  await zen.close();
} finally { server.close(); await app.stop(); }
