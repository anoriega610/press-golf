// Home leaderboard tabs: GHIN index, most birdies, lowest gross, lowest net (you + friends, last 12 months).
import { appHtml } from './app.mjs';
import { walkTo } from './walk.mjs';
import { JSDOM } from 'jsdom'; import fs from 'fs'; import { makeServer } from './fake.mjs'; import { fileURLToPath } from 'url';
const ROOT = fileURLToPath(new URL('..', import.meta.url)), SHOTS = (process.env.SHOT_DIR || (await import('os')).tmpdir()) + '/';
const html = appHtml(), courses = fs.readFileSync(ROOT + 'courses.json', 'utf8');
const errs = [], wait = ms => new Promise(r => setTimeout(r, ms));
const srv = makeServer(); srv.db.autoConfirm = true; const db = srv.db;
for (const [k, n, ix] of [['alex', 'Alex', 11.7], ['nick', 'Nick', 8.4], ['sam', 'Sam', 3.2]]) { srv.addUser(k + '@example.com', n); Object.assign(db.profiles.find(p => p.id === 'u-' + k), { handicap_index: ix }); }
db.friendships.push({ id: 'f1', requester: 'u-alex', addressee: 'u-nick', status: 'accepted' }, { id: 'f2', requester: 'u-alex', addressee: 'u-sam', status: 'accepted' });
const day = n => new Date(Date.now() - n * 864e5).toISOString().slice(0, 10);
const post = (u, d, course, score, me) => db.posts.push({ id: 'p' + db.posts.length, user_id: u, played_on: d, course, score, summary: { holes: 18, games: ['Skins'], players: [{ name: u, gross: score, money: 0, me: true, ...me }] }, created_at: new Date().toISOString() });
post('u-nick', day(10), 'Torrey Pines South', 80, { birdies: 3, net: 72 }); post('u-nick', day(3), 'Aviara', 78, { birdies: 2, net: 70 });
post('u-sam', day(20), 'La Costa', 74, {});                       // an older post: no birdie or net numbers
post('u-sam', day(400), 'Old Course', 69, { birdies: 9, net: 66 });  // more than a year ago: left out
const dom = new JSDOM(html, { runScripts: 'dangerously', pretendToBeVisual: true, url: 'https://s.test/#account', beforeParse(w) {
  w.ResizeObserver = class { observe() {} disconnect() {} }; w.fetch = async () => ({ ok: true, json: async () => JSON.parse(courses) }); w.matchMedia = () => ({ matches: false }); w.scrollTo = () => {}; w.CSS = { escape: s => s };
  w.STROKES_CONFIG = { supabaseUrl: 'x', supabaseAnonKey: 'y' }; w.supabase = { createClient: () => srv.client() };
  w.addEventListener('error', e => errs.push(e.message)); w.console.error = (...a) => errs.push(a.map(x => x?.message || String(x)).join(' ')); } });
const w = dom.window, d = w.document, T = s => [...d.querySelectorAll(s)].map(e => e.textContent.replace(/\s+/g, ' ').trim());
const dump = n => fs.writeFileSync(SHOTS + '_shot_' + n + '.html', '<!doctype html>' + d.documentElement.outerHTML.replace(/<script[\s\S]*?<\/script>/g, ''));
const click = async (sel, ms = 80) => { const el = d.querySelector(sel); if (!el) throw new Error('missing ' + sel); el.click(); await wait(ms); };
await wait(150); d.querySelector('#acEmail').value = 'alex@example.com'; d.querySelector('#acPass').value = 'golf123';
d.querySelector('#authForm').dispatchEvent(new w.Event('submit', { bubbles: true, cancelable: true })); await wait(700);
// Alex plays 18 with Nick: birdies on holes 1 and 2, par everywhere else
w.location.hash = '#round'; await wait(100); await walkTo(d, w, 'players');
{ const fb = d.querySelector('[data-friendplay="u-nick"]'); fb.checked = true; fb.dispatchEvent(new w.Event('change', { bubbles: true })); await wait(150); }
await walkTo(d, w, 'start'); await click('[data-act=startRound]');
for (let h = 0; h < 18; h++) { if (h < 2) { const me = [...d.querySelectorAll('.prow')].find(r => /Alex/.test(r.textContent)); me.querySelector('[data-act=sc][data-d="-1"]').click(); await wait(10); } d.querySelector('[data-act=go][data-fill]').click(); await wait(10); }
await click('[data-act=finishRound]', 400);
w.location.hash = '#home'; await wait(400);
const rows = () => T('.leader .lboard li').map(t => t.replace(/\s*You\s*/, ' ')).join(' | ');
console.log('tabs:', T('.boardseg button').join(', '));
console.log('index:', rows());
await click('[data-act=homeBoard][data-v=birdies]'); console.log('birdies:', rows(), '|', T('.leader .hint')[0]);
await click('[data-act=homeBoard][data-v=gross]'); console.log('gross:', rows());
dump('boards');
await click('[data-act=homeBoard][data-v=net]'); console.log('net:', rows());
console.log('ERRORS:', errs); process.exit(0);
