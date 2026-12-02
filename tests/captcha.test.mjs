import { appHtml } from './app.mjs';
// With a Turnstile site key set, sign-in and sign-up send a one-time Cloudflare token to Supabase,
// and a fresh token is used for each try. (Cloudflare itself is stood in for here.)
import { JSDOM } from 'jsdom'; import fs from 'fs'; import { fileURLToPath } from 'url'; import { makeServer } from './fake.mjs';
const ROOT = fileURLToPath(new URL('..', import.meta.url));
const html = appHtml(), courses = fs.readFileSync(ROOT + 'courses.json', 'utf8');
const errs = [], wait = ms => new Promise(r => setTimeout(r, ms));
const srv = makeServer(); srv.db.autoConfirm = true; srv.addUser('alex@example.com', 'Alex');
let n = 0, renders = 0;
const dom = new JSDOM(html, { runScripts: 'dangerously', pretendToBeVisual: true, url: 'https://s.test/#account', beforeParse(w) {
  w.ResizeObserver = class { observe() {} disconnect() {} }; w.fetch = async () => ({ ok: true, json: async () => JSON.parse(courses) }); w.matchMedia = () => ({ matches: false }); w.scrollTo = () => {}; w.CSS = { escape: s => s };
  w.STROKES_CONFIG = { supabaseUrl: 'x', supabaseAnonKey: 'y', turnstileSiteKey: '0x4AAAAtest' }; w.supabase = { createClient: () => srv.client() };
  const widgets = {};
  w.turnstile = { render(el, o) { renders++; const id = 'w' + renders; widgets[id] = o; setTimeout(() => o.callback('tok-' + (++n)), 50); return id; },
    reset(id) { setTimeout(() => widgets[id]?.callback('tok-' + (++n)), 50); }, remove() {} };
  w.addEventListener('error', e => errs.push(e.message)); w.console.error = (...a) => errs.push(a.map(x => x?.message || String(x)).join(' ')); } });
const w = dom.window, d = w.document;
await wait(300);
console.log('check box on page:', !!d.querySelector('#cfBox'), '| widget drawn:', renders > 0);
d.querySelector('#acEmail').value = 'alex@example.com'; d.querySelector('#acPass').value = 'wrong-pass';
d.querySelector('#authForm').dispatchEvent(new w.Event('submit', { bubbles: true, cancelable: true })); await wait(300);
d.querySelector('#acPass').value = 'golf123';
d.querySelector('#authForm').dispatchEvent(new w.Event('submit', { bubbles: true, cancelable: true })); await wait(500);
const sent = srv.db.captchas || [];
console.log('tokens sent:', sent.map(x => x.join(':')).join(', '), '| every try had one:', sent.length >= 2 && sent.every(x => x[1]), '| fresh each time:', new Set(sent.map(x => x[1])).size === sent.length);
console.log('signed in:', !!d.querySelector('[data-act=signOut]'), '| check box gone after sign-in:', !d.querySelector('#cfBox'));
console.log('ERRORS:', errs); process.exit(0);
