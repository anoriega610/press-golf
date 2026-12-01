// A new round starts with no course; Next waits for one. Pay lists nothing until the round starts.
// Data saved under the app's old storage name ("press-golf-v1") moves to "strokes-v1".
import { JSDOM } from 'jsdom'; import fs from 'fs'; import { fileURLToPath } from 'url';
const ROOT = fileURLToPath(new URL('..', import.meta.url));
const html = fs.readFileSync(ROOT + 'index.html', 'utf8'), courses = fs.readFileSync(ROOT + 'courses.json', 'utf8');
const errs = [], wait = ms => new Promise(r => setTimeout(r, ms));
function open(seed) { const dom = new JSDOM(html, { runScripts: 'dangerously', pretendToBeVisual: true, url: 'https://s.test/?demo=1#round', beforeParse(w) {
  w.ResizeObserver = class { observe() {} disconnect() {} }; w.fetch = async () => ({ ok: true, json: async () => JSON.parse(courses) }); w.matchMedia = () => ({ matches: false }); w.scrollTo = () => {}; w.CSS = { escape: s => s };
  if (seed) w.localStorage.setItem('press-golf-v1', seed);
  w.addEventListener('error', e => errs.push(e.message)); w.console.error = (...a) => errs.push(a.map(x => x?.message || String(x)).join(' ')); } });
  const w = dom.window, d = w.document; return { w, d, T: s => [...d.querySelectorAll(s)].map(e => e.textContent.replace(/\s+/g, ' ').trim()),
    click: async (s, ms = 80) => { const el = d.querySelector(s); if (!el) throw new Error('missing ' + s); el.click(); await wait(ms); } }; }
const A = open(); await wait(200);
await A.click('[data-act=discardRound]'); await A.click('[data-act=discardRound]');
A.w.location.hash = '#results'; await wait(60); console.log('pay before start:', A.T('main h2')[0], '|', A.T('main p')[0]?.slice(0, 40), '| game rows:', A.d.querySelectorAll('.mbar, .tx').length);
A.w.location.hash = '#round'; await wait(60);
await A.click('[data-act=pickFormat][data-f=four]'); await A.click('[data-act=pickEvent][data-e=single]');
const nx = () => A.d.querySelector('.stepnav .pri');
console.log('course step:', A.T('.wizhead h1')[0], '| picked shown:', A.d.querySelector('#coursePick').selectedOptions[0].textContent, '| tees table:', !!A.d.querySelector('.teetable'), '| next disabled:', nx().disabled, '|', A.T('.stepnav + .hint')[0]);
const sel = A.d.querySelector('#coursePick'); sel.value = [...sel.options].find(o => o.value && o.value !== '__none').value; sel.dispatchEvent(new A.w.Event('change', { bubbles: true })); await wait(80);
console.log('after picking:', A.d.querySelector('#coursePick').selectedOptions[0].textContent, '| tees table:', !!A.d.querySelector('.teetable'), '| next disabled:', nx().disabled);
await wait(900);
const saved = A.w.localStorage.getItem('strokes-v1');
console.log('saved under new name:', !!saved, '| old name used:', A.w.localStorage.getItem('press-golf-v1') !== null);
// a phone that still has data under the old name
const B = open(saved); await wait(300);
if (B.d.querySelector('[data-act=pickFormat]')) { await B.click('[data-act=pickFormat][data-f=four]'); await B.click('[data-act=pickEvent][data-e=single]'); }
await wait(900);
console.log('old save loaded:', B.d.querySelector('#coursePick')?.selectedOptions[0]?.textContent === A.d.querySelector('#coursePick').selectedOptions[0].textContent, '| moved to new name:', !!B.w.localStorage.getItem('strokes-v1'), '| old name cleared:', B.w.localStorage.getItem('press-golf-v1') === null);
console.log('ERRORS:', errs); process.exit(0);
