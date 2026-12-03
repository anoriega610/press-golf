import { appHtml } from './app.mjs';
// Someone brand new (or who made an account) sees no round in progress, no sample players and no
// borrowed name; a phone still holding the old untouched sample round is cleared on load.
import { JSDOM } from 'jsdom'; import fs from 'fs'; import { fileURLToPath } from 'url';
const ROOT = fileURLToPath(new URL('..', import.meta.url));
const html = appHtml(), courses = fs.readFileSync(ROOT + 'courses.json', 'utf8');
const errs = [], wait = ms => new Promise(r => setTimeout(r, ms));
function open(url, seed) { const dom = new JSDOM(html, { runScripts: 'dangerously', pretendToBeVisual: true, url, beforeParse(w) {
  w.ResizeObserver = class { observe() {} disconnect() {} }; w.fetch = async () => ({ ok: true, json: async () => JSON.parse(courses) }); w.matchMedia = () => ({ matches: false }); w.scrollTo = () => {}; w.CSS = { escape: s => s };
  if (seed) w.localStorage.setItem('strokes-v1', seed);
  w.addEventListener('error', e => errs.push(e.message)); w.console.error = (...a) => errs.push(a.map(x => x?.message || String(x)).join(' ')); } });
  const w = dom.window, d = w.document; return { w, d, T: s => [...d.querySelectorAll(s)].map(e => e.textContent.replace(/\s+/g, ' ').trim()) }; }
const A = open('https://s.test/#home'); await wait(250);
console.log('new person home:', A.T('.home h2').join(' | '), '| round in progress:', A.T('.home').join(' ').includes('Round in Progress'), '| greeting:', A.T('.hello')[0], '| set up button:', !!A.d.querySelector('.home [data-act=newDraft]'), '| order:', A.T('.home > section h2').filter(t => /Your Stats|Friends Leaderboard/.test(t)).join(' > '));
A.w.location.hash = '#round'; await wait(60);
console.log('play starts at:', A.T('.wizhead h1')[0], '| play again:', !!A.d.querySelector('[data-act=playAgain]'));
// the demo still works
const D = open('https://s.test/?demo=1#home'); await wait(250);
console.log('demo shows sample:', D.T('.home').join(' ').includes('Round in Progress'));
await wait(900); const sampleSave = D.w.localStorage.getItem('strokes-v1') || JSON.stringify({ sample: true });
// a phone that saved the untouched sample earlier opens normally: sample gone
const B = open('https://s.test/#home', sampleSave.includes('"sample":true') ? sampleSave : null); await wait(250);
console.log('old sample cleared:', !B.T('.home').join(' ').includes('Round in Progress'), '| no Alex:', !B.T('.hello').join(' ').includes('Alex'));
// someone who saved their profile while the sample showed: it looked like their own round
const D2 = open('https://s.test/?demo=1#account'); await wait(250);
D2.d.querySelector('#pfFirst').value = 'Jake'; D2.d.querySelector('#profileForm').dispatchEvent(new D2.w.Event('submit', { bubbles: true, cancelable: true })); await wait(900);
const kept = D2.w.localStorage.getItem('strokes-v1');
console.log('profile saved over sample:', JSON.parse(kept).sample === false && JSON.parse(kept).round.started === true);
const C = open('https://s.test/#home', kept); await wait(300);
console.log('leftover sample cleared:', !C.T('.home').join(' ').includes('Round in Progress'), '| name kept:', C.T('.hello')[0], '| sample players gone:', await (async () => { await wait(900); const st = JSON.parse(C.w.localStorage.getItem('strokes-v1')); return st.players.map(p => p.name).join(','); })());
console.log('ERRORS:', errs); process.exit(0);
