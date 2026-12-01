import { JSDOM } from 'jsdom'; import fs from 'fs'; import { fileURLToPath } from 'url'; import { makeServer } from './fake.mjs';
const ROOT = fileURLToPath(new URL('..', import.meta.url));
const html = fs.readFileSync(ROOT + 'index.html', 'utf8'), courses = fs.readFileSync(ROOT + 'courses.json', 'utf8');
const errs = [], shared = [], wait = ms => new Promise(r => setTimeout(r, ms));
const srv = makeServer(); srv.db.autoConfirm = true; srv.addUser('alex@example.com', 'Alex');
function device(nm, url) { const dom = new JSDOM(html, { runScripts: 'dangerously', pretendToBeVisual: true, url: url || 'https://s.test/?demo=1#account', beforeParse(w) {
  w.ResizeObserver = class { observe() {} disconnect() {} }; w.fetch = async () => ({ ok: true, json: async () => JSON.parse(courses) }); w.matchMedia = () => ({ matches: false }); w.scrollTo = () => {}; w.CSS = { escape: s => s };
  Object.defineProperty(w.navigator, 'share', { value: async o => shared.push(o.text) });
  w.STROKES_CONFIG = { supabaseUrl: 'x', supabaseAnonKey: 'y' }; w.supabase = { createClient: () => srv.client() };
  w.addEventListener('error', e => errs.push(nm + ': ' + e.message)); w.console.error = (...a) => errs.push(nm + ' console: ' + a.map(x => x?.message || String(x)).join(' ')); } });
  const w = dom.window, d = w.document; return { w, d, T: s => [...d.querySelectorAll(s)].map(e => e.textContent.replace(/\s+/g, ' ').trim()),
    click: async (s, ms = 120) => { const el = d.querySelector(s); if (!el) throw new Error(nm + ' missing ' + s); el.click(); await wait(ms); },
    sub: async s => { d.querySelector(s).dispatchEvent(new w.Event('submit', { bubbles: true, cancelable: true })); await wait(300); } }; }
const A = device('alex'); await wait(120); A.d.querySelector('#acEmail').value = 'alex@example.com'; A.d.querySelector('#acPass').value = 'golf123'; await A.sub('#authForm'); await wait(200);
A.w.location.hash = '#round'; await wait(60); await A.click('[data-act=discardRound]'); await A.click('[data-act=discardRound]');
await A.click('[data-act=pickFormat][data-f=four]'); await A.click('[data-act=pickEvent][data-e=single]'); {const sel=A.d.querySelector('#coursePick'); sel.value=[...sel.options].find(o=>o.value&&o.value!=='__none').value; sel.dispatchEvent(new A.w.Event('change',{bubbles:true})); await new Promise(r=>setTimeout(r,80));} await A.click('.stepnav .pri');
await A.click('[data-act=shareLink][data-k=join]', 500); const oldUrl = shared.pop().match(/https:\S+/)[0];
await A.click('[data-act=resetLinks]'); console.log('popup:', A.T('.modal h2')[0]); await A.click('.modal [data-m="1"]', 400);
await A.click('[data-act=shareLink][data-k=join]', 500); const newUrl = shared.pop().match(/https:\S+/)[0];
console.log('link changed:', oldUrl !== newUrl);
const O = device('old', oldUrl); await wait(500); console.log('old link form:', !!O.d.querySelector('#joinForm'), '|', O.T('main h2, main p').join(' ').slice(0, 80));
const N = device('new', newUrl); await wait(500); console.log('new link form:', !!N.d.querySelector('#joinForm'));
console.log('ERRORS:', errs); process.exit(0);
