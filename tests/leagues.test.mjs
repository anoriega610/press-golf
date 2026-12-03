import { appHtml } from './app.mjs';
import { walkTo, stepOf } from './walk.mjs';
// Leagues: create one with a scoring choice, invite a friend, join by link, standings for each format,
// a league round from the Event step posts scores when it finishes, the commissioner's tools, the Game
// Guide, and player profile pages.
import { JSDOM } from 'jsdom'; import fs from 'fs'; import { fileURLToPath } from 'url'; import { makeServer } from './fake.mjs';
const ROOT = fileURLToPath(new URL('..', import.meta.url)), SHOTS = (process.env.SHOT_DIR || (await import('os')).tmpdir()) + '/';
const html = appHtml(), courses = fs.readFileSync(ROOT + 'courses.json', 'utf8');
const errs = [], wait = ms => new Promise(r => setTimeout(r, ms));
const srv = makeServer(); srv.db.autoConfirm = true; const db = srv.db;
for (const [k, f, l, ix] of [['alex', 'Alex', 'Noriega', 11.7], ['nick', 'Nick', 'Noriega', 8.4], ['sam', 'Sam', 'Lee', 3.2], ['jo', 'Jo', 'Park', 20]]) {
  srv.addUser(k + '@example.com', f); Object.assign(db.profiles.find(p => p.id === 'u-' + k), { first_name: f, last_name: l, display_name: f + ' ' + l, username: k + 'g', handicap_index: ix }); }
db.friendships.push({ id: 'f1', requester: 'u-alex', addressee: 'u-nick', status: 'accepted' }, { id: 'f2', requester: 'u-alex', addressee: 'u-sam', status: 'accepted' });
// Nick shared two rounds (for his profile page)
db.posts.push({ id: 'p1', user_id: 'u-nick', played_on: '2026-11-20', course: 'Torrey Pines South', score: 82, summary: { holes: 18, games: ['Skins', 'Nassau'], players: [{ name: 'Nick Noriega', gross: 82, money: 15, me: true }] }, created_at: '2026-11-20T20:00:00Z' },
  { id: 'p2', user_id: 'u-nick', played_on: '2026-11-27', course: 'Torrey Pines South', score: 78, summary: { holes: 18, games: ['Skins'], players: [{ name: 'Nick Noriega', gross: 78, money: -5, me: true }] }, created_at: '2026-11-27T20:00:00Z' });
const dom = new JSDOM(html, { runScripts: 'dangerously', pretendToBeVisual: true, url: 'https://s.test/#account', beforeParse(w) {
  w.ResizeObserver = class { observe() {} disconnect() {} }; w.fetch = async () => ({ ok: true, json: async () => JSON.parse(courses) }); w.matchMedia = () => ({ matches: false }); w.scrollTo = () => {}; w.CSS = { escape: s => s };
  w.STROKES_CONFIG = { supabaseUrl: 'x', supabaseAnonKey: 'y' }; w.supabase = { createClient: () => srv.client() }; w.HTMLElement.prototype.scrollIntoView = () => {};
  w.addEventListener('error', e => errs.push(e.message)); w.console.error = (...a) => errs.push(a.map(x => x?.message || String(x)).join(' ')); } });
const w = dom.window, d = w.document, T = s => [...d.querySelectorAll(s)].map(e => e.textContent.replace(/\s+/g, ' ').trim());
const dump = n => fs.writeFileSync(SHOTS + '_shot_' + n + '.html', '<!doctype html>' + d.documentElement.outerHTML.replace(/<script[\s\S]*?<\/script>/g, ''));
const click = async (sel, ms = 60) => { const el = d.querySelector(sel); if (!el) throw new Error('missing ' + sel); el.click(); await wait(ms); };
const confirmYes = async () => { await wait(30); d.querySelector('.modal [data-m="1"]').click(); await wait(400); };
const go = async h => { w.location.hash = h; await wait(250); };
await wait(150); d.querySelector('#acEmail').value = 'alex@example.com'; d.querySelector('#acPass').value = 'golf123';
d.querySelector('#authForm').dispatchEvent(new w.Event('submit', { bubbles: true, cancelable: true })); await wait(700);

// bottom bar and the Game Guide
console.log('tabs:', T('#tabs a span').join(', '));
await go('#round'); console.log('guide button on Play:', !!d.querySelector('main a[href="#discover"]'), '| play home:', T('.wizhead h1')[0]);
await go('#games'); console.log('guide sections:', T('main h2').join(', '), '| games listed:', d.querySelectorAll('.gcard').length, '| tab lit:', d.querySelector('#tabs a.on')?.getAttribute('href'));
console.log('hi-lo card:', T('#game-hilo .ghead').join(''), '|', T('#game-hilo dd')[0]);
dump('guide');
await go('#home'); console.log('handicap from home:', !!d.querySelector('a[href="#handicap"]'));

// start a league: points per day, net
await go('#leagues'); await click('[data-act=lgCreate]');
d.querySelector('#lgName').value = 'Sunday League';
const avg = d.querySelector('input[name=lgFormat][value=average]'); avg.checked = true; avg.dispatchEvent(new w.Event('change', { bubbles: true })); await wait(60);
console.log('average shows qualify box:', !!d.querySelector('#lgMin'), '| name kept:', d.querySelector('#lgName').value);
const pts = d.querySelector('input[name=lgFormat][value=points]'); pts.checked = true; pts.dispatchEvent(new w.Event('change', { bubbles: true })); await wait(60);
d.querySelector('#lgPoints').value = '10, 8, 6';
d.querySelector('#leagueForm').dispatchEvent(new w.Event('submit', { bubbles: true, cancelable: true })); await wait(500);
const L = db.leagues[0];
console.log('created:', L?.name, '|', JSON.stringify(L?.settings.points), L?.settings.format, '| page:', w.location.hash === '#leagues/' + L?.id, '|', T('main .wizhead p')[0]);
// invite Nick (friend) from the members card; Sam joins with the link; Jo isn't a friend so can't be invited
d.querySelector('#lgAddPick').value = 'u-nick'; await click('[data-act=lgInvite]', 300);
console.log('invited:', db.league_members.find(m => m.user_id === 'u-nick')?.status, '| note to Nick:', db.notifications.some(n => n.user_id === 'u-nick' && n.kind === 'league_invite'));
db.league_members.find(m => m.user_id === 'u-nick').status = 'joined';
db.league_members.push({ league_id: L.id, user_id: 'u-sam', status: 'joined' }, { league_id: L.id, user_id: 'u-jo', status: 'joined' });
// two league days of scores (net): day 1 Nick 70, Alex 72, Sam 75; day 2 Alex 68, Jo 68 (tie)
const sc = (u, day, gross, net, points) => db.league_scores.push({ id: 's' + db.league_scores.length, league_id: L.id, user_id: u, round_ref: 'r-' + day + u, played_on: day, course: 'Torrey Pines', holes: 18, gross, net, points, gross_points: 30, course_hcp: gross - net, posted_by: 'u-alex' });
sc('u-nick', '2026-11-22', 79, 70, 38); sc('u-alex', '2026-11-22', 84, 72, 36); sc('u-sam', '2026-11-22', 78, 75, 33);
sc('u-alex', '2026-11-29', 80, 68, 40); sc('u-jo', '2026-11-29', 92, 68, 40);
await go('#leagues'); await go('#leagues/' + L.id);
const board = () => T('.lgboard li:not(.lghead)').map(t => t.replace(/ You/, '')).join(' | ');
console.log('points board:', board());
dump('league');
// change scoring → average, 2 rounds to qualify
await click('[data-act=lgEdit]');
const a2 = d.querySelector('input[name=lgFormat][value=average]'); a2.checked = true; a2.dispatchEvent(new w.Event('change', { bubbles: true })); await wait(60);
d.querySelector('#lgMin').value = '2'; d.querySelector('#leagueForm').dispatchEvent(new w.Event('submit', { bubbles: true, cancelable: true })); await wait(500);
console.log('average board:', board());
await click('[data-act=lgEdit]');
const s2 = d.querySelector('input[name=lgFormat][value=stableford]'); s2.checked = true; s2.dispatchEvent(new w.Event('change', { bubbles: true })); await wait(60);
d.querySelector('#lgBest').value = '1'; d.querySelector('#leagueForm').dispatchEvent(new w.Event('submit', { bubbles: true, cancelable: true })); await wait(500);
console.log('stableford best-1 board:', board(), '|', T('main .wizhead p')[0]);
// the commissioner fixes a score
await click('[data-act=lgFix]'); const fx = d.querySelector('#lgFixForm'); const sid = fx.dataset.s;
d.querySelector('#fxGross').value = '77'; d.querySelector('#fxNet').value = '69'; if (d.querySelector('#fxPts')) d.querySelector('#fxPts').value = '41';
fx.dispatchEvent(new w.Event('submit', { bubbles: true, cancelable: true })); await wait(500);
const fixed = db.league_scores.find(x => x.id === sid); console.log('fixed:', fixed.gross, fixed.net, fixed.points, '|', T('main .hint').find(t => /Score fixed/.test(t)));
// a 9-hole league counts only 9-hole rounds
db.league_scores.push({ id: 's9', league_id: L.id, user_id: 'u-sam', round_ref: 'r9', played_on: '2026-11-30', course: 'Torrey Pines', holes: 9, gross: 40, net: 38, points: 19, gross_points: 15, course_hcp: 2, posted_by: 'u-alex' });
await click('[data-act=lgEdit]'); d.querySelector('#lgHoles').value = '9'; d.querySelector('#lgBest').value = '0';
d.querySelector('#leagueForm').dispatchEvent(new w.Event('submit', { bubbles: true, cancelable: true })); await wait(500);
console.log('9-hole board:', board(), '|', T('main .wizhead p')[0]);
await click('[data-act=lgEdit]'); d.querySelector('#lgHoles').value = '18'; d.querySelector('#leagueForm').dispatchEvent(new w.Event('submit', { bubbles: true, cancelable: true })); await wait(500);
// leagues list shows my place
await go('#leagues'); console.log('list:', T('.lglist li').join(' | '));

// a league round: pick it on the Event step, play 18 with Nick, finish → scores post
await go('#round'); await walkTo(d, w, 'players');
{ const fb = d.querySelector('[data-friendplay="u-nick"]'); fb.checked = true; fb.dispatchEvent(new w.Event('change', { bubbles: true })); await wait(150); }
await walkTo(d, w, 'how');
console.log('event options:', T('[data-act=pickHow] b').join(' | '));
await walkTo(d, w, 'start', { league: L.id });
await click('[data-act=startRound]', 100);
console.log('round header:', T('.rhead .chip')[0]);
for (let h = 0; h < 18; h++) { await click(`.dots [data-h="${h}"]`, 5); const n = d.querySelectorAll('[data-act=sc][data-d="1"]').length; for (let i = 0; i < n; i++) { d.querySelectorAll('[data-act=sc][data-d="1"]')[i].click(); await wait(2); } }
const before = db.league_scores.length;
await go('#round'); await click('[data-act=finishRound]', 900);
const posted = db.league_scores.slice(before);
console.log('posted:', posted.length, '|', posted.map(x => `${x.user_id} ${x.holes}h gross ${x.gross} net ${x.net} hcp ${x.course_hcp} pts ${x.points}`).join(' ; '));
console.log('net = gross - hcp:', posted.every(x => x.net === x.gross - x.course_hcp), '| same day:', posted.every(x => x.played_on === posted[0].played_on));
await go('#leagues/' + L.id); console.log('new round listed:', T('.lgday h3')[0]);
// commissioner removes a score (with the confirm pop-up)
const n0 = db.league_scores.length; await click('[data-act=lgUnscore]'); console.log('confirm:', T('.modal')[0]?.slice(0, 60)); await confirmYes();
console.log('score removed:', db.league_scores.length === n0 - 1);

// profiles
await go('#player/u-nick'); await wait(200);
console.log('nick profile:', T('.phead h1')[0], '|', T('.pidx')[0], '| stats:', T('.pstat').join(' / '));
console.log('nick games:', T('.pbars li').slice(0, 2).join(' / '), '| recent:', T('main .list li').length);
dump('profile');
await go('#player/me'); console.log('my profile:', T('.phead h1')[0], '| rounds:', T('.pstat')[0]);
await go('#player/u-jo'); console.log('non-friend:', T('main h2')[0]);
await go('#home'); console.log('leaderboard links:', [...d.querySelectorAll('.lboard a.plink')].map(a => a.getAttribute('href')).join(' '));
await go('#social'); console.log('friend link:', !!d.querySelector('#friends-card a.plink[href="#player/u-nick"]'), '| view profile:', !!d.querySelector('a[href="#player/me"]'));

// leave / delete
await go('#leagues/' + L.id); await click('[data-act=lgDelete]'); console.log('delete confirm:', T('.modal')[0]?.slice(0, 60)); await confirmYes();
console.log('deleted:', !db.leagues.length, '| back to list:', w.location.hash);
console.log('ERRORS:', errs); process.exit(0);
