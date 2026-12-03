import { appHtml } from './app.mjs';
// Stand-ins: start the round with a friend typed in, they open the invite link mid-round and take over
// that spot (scores kept). "Allowed to edit scores" lets them enter scores from their own phone.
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
// Alex types Nick in by name (a stand-in), starts right away, plays two holes
A.w.location.hash = '#round'; await wait(100); await walkTo(A.d, A.w, 'players');
await A.click('[data-act=addPlayer]', 100);
const nmIn = [...A.d.querySelectorAll('input[data-k=name]')].find(i => !i.disabled && !i.value || /Player/.test(i.value));
nmIn.value = 'Nick'; nmIn.dispatchEvent(new A.w.Event('change', { bubbles: true })); await wait(100);
console.log('stand-in tag:', A.T('.chip').filter(t => t === 'Stand-in').length, '| editor box off until they join:', !A.d.querySelector('[data-editor]') && !!A.d.querySelector('.editchk.muted'));
dump(A, 'standin_players');
await A.click('[data-act=shareLink][data-k=join]', 500); const url = shared.pop().match(/https:\S+/)[0];
await walkTo(A.d, A.w, 'start'); await A.click('[data-act=startRound]', 300);
for (let h = 0; h < 2; h++) { A.d.querySelector('[data-act=go][data-fill]').click(); await wait(300); }
// Nick opens the invite link during the round
const N = device('nick'); await wait(120); await signIn(N, 'nick@example.com');
const N2 = device('nick-link', url); await wait(150); await N2.click('[data-act=joinWithAccount][data-m=signin]'); await signIn(N2, 'nick@example.com'); await wait(600);
console.log('claim list:', N2.T('.claimopt').join(' | '));
dump(N2, 'standin_claim');
const pick = N2.d.querySelector('input[name=jnClaim]:not([value=""])'); pick.checked = true; pick.dispatchEvent(new N2.w.Event('change', { bubbles: true })); await wait(80);
console.log('button:', N2.T('[data-act=joinAsMe]')[0]);
await N2.click('[data-act=joinAsMe]', 500);
console.log('nick:', N2.T('main h2')[0]);
await wait(9000);   // the host's phone picks up the join
const p = A.local().players.find(x => x.friendId === 'u-nick'), r = A.local().round;
console.log('host: spot taken over:', !!p, '| name:', p?.name, '| scores kept:', (r.scores[p?.id] || []).filter(x => x != null).length, '| still one Nick:', A.local().players.filter(x => /Nick/.test(x.name)).length);
// Alex ticks "Allowed to edit scores" for Nick
await A.click('[data-act=editSetup]', 100);
const box = A.d.querySelector(`[data-editor="${p.id}"]`); console.log('editor box now on:', !box.disabled);
box.checked = true; box.dispatchEvent(new A.w.Event('change', { bubbles: true })); await wait(400);
await A.click('[data-act=doneEditing]', 600).catch(async () => { await A.click('[data-act=backToScoring]', 600); });
await wait(5000);
console.log('nick phone:', N2.T('.chip.good')[0], '| scoring screen:', !!N2.d.querySelector('.prow'));
dump(N2, 'standin_editor');
// Nick enters a score on hole 3 from his phone
const myRow = [...N2.d.querySelectorAll('.prow')].find(rw => /Nick/.test(rw.textContent));
myRow.querySelector('[data-act=sc][data-d="1"]').click(); await wait(2500);
const sv = srv.db.live_rounds[0].state.round.scores[p.id];
console.log('server has nick hole 3:', sv[2]);
console.log('ERRORS:', errs); process.exit(0);
