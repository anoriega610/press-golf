import { appHtml } from './app.mjs';
// Late adds: someone joins mid-round and their missed holes get filled in
import { walkTo } from './walk.mjs';
import { JSDOM } from 'jsdom'; import fs from 'fs'; import { makeServer } from './fake.mjs'; import { fileURLToPath } from 'url';
const ROOT = fileURLToPath(new URL('..', import.meta.url)), SHOTS = (process.env.SHOT_DIR || (await import('os')).tmpdir()) + '/';
const html = appHtml(), courses = fs.readFileSync(ROOT + 'courses.json', 'utf8');
const errs = [], shared = [], wait = ms => new Promise(r => setTimeout(r, ms));
const srv = makeServer(); srv.db.autoConfirm = true; srv.addUser('alex@example.com', 'Alex'); srv.addUser('nick@example.com', 'Nick');
srv.db.friendships.push({ id: 'f1', requester: 'u-alex', addressee: 'u-nick', status: 'accepted' });
function device(nm, url) {
  const dom = new JSDOM(html, { runScripts: 'dangerously', pretendToBeVisual: true, url: url || 'https://s.test/#account', beforeParse(w) {
    w.ResizeObserver = class { observe() {} disconnect() {} }; w.fetch = async () => ({ ok: true, json: async () => JSON.parse(courses) }); w.matchMedia = () => ({ matches: false }); w.scrollTo = () => {}; w.CSS = { escape: s => s };
    Object.defineProperty(w.navigator, 'share', { value: async o => shared.push(o.text) });
    w.STROKES_CONFIG = { supabaseUrl: 'x', supabaseAnonKey: 'y' }; w.supabase = { createClient: () => srv.client() };
    w.addEventListener('error', e => errs.push(nm + ': ' + e.message)); w.console.error = (...a) => errs.push(nm + ' console: ' + a.map(x => x?.message || String(x)).join(' ')); } });
  const w = dom.window, d = w.document;
  return { w, d, T: s => [...d.querySelectorAll(s)].map(e => e.textContent.replace(/\s+/g, ' ').trim()),
    click: async (s, ms = 80) => { const el = d.querySelector(s); if (!el) throw new Error(nm + ' missing ' + s + ' @ ' + w.location.hash); el.click(); await wait(ms); },
    sub: async s => { d.querySelector(s).dispatchEvent(new w.Event('submit', { bubbles: true, cancelable: true })); await wait(300); },
    local: () => JSON.parse(w.localStorage.getItem('strokes-v1')) };
}
const dump = (D, n) => fs.writeFileSync(SHOTS + '_shot_' + n + '.html', '<!doctype html>' + D.d.documentElement.outerHTML.replace(/<script[\s\S]*?<\/script>/g, ''));
const signIn = async (D, e) => { D.d.querySelector('#acEmail').value = e; D.d.querySelector('#acPass').value = 'golf123'; await D.sub('#authForm'); await wait(400); };
const A = device('alex'); await wait(120); await signIn(A, 'alex@example.com');
// Alex and Jack start, play 3 holes, then Kim joins on hole 4. Her missed holes get filled in from the scorecard.
A.w.location.hash = '#round'; await wait(100); await walkTo(A.d, A.w, 'players');
const addNamed = async nm => { await A.click('[data-act=addPlayer]', 100); const i = [...A.d.querySelectorAll('input[data-k=name]')].find(x => !x.value);
  i.value = nm; i.dispatchEvent(new A.w.Event('change', { bubbles: true })); await wait(80); await A.click('[data-act=pEdit][aria-expanded=true]', 60); };
await addNamed('Jack Ryan');
console.log('list rows:', A.T('.plist .prow2 .pinfo b').join(' / '), '| blocked:', A.T('.stepblock').join(''));
await walkTo(A.d, A.w, 'start'); await A.click('[data-act=startRound]', 300);
for (let h = 0; h < 3; h++) { A.d.querySelector('[data-act=go][data-fill]').click(); await wait(250); }
await wait(800); console.log('on hole:', A.local().round.hole + 1);
await A.click('[data-act=editSetup]', 120); await addNamed('Kim Lee');
dump(A, 'lateadd_players'); console.log('mid-round hint:', /fill in the holes they missed/.test(A.T('.card .hint').join(' ')));
await A.click('[data-act=backToScoring]', 200);
console.log('catch-up line:', A.T('.catchup .row span')[0]);
await A.click('.catchup [data-act=catchUpOpen]', 100);
dump(A, 'lateadd_cu'); const boxes = [...A.d.querySelectorAll('.catchup [data-cu]')]; console.log('boxes:', boxes.length);
boxes[0].value = '5'; boxes[1].value = '4'; await A.click('[data-act=catchUpSave]', 900);
const kim = A.local().players.find(p => p.name === 'Kim Lee'); console.log('kim scores:', A.local().round.scores[kim.id].slice(0, 3).map(x => x ?? '-').join(','));
console.log('still to fill:', A.T('.catchup .row span')[0]);
await A.click('.catchup [data-act=catchUpOpen]', 100); await A.click('[data-act=catchUpPar]', 900);
console.log('after par fill:', A.local().round.scores[kim.id].slice(0, 3).join(','), '| card gone:', !A.d.querySelector('.catchup'));
dump(A, 'lateadd');
console.log('ERRORS:', JSON.stringify(errs));
process.exit(0);
