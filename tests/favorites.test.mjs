// Favorites: star games in the Game Guide (they show first on the Games step) and star courses
// (one-tap picks on the Course step); both are saved with your data.
import { JSDOM } from 'jsdom'; import fs from 'fs'; import { fileURLToPath } from 'url';
const ROOT = fileURLToPath(new URL('..', import.meta.url)), SHOTS = (process.env.SHOT_DIR || (await import('os')).tmpdir()) + '/';
const html = fs.readFileSync(ROOT + 'index.html', 'utf8'), courses = fs.readFileSync(ROOT + 'courses.json', 'utf8');
const errs = [], wait = ms => new Promise(r => setTimeout(r, ms));
const dom = new JSDOM(html, { runScripts: 'dangerously', pretendToBeVisual: true, url: 'https://s.test/?demo=1#games', beforeParse(w) {
  w.ResizeObserver = class { observe() {} disconnect() {} }; w.fetch = async () => ({ ok: true, json: async () => JSON.parse(courses) }); w.matchMedia = () => ({ matches: false }); w.scrollTo = () => {}; w.CSS = { escape: s => s };
  w.addEventListener('error', e => errs.push(e.message)); w.console.error = (...a) => errs.push(a.map(x => x?.message || String(x)).join(' ')); } });
const w = dom.window, d = w.document, T = s => [...d.querySelectorAll(s)].map(e => e.textContent.replace(/\s+/g, ' ').trim());
const dump = n => fs.writeFileSync(SHOTS + '_shot_' + n + '.html', '<!doctype html>' + d.documentElement.outerHTML.replace(/<script[\s\S]*?<\/script>/g, ''));
const click = async (sel, ms = 60) => { const el = d.querySelector(sel); if (!el) throw new Error('missing ' + sel); el.click(); await wait(ms); };
const go = async h => { w.location.hash = h; await wait(150); };
await wait(200);
console.log('empty favorites:', T('#gk-Favorites p')[0]);
await click('#game-hilo [data-act=fav]'); await click('#game-wolf [data-act=fav]');
console.log('favorites:', T('#gk-Favorites h3').join(', '), '| hi-lo star:', T('#game-hilo .favbtn')[0], d.querySelector('#game-hilo .favbtn').getAttribute('aria-pressed'), '| jump chip:', T('.gjump a')[0]);
dump('favgames');
await click('#gk-Favorites [data-act=fav][data-id=hilo]');
console.log('after unstar:', T('#gk-Favorites h3').join(', '));
await click('#game-hilo [data-act=fav]');   // back on: favorites are Hi-Lo then Wolf (newest first)
// Games step: favorites first
await go('#round'); await click('[data-act=discardRound]'); await click('[data-act=discardRound]'); await click('[data-act=pickFormat][data-f=four]'); await click('[data-act=pickEvent][data-e=single]');
const sel = d.querySelector('#coursePick'); const first = [...sel.options].find(o => o.value && o.value !== '__none');
sel.value = first.value; sel.dispatchEvent(new w.Event('change', { bubbles: true })); await wait(80);
console.log('course star:', T('.favrow')[0]);
await click('.favrow [data-act=fav]');
console.log('course starred:', T('.favrow .favbtn')[0], '| quick picks:', T('.favpick button').join(', '), '| select group:', [...sel.ownerDocument.querySelectorAll('#coursePick optgroup')].map(g => g.label)[0]);
dump('favcourse');
await click('.stepnav .pri'); await click('.stepnav .pri'); await click('.stepnav .pri');
console.log('games step first picks:', T('.gpick button b').slice(0, 3).join(' | '));
// a new setup: one tap on the favorite course
for (let i = 0; i < 3; i++) await click('.stepnav button:first-child');
console.log('back on:', T('.wizhead h1')[0]);
const other = [...d.querySelector('#coursePick').options].filter(o => o.value && o.value !== '__none')[3];
const p = d.querySelector('#coursePick'); p.value = other.value; p.dispatchEvent(new w.Event('change', { bubbles: true })); await wait(80);
const before = T('.favrow b')[0]; await click('.favpick button'); console.log('quick pick:', before, '->', T('.favrow b')[0]);
await wait(900); const st = JSON.parse(w.localStorage.getItem('strokes-v1'));
console.log('saved:', JSON.stringify(st.favGames), '|', st.favCourses.length === 1 && st.favCourses[0] === first.value);
console.log('ERRORS:', errs); process.exit(0);
