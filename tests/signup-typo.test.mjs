import { appHtml } from './app.mjs';
import { JSDOM } from 'jsdom'; import fs from 'fs'; import { fileURLToPath } from 'url'; import { makeServer } from './fake.mjs';
const ROOT = fileURLToPath(new URL('..', import.meta.url));
const html = appHtml(), courses = fs.readFileSync(ROOT + 'courses.json', 'utf8');
const errs = [], wait = ms => new Promise(r => setTimeout(r, ms));
const srv = makeServer(); srv.db.autoConfirm = true; srv.addUser('4jhowe4@gmail.com', 'Jake');   // the stand-in database only signs up known emails
const dom = new JSDOM(html, { runScripts: 'dangerously', pretendToBeVisual: true, url: 'https://s.test/#account', beforeParse(w) {
  w.ResizeObserver = class { observe() {} disconnect() {} }; w.fetch = async () => ({ ok: true, json: async () => JSON.parse(courses) }); w.matchMedia = () => ({ matches: false }); w.scrollTo = () => {}; w.CSS = { escape: s => s };
  w.STROKES_CONFIG = { supabaseUrl: 'x', supabaseAnonKey: 'y' }; w.supabase = { createClient: () => srv.client() };
  w.addEventListener('error', e => errs.push(e.message)); w.console.error = (...a) => errs.push(a.map(x => x?.message || String(x)).join(' ')); } });
const w = dom.window, d = w.document, T = s => [...d.querySelectorAll(s)].map(e => e.textContent.replace(/\s+/g, ' ').trim());
const click = async (s, ms = 300) => { const el = d.querySelector(s); if (!el) throw new Error('missing ' + s); el.click(); await wait(ms); };
await wait(200);
console.log('phone option hidden:', !d.querySelector('[data-act=authMethod]'));
await click('[data-act=mode][data-mode=signup]', 80);
d.querySelector('#acFirst').value = 'Jake'; d.querySelector('#acLast').value = 'Howe'; d.querySelector('#acEmail').value = '4jhowe4@gmail.con'; d.querySelector('#acPass').value = 'golf123'; d.querySelector('#acPass2').value = 'golf123';
d.querySelector('#authForm').dispatchEvent(new w.Event('submit', { bubbles: true, cancelable: true })); await wait(200);
console.log('typo caught:', T('#view .warn')[0], '| buttons:', T('[data-act=typoUse],[data-act=typoKeep]').join(' / '));
await click('[data-act=typoUse]', 600);
console.log('signed up as:', T('#view').join(' ').match(/4jhowe4@gmail\.co\w?/)?.[0], '| signed in:', !!d.querySelector('[data-act=signOut]'));
console.log('ERRORS:', errs); process.exit(0);
