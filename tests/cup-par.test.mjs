import { appHtml } from './app.mjs';
// Score entry starts at par (circles under par, squares over; Next Hole keeps par), and the Ryder Cup:
// rounds can be added or cut, each round has its own course, and the cup is editable mid-round.
import { walkTo, stepOf } from './walk.mjs';
import { JSDOM } from 'jsdom'; import fs from 'fs'; import { fileURLToPath } from 'url';
const ROOT = fileURLToPath(new URL('..', import.meta.url)), SHOTS = (process.env.SHOT_DIR || (await import('os')).tmpdir()) + '/';
const html = appHtml(), courses = fs.readFileSync(ROOT + 'courses.json', 'utf8');
const errs = [], wait = ms => new Promise(r => setTimeout(r, ms));
const dom = new JSDOM(html, { runScripts: 'dangerously', pretendToBeVisual: true, url: 'https://s.test/?demo=1#round', beforeParse(w) {
  w.ResizeObserver = class { observe() {} disconnect() {} }; w.fetch = async () => ({ ok: true, json: async () => JSON.parse(courses) }); w.matchMedia = () => ({ matches: false }); w.scrollTo = () => {}; w.CSS = { escape: s => s };
  w.addEventListener('error', e => errs.push(e.message)); w.console.error = (...a) => errs.push(a.map(x => x?.message || String(x)).join(' ')); } });
const w = dom.window, d = w.document, T = s => [...d.querySelectorAll(s)].map(e => e.textContent.replace(/\s+/g, ' ').trim());
const dump = n => fs.writeFileSync(SHOTS + '_shot_' + n + '.html', '<!doctype html>' + d.documentElement.outerHTML.replace(/<script[\s\S]*?<\/script>/g, ''));
const click = async (sel, ms = 60) => { const el = d.querySelector(sel); if (!el) throw new Error('missing ' + sel + ' on ' + stepOf(d)); el.click(); await wait(ms); };
const rows = () => [...d.querySelectorAll('.prow')].map(r => `${r.querySelector('b').textContent.trim()} ${r.querySelector('.mk').className.replace('mk big', '').trim() || 'par'}:${r.querySelector('.mk').textContent}/${r.querySelector('.scnum small').textContent}${r.querySelector('.scnum.pend') ? '(unsaved)' : ''}`).join(' ; ');
await wait(200);
await click('[data-act=discardRound]'); await click('[data-act=discardRound]');
await walkTo(d, w, 'start'); await click('[data-act=startRound]', 80);
console.log('hole 1 start:', rows());
const p = [...d.querySelectorAll('.prow')];
p[0].querySelector('[data-act=sc][data-d="-1"]').click(); await wait(40);
[...d.querySelectorAll('.prow')][1].querySelector('[data-act=sc][data-d="1"]').click(); await wait(40);
[...d.querySelectorAll('.prow')][1].querySelector('[data-act=sc][data-d="1"]').click(); await wait(40);
[...d.querySelectorAll('.prow')][2].querySelector('[data-act=scPar]').click(); await wait(40);
console.log('after taps:', rows());
dump('parentry');
const scores = () => JSON.parse(w.localStorage.getItem('strokes-v1')).round.scores;
await click('[data-act=go][data-fill]'); await wait(900);
console.log('hole 1 saved:', Object.values(scores()).map(a => a[0]).join(','), '| now on hole:', T('.hn')[0], '|', rows());
// eagle: two under
[...d.querySelectorAll('.prow')][0].querySelector('[data-act=sc][data-d="-1"]').click(); await wait(30); [...d.querySelectorAll('.prow')][0].querySelector('[data-act=sc][data-d="-1"]').click(); await wait(30);
console.log('eagle:', rows().split(' ; ')[0]);
// dots and arrows don't fill in pars
await click('.dots [data-h="5"]'); await wait(900); console.log('hole 2 after just looking:', Object.values(scores()).map(a => a[1] ?? '–').join(','));
// scorecard uses the same marks
await click('[data-act=rmode][data-m=card]'); console.log('card marks:', [...d.querySelectorAll('table.sc .mk')].slice(0, 4).map(m => (m.className.replace('mk', '').trim() || 'par') + m.textContent).join(' '));
await click('[data-act=rmode][data-m=enter]');
// ---- Ryder Cup ----
await click('[data-act=discardRound]'); await click('[data-act=discardRound]'); await walkTo(d, w, 'players');
for (let k = 0; k < 6; k++) { const c = [...d.querySelectorAll('[data-play]')].find(x => !x.checked); if (!c) break; c.checked = true; c.dispatchEvent(new w.Event('change', { bubbles: true })); await wait(50); }
console.log('cup players:', d.querySelectorAll('[data-play]:checked').length);
await walkTo(d, w, 'how'); await click('[data-act=pickHow][data-v=cup]');
console.log('cup step:', stepOf(d), '| rounds:', T('.cupround h3').join(', '), '| course pickers:', d.querySelectorAll('select[data-cf=course]').length);
const sels = () => [...d.querySelectorAll('select[data-cf=course]')], courseOpts = [...sels()[0].options].filter(o => o.value);
const setCourse = async (k, v) => { const s = sels()[k]; s.value = v; s.dispatchEvent(new w.Event('change', { bubbles: true })); await wait(60); };
await setCourse(0, courseOpts[1].value); await setCourse(1, courseOpts[2].value);
await click('[data-act=cupAddRound]'); console.log('added:', T('.cupround h3').join(', '), '| pickers:', sels().length);
await click('[data-act=cupDelRound][data-r="2"]'); console.log('cut popup:', T('.modal h2')[0]); await click('.modal [data-m="1"]', 100);
console.log('after cut:', T('.cupround h3').join(', '), '| round 2 course:', sels()[1].selectedOptions[0].textContent === courseOpts[2].textContent);
dump('cupsetup');
await click('.stepnav .pri'); console.log('tees step:', stepOf(d), '| course used:', T('.wizhead p')[0] && d.querySelector('.teerow') ? 'ok' : 'none');
const rc = JSON.parse(w.localStorage.getItem('strokes-v1') || '{}'); await wait(900);
console.log('round 1 plays its course:', JSON.parse(w.localStorage.getItem('strokes-v1')).round.courseName === courseOpts[1].textContent);
await click('.stepnav .pri'); console.log('pairings:', stepOf(d));
await click('[data-act=cupStart]', 100);
console.log('cup round live:', T('.rhead h2')[0], '| edit button:', T('[data-act=editCup]')[0]);
await click('[data-act=editCup]');
console.log('editing:', T('.wizhead h1')[0], '| steps:', T('.wizhead span')[0], '| live round locked:', T('.cupround .chip')[0], '| cut buttons:', d.querySelectorAll('[data-act=cupDelRound]').length, '| team buttons off:', [...d.querySelectorAll('[data-act=cupSide]')].every(b => b.disabled));
await click('[data-act=cupAddRound]'); console.log('added mid-cup:', T('.cupround h3').join(', '));
await click('[data-act=cupDelRound][data-r="1"]'); await click('.modal [data-m="1"]', 100); console.log('cut mid-cup:', T('.cupround h3').join(', '));
await click('[data-act=backToScoring]'); console.log('back to scoring:', !!d.querySelector('.holehead'));
console.log('ERRORS:', errs); process.exit(0);
