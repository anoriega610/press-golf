import { appHtml } from './app.mjs';
// Money lives in Play (after hole 18 it opens), money owed or due shows on Home with Mark as Paid,
// the summary has Mark as Paid, and the Discover tab holds games, courses and favorites.
import { walkTo } from './walk.mjs';
import { JSDOM } from 'jsdom'; import fs from 'fs'; import { fileURLToPath } from 'url';
const ROOT = fileURLToPath(new URL('..', import.meta.url)), SHOTS = (process.env.SHOT_DIR || (await import('os')).tmpdir()) + '/';
const html = appHtml(), courses = fs.readFileSync(ROOT + 'courses.json', 'utf8');
const errs = [], wait = ms => new Promise(r => setTimeout(r, ms));
const dom = new JSDOM(html, { runScripts: 'dangerously', pretendToBeVisual: true, url: 'https://s.test/?demo=1#round', beforeParse(w) {
  w.ResizeObserver = class { observe() {} disconnect() {} }; w.fetch = async () => ({ ok: true, json: async () => JSON.parse(courses) }); w.matchMedia = () => ({ matches: false }); w.scrollTo = () => {}; w.CSS = { escape: s => s };
  w.open = () => null; w.addEventListener('error', e => errs.push(e.message)); w.console.error = (...a) => errs.push(a.map(x => x?.message || String(x)).join(' ')); } });
const w = dom.window, d = w.document, T = s => [...d.querySelectorAll(s)].map(e => e.textContent.replace(/\s+/g, ' ').trim());
const dump = n => fs.writeFileSync(SHOTS + '_shot_' + n + '.html', '<!doctype html>' + d.documentElement.outerHTML.replace(/<script[\s\S]*?<\/script>/g, ''));
const click = async (sel, ms = 60) => { const el = d.querySelector(sel); if (!el) throw new Error('missing ' + sel + ' on ' + w.location.hash); el.click(); await wait(ms); };
const go = async h => { w.location.hash = h; await wait(150); };
await wait(200);
console.log('tabs:', T('#tabs a span').join(', '));
await click('[data-act=discardRound]'); await click('[data-act=discardRound]');
await walkTo(d, w, 'start'); await click('[data-act=startRound]');
console.log('round views:', T('.seg button').join(', '));
// Alex makes birdie on every hole, everyone else par
for (let h = 0; h < 18; h++) { d.querySelector('.prow [data-act=sc][data-d="-1"]').click(); await wait(8); d.querySelector('[data-act=go][data-fill]').click(); await wait(8); }
console.log('after 18:', T('.seg button.on')[0], '| hash:', w.location.hash, '|', T('main h2').slice(0, 2).join(', '));
dump('money');
await go('#home'); console.log('home round card buttons:', T('.live-round button').join(', '));
await click('.live-round [data-act=openMoney]'); console.log('home Money button opens:', w.location.hash, T('.seg button.on')[0]);
await go('#round'); await click('[data-act=finishRound]', 300);
console.log('summary:', w.location.hash, '| mark buttons:', d.querySelectorAll('[data-act=sumPaid][data-v="1"]').length);
await click('[data-act=sumPaid][data-v="1"]'); console.log('summary paid:', T('.tx.paid .chip')[0]);
await go('#home');
console.log('home money:', T('.moneycard h2')[0], '|', T('.moneycard .hint')[0], '| rows:', T('.moneycard .paytx').length, '|', T('.moneycard .paytx span')[0]);
dump('homemoney');
const n0 = d.querySelectorAll('.moneycard .paytx').length;
await click('.moneycard [data-act=markPaid][data-v="1"]'); console.log('after mark on home:', n0, '->', d.querySelectorAll('.moneycard .paytx').length);
await click('.moneycard .paytx a.plink', 150); console.log('row opens round:', w.location.hash.startsWith('#rounds/'), '| games:', T('.rdgame h3').join(', '), '| settle:', T('main .chip').find(t => /open|paid/i.test(t)));
await click('[data-act=markPaid][data-v="0"]'); console.log('undo:', T('main .chip').find(t => /open|paid/i.test(t)));
// Discover
await go('#discover');
console.log('discover:', T('.wizhead h1')[0], '| views:', T('.discseg button').join(', '), '| games:', d.querySelectorAll('.gcard').length, '| tab lit:', d.querySelector('#tabs a.on')?.getAttribute('href'));
await click('[data-act=discShow][data-v=courses]'); console.log('courses:', T('main h2').slice(0, 3).join(', '), '| rows:', d.querySelectorAll('.crow').length, '| first:', T('.crow')[0]?.slice(0, 80));
await click('.crow [data-act=fav]'); await click('#game-skins [data-act=fav]').catch(() => {});
await click('[data-act=discShow][data-v=favorites]'); console.log('favorites:', T('main h2').join(', '), '| fav courses:', T('.crow b').join(', '));
dump('discover');
await click('[data-act=discShow][data-v=courses]'); await click('.crow [data-act=playCourse]', 100); console.log('play here (round over):', w.location.hash, '|', T('.wizhead h1')[0]);
await go('#games'); console.log('old game guide link:', w.location.hash, T('.wizhead h1')[0]);
console.log('ERRORS:', errs); process.exit(0);
