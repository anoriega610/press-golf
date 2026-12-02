import { appHtml } from './app.mjs';
// Finding friends: search by name (start of each word), username or email; People You May Know from
// group-mates and friends of friends; hiding a suggestion; turning off "find me by name".
import { JSDOM } from 'jsdom'; import fs from 'fs'; import { fileURLToPath } from 'url'; import { makeServer } from './fake.mjs';
const ROOT = fileURLToPath(new URL('..', import.meta.url)), SHOTS = (process.env.SHOT_DIR || (await import('os')).tmpdir()) + '/';
const html = appHtml(), courses = fs.readFileSync(ROOT + 'courses.json', 'utf8');
const errs = [], wait = ms => new Promise(r => setTimeout(r, ms));
const srv = makeServer(); srv.db.autoConfirm = true;
const people = [['alex', 'Alex', 'Noriega'], ['nick', 'Nick', 'Noriega'], ['sam', 'Sam', 'Lee'], ['jo', 'Jo', 'Park'], ['eve', 'Eve', 'Nolan']];
for (const [k, f, l] of people) { srv.addUser(k + '@example.com', f); Object.assign(srv.db.profiles.find(p => p.id === 'u-' + f.toLowerCase()), { first_name: f, last_name: l, display_name: f + ' ' + l, username: k + 'g' }); }
srv.db.friendships.push({ id: 'f1', requester: 'u-alex', addressee: 'u-nick', status: 'accepted' }, { id: 'f2', requester: 'u-nick', addressee: 'u-sam', status: 'accepted' });
srv.db.groups.push({ id: 'g1', name: 'Sunday Crew', owner: 'u-alex', invite_code: 'gsun', created_at: new Date().toISOString() });
srv.db.group_members.push({ group_id: 'g1', user_id: 'u-alex', status: 'joined' }, { group_id: 'g1', user_id: 'u-jo', status: 'joined' });
const dom = new JSDOM(html, { runScripts: 'dangerously', pretendToBeVisual: true, url: 'https://s.test/#account', beforeParse(w) {
  w.ResizeObserver = class { observe() {} disconnect() {} }; w.fetch = async () => ({ ok: true, json: async () => JSON.parse(courses) }); w.matchMedia = () => ({ matches: false }); w.scrollTo = () => {}; w.CSS = { escape: s => s };
  w.STROKES_CONFIG = { supabaseUrl: 'x', supabaseAnonKey: 'y' }; w.supabase = { createClient: () => srv.client() };
  w.addEventListener('error', e => errs.push(e.message)); w.console.error = (...a) => errs.push(a.map(x => x?.message || String(x)).join(' ')); } });
const w = dom.window, d = w.document, T = s => [...d.querySelectorAll(s)].map(e => e.textContent.replace(/\s+/g, ' ').trim());
const dump = n => fs.writeFileSync(SHOTS + '_shot_' + n + '.html', '<!doctype html>' + d.documentElement.outerHTML.replace(/<script[\s\S]*?<\/script>/g, ''));
const find = async q => { d.querySelector('#frQ').value = q; d.querySelector('#findForm').dispatchEvent(new w.Event('submit', { bubbles: true, cancelable: true })); await wait(200); };
await wait(150); d.querySelector('#acEmail').value = 'alex@example.com'; d.querySelector('#acPass').value = 'golf123';
d.querySelector('#authForm').dispatchEvent(new w.Event('submit', { bubbles: true, cancelable: true })); await wait(700);
w.location.hash = '#social'; await wait(400);
console.log('search box:', d.querySelector('#frQ').placeholder);
console.log('suggestions:', T('#suggest li .fname').join(' | '));
dump('suggest');
await find('no'); console.log('2 letters:', T('#friends-card .warn, #friends-card .hint').find(t => /3 letters/.test(t)));
await find('nick nor'); console.log('"nick nor":', T('#results li .fname').join(' | '));
await find('nol'); console.log('"nol":', T('#results li .fname').join(' | '), '|', T('#results li .fidx button, #results li .fidx .chip').join(','));
await find('ola'); console.log('"ola" (middle of a word):', T('#results li .fname').length, '|', T('#friends-card p').find(t => /No one found/.test(t)));
// Sam turns off "find me by name": only his exact username still finds him
srv.db.profiles.find(p => p.id === 'u-sam').findable = false;
await find('sam lee'); console.log('hidden by name:', T('#results li .fname').length);
await find('samg'); console.log('hidden by username:', T('#results li .fname').join(' | '));
// add Jo from suggestions; hide Eve... (Eve isn't suggested); hide the next one
srv.db.profiles.find(p => p.id === 'u-sam').findable = true; await find('xx-reset'); w.location.hash = '#home'; await wait(50); w.location.hash = '#social'; await wait(100);
d.querySelector('#suggest [data-act=frRequest]').click(); await wait(500);
console.log('after adding Jo:', srv.db.friendships.some(f => f.requester === 'u-alex' && f.addressee === 'u-jo' && f.status === 'pending'), '| suggestions now:', T('#suggest li .fname').join(' | '), '| waiting:', T('#friends-card .fsec h3').includes('Waiting to Accept'));
d.querySelector('#suggest [data-act=hideSuggest]').click(); await wait(100);
console.log('after hiding:', T('#suggest li .fname').length);
// the profile setting
w.location.hash = '#account'; await wait(200);
const fc = d.querySelector('#findChk'); console.log('setting:', fc.closest('label').textContent.trim(), '| on:', fc.checked);
fc.checked = false; fc.dispatchEvent(new w.Event('change', { bubbles: true })); await wait(200);
console.log('turned off:', srv.db.profiles.find(p => p.id === 'u-alex').findable, '|', T('#profile .hint').find(t => /exact username/.test(t)));
console.log('ERRORS:', errs); process.exit(0);
