import { appHtml } from './app.mjs';
// First and last names: an older account without them is asked once and the name saves to the server;
// friends show by full name in the round and leaderboard, by @username in the feed.
import { JSDOM } from 'jsdom'; import fs from 'fs'; import { fileURLToPath } from 'url'; import { makeServer } from './fake.mjs';
const ROOT = fileURLToPath(new URL('..', import.meta.url)), SHOTS = (process.env.SHOT_DIR || (await import('os')).tmpdir()) + '/';
const html = appHtml(), courses = fs.readFileSync(ROOT + 'courses.json', 'utf8');
const errs = [], wait = ms => new Promise(r => setTimeout(r, ms));
const srv = makeServer(); srv.db.autoConfirm = true;
srv.addUser('alex@example.com', 'Alex'); srv.addUser('nick@example.com', 'Nick');
// Alex's account is from before names were required: only an email-style display name
Object.assign(srv.db.profiles.find(p => p.id === 'u-alex'), { display_name: 'anoriega610', first_name: '', last_name: '' });
Object.assign(srv.db.profiles.find(p => p.id === 'u-nick'), { display_name: 'Nick Noriega', first_name: 'Nick', last_name: 'Noriega', username: 'nickn', handicap_index: 8.4 });
srv.db.friendships.push({ id: 'f1', requester: 'u-alex', addressee: 'u-nick', status: 'accepted' });
srv.db.posts.push({ id: 'p1', user_id: 'u-nick', course: 'Torrey Pines', played_on: '2026-11-28', score: 84, summary: {}, created_at: new Date().toISOString() });
const dom = new JSDOM(html, { runScripts: 'dangerously', pretendToBeVisual: true, url: 'https://s.test/#account', beforeParse(w) {
  w.ResizeObserver = class { observe() {} disconnect() {} }; w.fetch = async () => ({ ok: true, json: async () => JSON.parse(courses) }); w.matchMedia = () => ({ matches: false }); w.scrollTo = () => {}; w.CSS = { escape: s => s };
  w.STROKES_CONFIG = { supabaseUrl: 'x', supabaseAnonKey: 'y' }; w.supabase = { createClient: () => srv.client() };
  w.addEventListener('error', e => errs.push(e.message)); w.console.error = (...a) => errs.push(a.map(x => x?.message || String(x)).join(' ')); } });
const w = dom.window, d = w.document, T = s => [...d.querySelectorAll(s)].map(e => e.textContent.replace(/\s+/g, ' ').trim());
const dump = n => fs.writeFileSync(SHOTS + '_shot_' + n + '.html', '<!doctype html>' + d.documentElement.outerHTML.replace(/<script[\s\S]*?<\/script>/g, ''));
await wait(150);
// the sign-up form asks for first and last name
d.querySelector('[data-act=mode][data-mode=signup]').click(); await wait(80);
console.log('sign-up fields:', T('#authForm label.f').map(x => x.split(/\s{2,}/)[0]).slice(0, 3).join(', '));
d.querySelector('#acEmail').value = 'new@example.com'; d.querySelector('#acPass').value = 'golf123'; d.querySelector('#acPass2').value = 'golf123';
d.querySelector('#authForm').dispatchEvent(new w.Event('submit', { bubbles: true, cancelable: true })); await wait(150);
console.log('without names:', T('#view .warn')[0]);
d.querySelector('[data-act=mode][data-mode=signin]').click(); await wait(80);
d.querySelector('#acEmail').value = 'alex@example.com'; d.querySelector('#acPass').value = 'golf123';
d.querySelector('#authForm').dispatchEvent(new w.Event('submit', { bubbles: true, cancelable: true })); await wait(700);
console.log('name prompt:', T('.namebox h2')[0], '|', T('.namebox .mbody')[0]);
dump('nameprompt');
d.querySelector('#npFirst').value = 'Alex'; d.querySelector('.namebox form').dispatchEvent(new w.Event('submit', { bubbles: true, cancelable: true })); await wait(100);
console.log('only first name:', T('#npMsg')[0]);
d.querySelector('#npLast').value = ' Noriega '; d.querySelector('.namebox form').dispatchEvent(new w.Event('submit', { bubbles: true, cancelable: true })); await wait(300);
const sp = srv.db.profiles.find(p => p.id === 'u-alex');
console.log('saved:', !d.querySelector('.namebox'), '|', sp.first_name, '/', sp.last_name, '/', sp.display_name);
console.log('profile form:', d.querySelector('#pfFirst')?.value, d.querySelector('#pfLast')?.value);
// Home leaderboard and the round use full names
w.location.hash = '#home'; await wait(200);
console.log('leaderboard:', T('.lboard li').join(' | '));
// the feed uses @username
w.location.hash = '#social'; await wait(400);
console.log('feed author:', T('.post .rhead b')[0]);
// signing in again on another device doesn't ask again
const dom2 = new JSDOM(html, { runScripts: 'dangerously', pretendToBeVisual: true, url: 'https://s.test/#account', beforeParse(x) {
  x.ResizeObserver = w.ResizeObserver; x.fetch = w.fetch; x.matchMedia = w.matchMedia; x.scrollTo = () => {}; x.CSS = w.CSS; x.STROKES_CONFIG = w.STROKES_CONFIG; x.supabase = w.supabase;
  x.addEventListener('error', e => errs.push(e.message)); } });
await wait(150); const d2 = dom2.window.document;
d2.querySelector('#acEmail').value = 'alex@example.com'; d2.querySelector('#acPass').value = 'golf123';
d2.querySelector('#authForm').dispatchEvent(new dom2.window.Event('submit', { bubbles: true, cancelable: true })); await wait(700);
console.log('second device asks again:', !!d2.querySelector('.namebox'), '| name there:', d2.querySelector('#pfFirst')?.value, d2.querySelector('#pfLast')?.value);
console.log('ERRORS:', errs); process.exit(0);
