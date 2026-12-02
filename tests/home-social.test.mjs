import { appHtml } from './app.mjs';
// Home shows your entered GHIN index (not one worked out from posted scores), then a friends leaderboard,
// then the round buttons; stats show top games. Social runs Profile, Friends, Groups, Feed, Notifications.
import { JSDOM } from 'jsdom'; import fs from 'fs'; import { fileURLToPath } from 'url'; import { makeServer } from './fake.mjs';
const ROOT = fileURLToPath(new URL('..', import.meta.url)), SHOTS = (process.env.SHOT_DIR || (await import('os')).tmpdir()) + '/';
const html = appHtml(), courses = fs.readFileSync(ROOT + 'courses.json', 'utf8');
const errs = [], wait = ms => new Promise(r => setTimeout(r, ms));
const srv = makeServer(); srv.db.autoConfirm = true;
for (const [e, n, i] of [['alex@example.com', 'Alex', null], ['nick@example.com', 'Nick', 8.4], ['dan@example.com', 'Dan', 15.1], ['sam@example.com', 'Sam', 3.2]]) { srv.addUser(e, n); srv.db.profiles.find(p => p.display_name === n).handicap_index = i; }
['u-nick', 'u-dan', 'u-sam'].forEach((f, k) => srv.db.friendships.push({ id: 'f' + k, requester: 'u-alex', addressee: f, status: 'accepted' }));
const dom = new JSDOM(html, { runScripts: 'dangerously', pretendToBeVisual: true, url: 'https://s.test/?demo=1#account', beforeParse(w) {
  w.ResizeObserver = class { observe() {} disconnect() {} }; w.fetch = async () => ({ ok: true, json: async () => JSON.parse(courses) }); w.matchMedia = () => ({ matches: false }); w.scrollTo = () => {}; w.CSS = { escape: s => s };
  w.STROKES_CONFIG = { supabaseUrl: 'x', supabaseAnonKey: 'y' }; w.supabase = { createClient: () => srv.client() };
  w.addEventListener('error', e => errs.push(e.message)); w.console.error = (...a) => errs.push(a.map(x => x?.message || String(x)).join(' ')); } });
const w = dom.window, d = w.document, T = s => [...d.querySelectorAll(s)].map(e => e.textContent.replace(/\s+/g, ' ').trim());
const dump = n => fs.writeFileSync(SHOTS + '_shot_' + n + '.html', '<!doctype html>' + d.documentElement.outerHTML.replace(/<script[\s\S]*?<\/script>/g, ''));
await wait(150); d.querySelector('#acEmail').value = 'alex@example.com'; d.querySelector('#acPass').value = 'golf123';
d.querySelector('#authForm').dispatchEvent(new w.Event('submit', { bubbles: true, cancelable: true })); await wait(600);
d.querySelector('#pfIdx').value = '11.7'; d.querySelector('#pfGhin').value = '1234567'; d.querySelector('#profileForm').dispatchEvent(new w.Event('submit', { bubbles: true, cancelable: true })); await wait(500);
// post a handicap score far from 11.7: Home must still show the entered index
w.location.hash = '#handicap'; await wait(80); d.querySelector('#h-course').value = 'Torrey Pines · Blue'; d.querySelector('#h-score').value = '99';
d.querySelector('#histForm').dispatchEvent(new w.Event('submit', { bubbles: true, cancelable: true })); await wait(100);
w.location.hash = '#home'; await wait(200);
const order = [...d.querySelectorAll('.home > section')].map(x => x.classList.contains('hero') ? 'index' : x.classList.contains('leader') ? 'leaderboard' : x.classList.contains('live-round') ? 'round buttons' : (x.querySelector('h2')?.textContent || '').trim()).filter(Boolean);
console.log('home index:', T('.hero .idx')[0], '|', T('.hero .hint')[0]);
console.log('home order:', order.slice(0, 4).join(' > '));
console.log('leaderboard:', T('.lboard li').join(' | '));
console.log('stats:', T('.tiles .tile span').join(' / '));
dump('home2');
w.location.hash = '#social'; await wait(300);
const sOrder = [...d.querySelectorAll('#view > section')].map(x => (x.querySelector('h2')?.textContent || (x.querySelector('.avatar') ? 'Profile' : '')).trim()).filter(Boolean);
console.log('social order:', sOrder.join(' > '));
dump('social2');
console.log('ERRORS:', errs); process.exit(0);
