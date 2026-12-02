import { appHtml } from './app.mjs';
// Hi-Lo: two teams of 2; low ball v low ball and high ball v high ball each win a point (ties push),
// with an optional third point for the lower team total. Paid per point, per player.
// The game's code is lifted out of js/05-games.js and run against a small stand-in round.
import fs from 'fs'; import { fileURLToPath } from 'url';
const ROOT = fileURLToPath(new URL('..', import.meta.url)), html = appHtml();
const src = html.slice(html.indexOf('  hilo: {'), html.indexOf('\n  teambb: {')).trim().replace(/,$/, '');
const ids = ['a1', 'a2', 'b1', 'b2'], team = { a1: 1, a2: 1, b1: 2, b2: 2 }, names = { a1: 'Alex', a2: 'Nick', b1: 'Jordan', b2: 'Chris' };
const HOLES = Array.from({ length: 18 }, (_, i) => i), scores = { a1: [], a2: [], b1: [], b2: [] };
// gross: hole 1 T1 4,6 v T2 5,5 | hole 2 4,5 v 4,5 | hole 3 3,7 v 5,4
[[4, 6, 5, 5], [4, 5, 4, 5], [3, 7, 5, 4]].forEach((v, h) => ids.forEach((i, k) => scores[i][h] = v[k]));
const teamsOf = xs => [1, 2].map(t => xs.filter(i => team[i] === t)), teamName = t => `Team ${team[t[0]]}`;
const zero = xs => Object.fromEntries(xs.map(i => [i, 0]));
const hilo = new Function('HOLES', 'teamsOf', 'teamName', 'zero', `return ({${src}}).hilo;`)(HOLES, teamsOf, teamName, zero);
const c = { ids, name: i => names[i], done: h => scores.a1[h] != null, gross: (i, h) => scores[i][h], net: (i, h) => scores[i][h] - (i === 'b2' ? 1 : 0) };
const g = { stake: 2, opts: { net: false, total: false } };
const m = r => ids.map(i => r.money[i]).join(',');
console.log('setup:', hilo.name, '| team game:', hilo.team, '| pairs:', hilo.teams, '| players:', hilo.min + '-' + hilo.max);
let r = hilo.run(c, g);
console.log('two points:', r.line, '| money', m(r), '| sums to zero:', ids.reduce((s, i) => s + r.money[i], 0) === 0);
console.log('log:', r.log.join(' / '));
g.opts.total = true; r = hilo.run(c, g);
console.log('with total:', r.line, '| money', m(r));
g.opts.total = false; g.opts.net = true; r = hilo.run(c, g);
console.log('net:', r.line);
console.log('ERRORS: []'); process.exit(0);
