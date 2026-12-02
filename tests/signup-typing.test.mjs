import { appHtml } from './app.mjs';
// Someone opens a group invite link on a slow phone and starts typing before the page finishes its
// background work (group name lookup, sign-in check, install offer). Nothing they type may disappear.
import { JSDOM } from 'jsdom'; import fs from 'fs'; import { fileURLToPath } from 'url'; import { makeServer } from './fake.mjs';
const ROOT = fileURLToPath(new URL('..', import.meta.url));
const html = appHtml(), courses = fs.readFileSync(ROOT + 'courses.json', 'utf8');
const errs = [], wait = ms => new Promise(r => setTimeout(r, ms));
const srv = makeServer(); srv.db.autoConfirm = true; srv.addUser('alex@example.com', 'Alex');
srv.db.groups.push({ id: 'g1', name: 'Denver', owner: 'u-alex', invite_code: 'gdenver12345', created_at: new Date().toISOString() });
srv.db.group_members.push({ group_id: 'g1', user_id: 'u-alex', status: 'joined' });
const slow = () => { const c = srv.client(), rpc = c.rpc.bind(c); c.rpc = (n, a) => n === 'group_by_code' ? new Promise(r => setTimeout(() => r(rpc(n, a)), 1500)) : rpc(n, a); return c; };
const dom = new JSDOM(html, { runScripts: 'dangerously', pretendToBeVisual: true, url: 'https://s.test/?group=gdenver12345', beforeParse(w) {
  w.ResizeObserver = class { observe() {} disconnect() {} }; w.fetch = async () => ({ ok: true, json: async () => JSON.parse(courses) }); w.matchMedia = () => ({ matches: false }); w.scrollTo = () => {}; w.CSS = { escape: s => s };
  w.STROKES_CONFIG = { supabaseUrl: 'x', supabaseAnonKey: 'y' }; w.supabase = { createClient: slow };
  w.addEventListener('error', e => errs.push(e.message)); w.console.error = (...a) => errs.push(a.map(x => x?.message || String(x)).join(' ')); } });
const w = dom.window, d = w.document, T = s => [...d.querySelectorAll(s)].map(e => e.textContent.replace(/\s+/g, ' ').trim());
await wait(300);
console.log('lands on:', w.location.hash, '| sign-up form:', !!d.querySelector('#acPass2'));
const fn = d.querySelector('#acFirst'); fn.focus(); fn.value = 'Jo'; fn.dispatchEvent(new w.Event('input', { bubbles: true }));
const ln = d.querySelector('#acLast'); ln.focus(); ln.value = 'Park'; ln.dispatchEvent(new w.Event('input', { bubbles: true }));
const em = d.querySelector('#acEmail'); em.focus(); em.value = 'friend@gmail.com'; em.dispatchEvent(new w.Event('input', { bubbles: true }));
const pw = d.querySelector('#acPass'); pw.focus(); pw.value = 'golf1234'; pw.dispatchEvent(new w.Event('input', { bubbles: true }));
em.dispatchEvent(new w.Event('change', { bubbles: true }));                 // "clicked out of" the email box
const bip = new w.Event('beforeinstallprompt'); bip.prompt = () => {}; w.dispatchEvent(bip);   // Android's install offer
await wait(1800);                                                           // the slow group lookup lands
console.log('banner:', T('.invite b')[0]);
console.log('after background redraws: email =', d.querySelector('#acEmail').value, '| password kept:', d.querySelector('#acPass').value === 'golf1234', '| focus kept:', d.activeElement?.id);
console.log('names kept:', d.querySelector('#acFirst').value, d.querySelector('#acLast').value);
console.log('ERRORS:', errs); process.exit(0);
