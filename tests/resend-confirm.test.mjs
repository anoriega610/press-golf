import { appHtml } from './app.mjs';
import { JSDOM } from 'jsdom'; import fs from 'fs'; import { fileURLToPath } from 'url'; import { makeServer } from './fake.mjs';
const ROOT = fileURLToPath(new URL('..', import.meta.url));
const html = appHtml(), courses = fs.readFileSync(ROOT + 'courses.json', 'utf8');
const errs = [], wait = ms => new Promise(r => setTimeout(r, ms));
const srv = makeServer(); srv.addUser('stuck@gmail.com', 'Stuck'); srv.db.users['stuck@gmail.com'].unconfirmed = true;
const dom = new JSDOM(html, { runScripts: 'dangerously', pretendToBeVisual: true, url: 'https://s.test/#account', beforeParse(w) {
  w.ResizeObserver = class { observe() {} disconnect() {} }; w.fetch = async () => ({ ok: true, json: async () => JSON.parse(courses) }); w.matchMedia = () => ({ matches: false }); w.scrollTo = () => {}; w.CSS = { escape: s => s };
  w.STROKES_CONFIG = { supabaseUrl: 'x', supabaseAnonKey: 'y' }; w.supabase = { createClient: () => srv.client() };
  w.addEventListener('error', e => errs.push(e.message)); w.console.error = (...a) => errs.push(a.map(x => x?.message || String(x)).join(' ')); } });
const w = dom.window, d = w.document, T = s => [...d.querySelectorAll(s)].map(e => e.textContent.replace(/\s+/g, ' ').trim());
await wait(200);
d.querySelector('#acEmail').value = 'stuck@gmail.com'; d.querySelector('#acPass').value = 'golf123';
d.querySelector('#authForm').dispatchEvent(new w.Event('submit', { bubbles: true, cancelable: true })); await wait(300);
console.log('sign-in message:', T('#view .warn')[0], '| resend button:', T('[data-act=resendConfirm]')[0]);
d.querySelector('[data-act=resendConfirm]').click(); await wait(300);
console.log('after resend:', T('#view .hint').find(t => /new confirmation/.test(t)), '| sent to:', (srv.db.resent || []).join(','), '| button:', T('[data-act=resendConfirm]')[0], '| disabled:', d.querySelector('[data-act=resendConfirm]').disabled);
d.querySelector('[data-act=resendConfirm]').click(); await wait(100); console.log('second tap ignored:', (srv.db.resent || []).length === 1);
console.log('ERRORS:', errs); process.exit(0);
