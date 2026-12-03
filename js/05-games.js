// Strokes · Every game (Skins, Nassau, Wolf, Hi-Lo…) as a plug-in
// Part of the app script, loaded in order by index.html (all files share one scope).
/* =========================================================
   5. GAME ENGINE – every game is a plug-in with the same shape:
      run(ctx, game) → { rows:[{id, disp}], money:{id:$}, log:[text], line:text }
      money always sums to zero (what one player wins, others lose)
   ========================================================= */
/* Round-wide teams (r.teamMode 'teams', r.team = {playerId: 1..4}) and, in a multi-group
   round, tee-time groups (r.group = {playerId: 1..4}). Each game can also be limited to
   some players (g.who), e.g. one foursome's Wolf or a single match. */
const MAX_TEAMS = 4, MAX_TEAM = 4, MAX_GROUPS = 4;
const isMulti = () => R().format === 'multi';
const groupOf = pid => isMulti() ? ((R().group || {})[pid] || 1) : 1;
const teamOf = pid => R().teamMode === 'teams' ? ((R().team || {})[pid] || 0) : 0;
// The teams among some players: [[ids of team 1], [ids of team 2], ...] (empty teams left out)
const teamsOf = ids => R().teamMode === 'teams'
  ? Array.from({ length: MAX_TEAMS }, (_, k) => ids.filter(i => teamOf(i) === k + 1)).filter(t => t.length) : [];
const teamNo = t => teamOf(t[0]);
const teamName = t => `Team ${teamNo(t)}`;
// A game's own view of the round: only its players count, so "hole done" means done for them
function gameCtx(c, g) {
  const who = (g.who || []).filter(i => c.ids.includes(i));
  if (!who.length || who.length === c.ids.length) return c;
  return { ...c, ids: who, done: h => who.every(i => gross(i, h) != null) };
}
// Why a game can't run with its players (or '' when it can)
function gameNeed(g, gc) {
  const G = GAMES[g.type], n = gc.ids.length, T = teamsOf(gc.ids);
  if (g.type === 'bestball' && R().teamMode !== 'teams') return n === 4 ? '' : 'Best ball needs 4 players.';
  if (n < G.min || n > G.max) return `${G.name} needs ${G.min === G.max ? G.min : G.min + ' to ' + G.max} players. ${n} ${n === 1 ? 'is' : 'are'} in it.`;
  if (G.teams && R().teamMode !== 'teams') return `${G.name} is a team game. Turn on teams in the Teams step.`;
  if (G.teams === 'pairs' && !(T.length === 2 && T.every(t => t.length === 2))) return `${G.name} needs two teams of 2 among its players.`;
  if (G.teams === 'two' && !(T.length === 2 && T[0].length === T[1].length)) return `${G.name} needs two teams with the same number of players.`;
  if (G.teams === 'any' && (T.length < 2 || gc.ids.some(i => !teamOf(i)))) return `${G.name} needs every player on a team, with at least 2 teams.`;
  if (g.type === 'match' && T.length === 1) return 'Match play: pick two players from different teams (or play singles).';
  return '';
}
// Two-person teams: Team 1 and Team 2, two players each
function teamsFor(c, g) {
  const RT = teamsOf(c.ids); if (RT.length === 2 && RT.every(t => t.length === 2)) return RT;
  const t = g.opts.teams || {};
  const A = c.ids.filter(i => t[i] === 1), B = c.ids.filter(i => t[i] === 2);
  if (A.length === 2 && B.length === 2) return [A, B];
  // not picked yet (or an older save that chose a partner): first two vs last two
  const [p0, ...rest] = c.ids, mate = rest.includes(g.opts.partner) ? g.opts.partner : rest[0];
  return [[p0, mate], c.ids.filter(i => i !== p0 && i !== mate)];
}
// Stableford points: classic (bogey 1, par 2, birdie 3, eagle 4) or Modified (PGA Tour scale)
const stbPts = (s, par, mod) => { const d = s - par;
  return mod ? (d <= -3 ? 8 : d === -2 ? 5 : d === -1 ? 2 : d === 0 ? 0 : d === 1 ? -1 : -3) : Math.max(0, 2 + par - s); };
// Pairwise "difference in points" money: each pair settles on their gap
const pointMoney = (c, pts, stake) => { const total = sum(Object.values(pts)), N = c.ids.length, m = {}; c.ids.forEach(i => m[i] = stake * (pts[i] * N - total)); return m; };
// One-on-one match play between two players, strokes = handicap difference
function matchPlay(c, A, B, net) {
  const d = net ? c.ph[A] - c.ph[B] : 0, holes = [];
  let up = 0, played = 0, closed = '';
  for (const h of HOLES) {
    if (gross(A, h) == null || gross(B, h) == null) continue;
    let x = c.gross(A, h), y = c.gross(B, h);
    if (d > 0) x -= strokesOn(d, c.r.si[h]); if (d < 0) y -= strokesOn(-d, c.r.si[h]);
    const r = x < y ? 1 : x > y ? -1 : 0;
    if (closed) { holes.push({ h, x, y, r, over: true }); continue; }
    up += r; played++;
    if (Math.abs(up) > 18 - played) closed = `${Math.abs(up)} & ${18 - played}`;
    holes.push({ h, x, y, r, up });
  }
  const over = !!closed || played === 18;
  const winner = over && up ? (up > 0 ? A : B) : null;
  const status = !played ? 'Not started' : !up ? (over ? 'Halved' : `All square thru ${played}`)
    : `${c.name(up > 0 ? A : B)} ${over ? 'wins ' + (closed || Math.abs(up) + ' up') : Math.abs(up) + ' up thru ' + played}${!over && Math.abs(up) === 18 - played ? ' (dormie)' : ''}`;
  return { d, up, played, over, winner, halved: over && !up, status, holes };
}
// Ryder Cup pairings: in each group, Team A's players face Team B's in order
function ryderPairs(gc) {
  const [A, B] = teamsOf(gc.ids), pairs = [];
  const groups = [...new Set(gc.ids.map(groupOf))].sort();
  for (const gr of groups) { const a = A.filter(i => groupOf(i) === gr), b = B.filter(i => groupOf(i) === gr);
    for (let k = 0; k < Math.min(a.length, b.length); k++) pairs.push([a[k], b[k]]); }
  return pairs;
}
// A team pot: everyone puts in the stake, the winning team splits it
function teamPot(gc, T, best, stake, finished) {
  const money = zero(gc.ids);
  if (!finished) return money;
  const lo = Math.min(...T.map(best)), win = T.filter(t => best(t) === lo).flat(), pot = stake * gc.ids.length;
  gc.ids.forEach(i => money[i] = (win.includes(i) ? pot / win.length : 0) - stake);
  return money;
}
const GAMES = {
  skins: {
    name: 'Skins', stake: 2, unit: '$ per skin, from each player', min: 2, max: 16, col: 'Skins',
    blurb: 'Outright low score on a hole wins a skin from every other player. Ties carry the skin to the next hole.',
    opts: [{ k:'net', label:'Use net scores', def:true }, { k:'carry', label:'Carry over ties', def:true }],
    run(c, g) {
      const won = zero(c.ids), log = []; let carry = 0;
      for (const h of HOLES) {
        if (!c.done(h)) continue;
        const sc = c.ids.map(i => [i, g.opts.net ? c.net(i, h) : c.gross(i, h)]);
        const lo = lowest(sc.map(x => x[1])), w = sc.filter(x => x[1] === lo), val = 1 + carry;
        if (w.length === 1) { won[w[0][0]] += val; carry = 0; log.push(`Hole ${h+1}: ${c.name(w[0][0])} wins ${val} skin${val > 1 ? 's' : ''}`); }
        else if (g.opts.carry) { carry = val; log.push(`Hole ${h+1}: tie, ${val} skin${val > 1 ? 's' : ''} carry over`); }
        else log.push(`Hole ${h+1}: tie, no skin`);
      }
      if (carry) log.push(`${carry} skin${carry > 1 ? 's' : ''} still riding`);
      const total = sum(Object.values(won)), N = c.ids.length, money = {};
      c.ids.forEach(i => money[i] = g.stake * (won[i] * N - total));
      const top = [...c.ids].sort((a, b) => won[b] - won[a]);
      return { money, log, rows: top.map(i => ({ id: i, disp: won[i] })),
        line: total ? `${c.name(top[0])} leads with ${won[top[0]]} skin${won[top[0]] > 1 ? 's' : ''}` : 'No skins won yet' };
    }
  },
  nassau: {
    name: 'Nassau', stake: 5, unit: '$ per bet (front, back, overall)', min: 2, max: 6, col: 'Bets', group: true,
    blurb: 'Match play against every other player, with three bets: front 9, back 9 and the full 18. The higher handicap gets the difference in strokes.',
    opts: [{ k:'net', label:'Use handicap strokes', def:true }],
    run(c, g) {
      const money = zero(c.ids), log = [];
      for (let a = 0; a < c.ids.length; a++) for (let b = a + 1; b < c.ids.length; b++) {
        const A = c.ids[a], B = c.ids[b], d = g.opts.net ? c.ph[A] - c.ph[B] : 0;
        const hole = h => { let x = c.gross(A, h), y = c.gross(B, h);
          if (d > 0) x -= strokesOn(d, c.r.si[h]); if (d < 0) y -= strokesOn(-d, c.r.si[h]);
          return x < y ? 1 : x > y ? -1 : 0; };
        const seg = (from, to, label) => {
          let up = 0, played = 0;
          for (let h = from; h < to; h++) if (c.done(h)) { up += hole(h); played++; }
          if (!played) return `${label}: not started`;
          if (played === to - from && up) { const w = up > 0 ? A : B; money[w] += g.stake; money[w === A ? B : A] -= g.stake; }
          return `${label}: ${up ? c.name(up > 0 ? A : B) + ' ' + Math.abs(up) + ' up' : 'all square'}${played < to - from ? ' thru ' + played : ''}`;
        };
        log.push(`${c.name(A)} v ${c.name(B)}${d ? ` (${c.name(d > 0 ? A : B)} gets ${Math.abs(d)})` : ''}: ${seg(0,9,'Front')} · ${seg(9,18,'Back')} · ${seg(0,18,'Overall')}`);
      }
      const top = [...c.ids].sort((x, y) => money[y] - money[x]);
      return { money, log, rows: top.map(i => ({ id: i, disp: fmt(money[i]) })),
        line: money[top[0]] > 0 ? `${c.name(top[0])} up ${usd(money[top[0]])} in settled bets` : 'No bets settled yet: each settles when its 9 (or 18) is done' };
    }
  },
  stableford: {
    name: 'Stableford', stake: 1, unit: '$ per point difference', min: 2, max: 16, col: 'Points',
    blurb: 'Points instead of strokes: bogey 1, par 2, birdie 3, eagle 4. Each pair settles on the difference in points.',
    opts: [{ k:'net', label:'Use net scores', def:true }],
    run(c, g) {
      const pts = zero(c.ids);
      for (const h of HOLES) if (c.done(h)) c.ids.forEach(i => {
        const s = g.opts.net ? c.net(i, h) : c.gross(i, h);
        pts[i] += Math.max(0, 2 + c.r.pars[h] - s);
      });
      const total = sum(Object.values(pts)), N = c.ids.length, money = {};
      c.ids.forEach(i => money[i] = g.stake * (pts[i] * N - total));
      const top = [...c.ids].sort((a, b) => pts[b] - pts[a]);
      return { money, log: [], rows: top.map(i => ({ id: i, disp: pts[i] })),
        line: total ? `${c.name(top[0])} leads with ${pts[top[0]]} points` : 'No points yet' };
    }
  },
  modstable: {
    name: 'Modified Stableford', stake: 1, unit: '$ per point difference', min: 2, max: 16, col: 'Points',
    blurb: 'The PGA Tour points scale that rewards going for it: albatross 8, eagle 5, birdie 2, par 0, bogey −1, double bogey or worse −3. Most points wins.',
    opts: [{ k:'net', label:'Use net scores', def:true }],
    run(c, g) {
      const pts = zero(c.ids);
      for (const h of HOLES) if (c.done(h)) c.ids.forEach(i => pts[i] += stbPts(g.opts.net ? c.net(i, h) : c.gross(i, h), c.r.pars[h], true));
      const top = [...c.ids].sort((a, b) => pts[b] - pts[a]), any = HOLES.some(c.done);
      return { money: pointMoney(c, pts, g.stake), log: [], rows: top.map(i => ({ id: i, disp: pts[i] })),
        line: any ? `${c.name(top[0])} leads with ${pts[top[0]]} point${Math.abs(pts[top[0]]) === 1 ? '' : 's'}` : 'No points yet' };
    }
  },
  medal: {
    name: 'Stroke Play Pot', stake: 10, unit: '$ buy-in each', min: 2, max: 16, col: 'Score',
    blurb: 'Everyone puts in the buy-in. Lowest 18-hole total takes the pot; ties split it.',
    opts: [{ k:'net', label:'Use net scores', def:true }],
    run(c, g) {
      const tot = zero(c.ids), par = zero(c.ids); let thru = 0;
      for (const h of HOLES) if (c.done(h)) { thru++; c.ids.forEach(i => { tot[i] += g.opts.net ? c.net(i, h) : c.gross(i, h); par[i] += c.r.pars[h]; }); }
      const toPar = i => { const d = tot[i] - par[i]; return d === 0 ? 'E' : d > 0 ? '+' + d : String(d); };
      const top = [...c.ids].sort((a, b) => tot[a] - tot[b]), money = zero(c.ids), N = c.ids.length;
      let line = thru ? `${c.name(top[0])} leads at ${toPar(top[0])} thru ${thru}` : 'Not started';
      if (thru === 18) {
        const lo = tot[top[0]], w = c.ids.filter(i => tot[i] === lo), pot = g.stake * N;
        c.ids.forEach(i => money[i] = w.includes(i) ? pot / w.length - g.stake : -g.stake);
        line = `${w.map(c.name).join(' & ')} take${w.length > 1 ? '' : 's'} the ${usd(pot)} pot`;
      }
      return { money, log: [], line, rows: top.map(i => ({ id: i, disp: thru ? `${tot[i]} (${toPar(i)})` : '–' })) };
    }
  },
  bestball: {
    name: 'Best Ball, 2 v 2', stake: 10, unit: '$ per player', min: 4, max: 4, col: 'Team', teams: 'pairs', group: true, team: true,
    blurb: 'Two-player teams. The better net score on each team counts; win more holes than the other team to win the match.',
    opts: [{ k:'teams', label:'Teams', type:'teams', def:null }],
    run(c, g) {
      const [A, B] = teamsFor(c, g), tn = t => (R().teamMode === 'teams' ? teamName(t) + ': ' : '') + t.map(c.name).join(' & ');
      let up = 0, played = 0, closed = '';
      for (const h of HOLES) {
        if (!c.done(h) || closed) continue;
        const a = lowest(A.map(i => c.net(i, h))), b = lowest(B.map(i => c.net(i, h)));
        up += a < b ? 1 : a > b ? -1 : 0; played++;
        if (Math.abs(up) > 18 - played) closed = `${Math.abs(up)} & ${18 - played}`;
      }
      const money = zero(c.ids), over = closed || played === 18;
      const lead = up > 0 ? A : B;
      if (over && up) c.ids.forEach(i => money[i] = lead.includes(i) ? g.stake : -g.stake);
      const status = !played ? 'Not started' : !up ? `All square${over ? ', match halved' : ' thru ' + played}`
        : `${tn(lead)} ${over ? 'win ' + (closed || Math.abs(up) + ' up') : Math.abs(up) + ' up thru ' + played}`;
      return { money, log: [], line: status,
        rows: [A, B].map(t => ({ id: t[0], label: tn(t), disp: t === lead && up ? Math.abs(up) + ' up' : up ? '' : 'AS' })) };
    }
  },
  wolf: {
    name: 'Wolf', stake: 1, unit: '$ per opponent, doubled for a lone wolf', min: 4, max: 4, col: 'Net $', group: true,
    blurb: 'The Wolf rotates every hole and picks a partner after seeing tee shots, or goes alone for double. Best net ball on each side wins the hole.',
    opts: [],
    run(c, g) {
      const money = zero(c.ids), log = [];
      for (const h of HOLES) {
        if (!c.done(h)) continue;
        const wolf = c.ids[h % 4], pick = wolfPick(g, h);
        if (!pick) { log.push(`Hole ${h+1}: ${c.name(wolf)} hasn't picked, so the hole isn't scored`); continue; }
        const lone = pick === 'lone', W = lone ? [wolf] : [wolf, pick], O = c.ids.filter(i => !W.includes(i));
        const bw = lowest(W.map(i => c.net(i, h))), bo = lowest(O.map(i => c.net(i, h)));
        const who = lone ? `${c.name(wolf)} (lone wolf)` : W.map(c.name).join(' & ');
        if (bw === bo) { log.push(`Hole ${h+1}: ${who} tie, push`); continue; }
        const win = bw < bo ? W : O, lose = bw < bo ? O : W, per = lone ? 2 * g.stake : g.stake;
        win.forEach(i => money[i] += per * lose.length); lose.forEach(i => money[i] -= per * win.length);
        log.push(`Hole ${h+1}: ${win.map(c.name).join(' & ')} win${win.length > 1 ? '' : 's'}${lone ? (win === W ? ', lone wolf pays off' : ', lone wolf goes down') : ''}`);
      }
      const top = [...c.ids].sort((a, b) => money[b] - money[a]);
      return { money, log, rows: top.map(i => ({ id: i, disp: fmt(money[i]) })),
        line: money[top[0]] > 0 ? `${c.name(top[0])} up ${usd(money[top[0]])}` : 'Even so far' };
    }
  },
  match: {
    name: 'Match Play (Singles)', stake: 10, unit: '$ for the match', min: 2, max: 2, col: 'Match', group: true,
    blurb: 'One on one, hole by hole. Lower score wins the hole; most holes won takes the match. The higher handicap gets the difference in strokes. Ends early once someone is up more holes than are left (e.g. 3 & 2).',
    opts: [{ k:'net', label:'Use handicap strokes', def:true }],
    run(c, g) {
      const [A, B] = c.ids, m = matchPlay(c, A, B, g.opts.net), money = zero(c.ids);
      if (m.winner) { money[m.winner] = g.stake; money[m.winner === A ? B : A] = -g.stake; }
      return { money, log: [], line: m.status,
        rows: [A, B].sort((x, y) => (y === m.winner) - (x === m.winner)).map(i => ({ id: i, disp: m.up && (m.up > 0 ? A : B) === i ? Math.abs(m.up) + ' up' : m.up ? '' : 'AS' })) };
    }
  },
  nines: {
    name: 'Nines (5-3-1)', stake: 1, unit: '$ per point difference', min: 3, max: 3, col: 'Points', group: true,
    blurb: 'Threesome game: 9 points a hole. Low score 5, middle 3, high 1. Two tie low: 4-4-1. Two tie high: 5-2-2. All tie: 3 each.',
    opts: [{ k:'net', label:'Use net scores', def:true }],
    run(c, g) {
      const pts = zero(c.ids), log = [];
      for (const h of HOLES) {
        if (!c.done(h)) continue;
        const sc = c.ids.map(i => g.opts.net ? c.net(i, h) : c.gross(i, h)), [lo, mid, hi] = [...sc].sort((a, b) => a - b);
        const got = sc.map(v => lo === hi ? 3 : lo === mid ? (v === lo ? 4 : 1) : mid === hi ? (v === lo ? 5 : 2) : v === lo ? 5 : v === mid ? 3 : 1);
        c.ids.forEach((i, k) => pts[i] += got[k]);
        log.push(`Hole ${h + 1}: ${c.ids.map((i, k) => `${c.name(i)} ${got[k]}`).join(', ')}`);
      }
      const top = [...c.ids].sort((a, b) => pts[b] - pts[a]);
      return { money: pointMoney(c, pts, g.stake), log, rows: top.map(i => ({ id: i, disp: pts[i] })),
        line: log.length ? `${c.name(top[0])} leads with ${pts[top[0]]} points` : 'No points yet' };
    }
  },
  rabbit: {
    name: 'Rabbit', stake: 5, unit: '$ per half, from each player', min: 2, max: 8, col: 'Rabbit', group: true,
    blurb: 'Win a hole outright to catch the rabbit. If someone else then wins a hole outright, the rabbit runs free and the next outright winner catches it. Whoever holds it after 9 and after 18 collects from everyone.',
    opts: [{ k:'net', label:'Use net scores', def:true }, { k:'free', label:'Rabbit must run free before it can be caught again', def:true }],
    run(c, g) {
      const money = zero(c.ids), log = [], N = c.ids.length; let holder = null, held = [];
      for (const [from, to, half] of [[0, 9, 'front'], [9, 18, 'back']]) {
        holder = null; let complete = true;
        for (let h = from; h < to; h++) {
          if (!c.done(h)) { complete = false; break; }
          const sc = c.ids.map(i => g.opts.net ? c.net(i, h) : c.gross(i, h)), w = soleBest(c.ids, sc);
          if (!w || w === holder) continue;
          if (!holder) { holder = w; log.push(`Hole ${h + 1}: ${c.name(w)} catches the rabbit`); }
          else if (g.opts.free) { log.push(`Hole ${h + 1}: ${c.name(w)} sets the rabbit free`); holder = null; }
          else { log.push(`Hole ${h + 1}: ${c.name(w)} takes the rabbit from ${c.name(holder)}`); holder = w; }
        }
        if (complete && holder) { money[holder] += g.stake * (N - 1); c.ids.forEach(i => { if (i !== holder) money[i] -= g.stake; }); log.push(`${c.name(holder)} holds the rabbit after the ${half} 9 and collects`); }
        held.push(holder);
      }
      const now = held[1] ?? held[0], top = [...c.ids].sort((a, b) => money[b] - money[a]);
      return { money, log, rows: top.map(i => ({ id: i, disp: i === now ? '🐇 has it' : '' })),
        line: now ? `${c.name(now)} has the rabbit` : log.length ? 'The rabbit is running free' : 'Nobody has the rabbit yet' };
    }
  },
  bbb: {
    name: 'Bingo Bango Bongo', stake: 1, unit: '$ per point difference', min: 2, max: 8, col: 'Points', group: true,
    blurb: 'Three points a hole: Bingo for first on the green, Bango for closest to the pin once everyone is on, Bongo for first in the hole. Tap who won each one as you play. Play in proper order (farthest from the hole first).',
    opts: [],
    run(c, g) {
      const pts = zero(c.ids);
      for (const h of HOLES) for (const k of BBB) { const w = pickOf(`b:${g.id}:${h}:${k}`); if (w && c.ids.includes(w)) pts[w]++; }
      const top = [...c.ids].sort((a, b) => pts[b] - pts[a]), any = sum(Object.values(pts));
      return { money: pointMoney(c, pts, g.stake), log: [], rows: top.map(i => ({ id: i, disp: pts[i] })),
        line: any ? `${c.name(top[0])} leads with ${pts[top[0]]} point${pts[top[0]] === 1 ? '' : 's'}` : 'No points yet: tap the winners on each hole' };
    }
  },
  vegas: {
    name: 'Vegas', stake: 0.25, unit: '$ per point, per player', min: 4, max: 4, col: 'Points', teams: 'pairs', group: true, team: true,
    blurb: 'Two teams of 2. Each team puts its two scores together, low number first (a 4 and a 5 make 45). Lower number wins the difference in points. A 10 or worse goes first (7 and 10 make 107).',
    opts: [{ k:'net', label:'Use net scores', def:true }, { k:'flip', label:'Birdie flips the other team\'s number (high first)', def:true }],
    run(c, g) {
      const [A, B] = teamsOf(c.ids), log = []; let pa = 0;
      const num = (t, h, flip) => { const v = t.map(i => g.opts.net ? c.net(i, h) : c.gross(i, h)).sort((x, y) => x - y), [lo, hi] = v;
        return hi >= 10 || flip ? hi * 10 + lo : lo * 10 + hi; };
      for (const h of HOLES) {
        if (!c.done(h)) continue;
        const bird = t => Math.min(...t.map(i => g.opts.net ? c.net(i, h) : c.gross(i, h))) < c.r.pars[h];
        const ba = g.opts.flip && bird(A) && !bird(B), bb = g.opts.flip && bird(B) && !bird(A);
        const na = num(A, h, bb), nb = num(B, h, ba), d = nb - na; pa += d;
        log.push(`Hole ${h + 1}: ${teamName(A)} ${na} v ${teamName(B)} ${nb}${ba || bb ? ' (birdie flip)' : ''}: ${d ? (d > 0 ? teamName(A) : teamName(B)) + ' +' + Math.abs(d) : 'push'}`);
      }
      const money = zero(c.ids); A.forEach(i => money[i] = pa * g.stake); B.forEach(i => money[i] = -pa * g.stake);
      const tn = t => `${teamName(t)} (${t.map(c.name).join(' & ')})`;
      return { money, log, line: !log.length ? 'Not started' : pa ? `${tn(pa > 0 ? A : B)} up ${Math.abs(pa)} points` : 'All square',
        rows: [[A, pa], [B, -pa]].sort((x, y) => y[1] - x[1]).map(([t, v]) => ({ id: t[0], label: tn(t), disp: v > 0 ? '+' + v : v < 0 ? '−' + -v : '0' })) };
    }
  },
  hilo: {
    name: 'Hi-Lo', stake: 1, unit: '$ per point, per player', min: 4, max: 4, col: 'Points', teams: 'pairs', group: true, team: true,
    blurb: 'Two teams of 2, two points a hole: the low balls play each other and the high balls play each other. Lower score wins each point; ties push. Turn on Total for a third point for the lower team total.',
    opts: [{ k:'net', label:'Use net scores', def:true }, { k:'total', label:'Total: a third point for the lower team total', def:false }],
    run(c, g) {
      const [A, B] = teamsOf(c.ids), log = []; let pa = 0;
      const pt = (x, y) => x < y ? 1 : x > y ? -1 : 0, word = v => v > 0 ? teamName(A) : v < 0 ? teamName(B) : 'push';
      for (const h of HOLES) {
        if (!c.done(h)) continue;
        const sc = t => t.map(i => g.opts.net ? c.net(i, h) : c.gross(i, h)).sort((x, y) => x - y), a = sc(A), b = sc(B);
        const lo = pt(a[0], b[0]), hi = pt(a[1], b[1]), to = g.opts.total ? pt(a[0] + a[1], b[0] + b[1]) : 0, d = lo + hi + to; pa += d;
        log.push(`Hole ${h + 1}: low ${word(lo)}, high ${word(hi)}${g.opts.total ? `, total ${word(to)}` : ''}${d ? ` (${d > 0 ? teamName(A) : teamName(B)} +${Math.abs(d)})` : ''}`);
      }
      const money = zero(c.ids); A.forEach(i => money[i] = pa * g.stake); B.forEach(i => money[i] = -pa * g.stake);
      const tn = t => `${teamName(t)} (${t.map(c.name).join(' & ')})`;
      return { money, log, line: !log.length ? 'Not started' : pa ? `${tn(pa > 0 ? A : B)} up ${Math.abs(pa)} point${Math.abs(pa) === 1 ? '' : 's'}` : 'All square',
        rows: [[A, pa], [B, -pa]].sort((x, y) => y[1] - x[1]).map(([t, v]) => ({ id: t[0], label: tn(t), disp: v > 0 ? '+' + v : v < 0 ? '−' + -v : '0' })) };
    }
  },
  teambb: {
    name: 'Team Best Ball', stake: 10, unit: '$ buy-in each', min: 4, max: 16, col: 'Score', teams: 'any', team: true,
    blurb: 'Every team counts its best net score on each hole (or its 2 best). Lowest team total after 18 takes the pot; ties split it. Works for 2 to 4 teams of any size.',
    opts: [{ k:'two', label:'Count the 2 best balls on each team', def:false }],
    run(c, g) {
      const T = teamsOf(c.ids), tot = new Map(T.map(t => [t, 0])); let thru = 0;
      for (const h of HOLES) { if (!c.done(h)) continue; thru++;
        T.forEach(t => { const v = t.map(i => c.net(i, h)).sort((a, b) => a - b); tot.set(t, tot.get(t) + sum(v.slice(0, g.opts.two ? 2 : 1))); }); }
      const best = t => tot.get(t), order = [...T].sort((a, b) => best(a) - best(b));
      const money = teamPot(c, T, best, g.stake, thru === 18);
      const tn = t => `${teamName(t)} (${t.map(i => short(c.name(i))).join(', ')})`;
      return { money, log: [], line: !thru ? 'Not started' : thru === 18 ? `${order.filter(t => best(t) === best(order[0])).map(teamName).join(' & ')} win${order.filter(t => best(t) === best(order[0])).length > 1 ? '' : 's'} at ${best(order[0])}` : `${teamName(order[0])} leads at ${best(order[0])} thru ${thru}`,
        rows: order.map(t => ({ id: t[0], label: tn(t), disp: thru ? String(best(t)) : '–' })) };
    }
  },
  teamstable: {
    name: 'Team Stableford', stake: 10, unit: '$ buy-in each', min: 4, max: 16, col: 'Points', teams: 'any', team: true,
    blurb: 'Every player scores Stableford points; each team adds its players\' points. Most points after 18 takes the pot. With uneven teams, it uses points per player so it stays fair.',
    opts: [{ k:'net', label:'Use net scores', def:true }, { k:'mod', label:'Modified Stableford points', def:false }],
    run(c, g) {
      const T = teamsOf(c.ids), pts = zero(c.ids); let thru = 0;
      for (const h of HOLES) { if (!c.done(h)) continue; thru++;
        c.ids.forEach(i => pts[i] += stbPts(g.opts.net ? c.net(i, h) : c.gross(i, h), c.r.pars[h], g.opts.mod)); }
      const even = T.every(t => t.length === T[0].length), score = t => { const s = sum(t.map(i => pts[i])); return even ? s : Math.round(s / t.length * 10) / 10; };
      const order = [...T].sort((a, b) => score(b) - score(a)), money = teamPot(c, T, t => -score(t), g.stake, thru === 18);
      const tn = t => `${teamName(t)} (${t.map(i => short(c.name(i))).join(', ')})`;
      return { money, log: [], line: !thru ? 'Not started' : `${teamName(order[0])} ${thru === 18 ? 'wins' : 'leads'} with ${score(order[0])}${even ? '' : ' per player'}${thru < 18 ? ' thru ' + thru : ''}`,
        rows: order.map(t => ({ id: t[0], label: tn(t), disp: thru ? String(score(t)) : '–' })) };
    }
  },
  ryder: {
    name: 'Team Matches (One Round)', hidden: true, stake: 20, unit: '$ per player, winning team vs losing team', min: 2, max: 16, col: 'Points', teams: 'two', team: true,
    blurb: 'Two teams. In each group, players from each team are paired off in singles match play (net). A match win is 1 point, a halve ½. The team with more points wins.',
    opts: [{ k:'net', label:'Use handicap strokes', def:true }],
    run(c, g) {
      const [A, B] = teamsOf(c.ids), pairs = ryderPairs(c), log = []; let pa = 0, pb = 0, open = 0;
      for (const [a, b] of pairs) {
        const m = matchPlay(c, a, b, g.opts.net);
        if (m.over) { if (m.halved) { pa += 0.5; pb += 0.5; } else if (m.winner === a) pa++; else pb++; } else open++;
        log.push(`${c.name(a)} v ${c.name(b)}: ${m.status}`);
      }
      const money = zero(c.ids), done = pairs.length && !open;
      if (done && pa !== pb) { const w = pa > pb ? A : B; c.ids.forEach(i => money[i] = w.includes(i) ? g.stake : -g.stake); }
      const pts = v => v === 0.5 ? '½' : String(v).replace('.5', '½');
      return { money, log, line: !pairs.length ? 'No matches paired yet' : `${teamName(A)} ${pts(pa)} – ${pts(pb)} ${teamName(B)}${open ? ` · ${open} match${open > 1 ? 'es' : ''} still going` : pa === pb ? ' · tied' : ` · ${teamName(pa > pb ? A : B)} win`}`,
        rows: [[A, pa], [B, pb]].sort((x, y) => y[1] - x[1]).map(([t, v]) => ({ id: t[0], label: `${teamName(t)} (${t.map(i => short(c.name(i))).join(', ')})`, disp: pts(v) })) };
    }
  }
};
/* ---------- Ryder Cup: a team event over several rounds ----------
   S.cup = { name, names:[team 1, team 2], side:{playerId: 1|2}, rounds:[{ fmt, size, win, halve, allow, matches:[{a:[ids], b:[ids]}], result }] }
   Each round is played as a normal round with one "cup" game; finishing it records the points. */
const CUP_FORMATS = {
  singles:    { name: 'Singles Match Play', size: 1, allow: 100, how: 'One on one, net match play. The higher handicap gets the difference in strokes.' },
  fourball:   { name: 'Four-Ball (Best Ball)', size: 2, allow: 90, how: '2 v 2. Everyone plays their own ball; the better net score of each pair counts on each hole. Strokes are given off the lowest player in the match.' },
  foursomes:  { name: 'Foursomes (Alternate Shot)', size: 2, allow: 50, one: true, how: '2 v 2 with one ball per pair; partners take turns hitting. The pair\'s handicap is a share of their combined handicaps (50% is standard). One score per pair.' },
  scramble:   { name: 'Scramble', size: 2, allow: null, one: true, how: '2 v 2. Both hit, pick the best shot, both play from there. Pair handicap: 35% of the low player plus 15% of the high (USGA guidance). One score per pair.' },
  stableford: { name: 'Stableford', size: 1, allow: 100, pts: true, how: 'Each side scores net Stableford points (bogey 1, par 2, birdie 3, eagle 4). Most points over 18 wins the match. As pairs, the better score on each hole counts.' },
  modstable:  { name: 'Modified Stableford', size: 1, allow: 100, pts: true, mod: true, how: 'PGA Tour points (eagle 5, birdie 2, par 0, bogey −1, double bogey or worse −3), net. Most points over 18 wins the match. As pairs, the better score on each hole counts.' },
};
const ptsTxt = v => { const w = Math.floor(v), h = v - w; return h ? (w ? w : '') + (Math.abs(h - .5) < 1e-9 ? '½' : '.' + String(h).slice(2, 4)) : String(w); };
// One match: per-hole side scores, then match play (or a points total for Stableford formats)
function cupMatch(c, m, o) {
  const F = CUP_FORMATS[o.fmt], pct = (o.allow ?? F.allow ?? 100) / 100, si = c.r.si, par = c.r.pars;
  const hc = i => playingHcp(i), all = [...m.a, ...m.b], g = (i, h) => gross(i, h);
  let side;
  if (F.one) {
    const sh = s => { const v = s.map(hc).sort((x, y) => x - y); return Math.round(o.fmt === 'scramble' && o.allow == null ? .35 * v[0] + .15 * (v[1] ?? v[0]) : pct * sum(v)); };
    const H = { a: sh(m.a), b: sh(m.b) }, lo = Math.min(H.a, H.b);
    side = (k, h) => { const x = g(m[k][0], h); return x == null ? null : x - strokesOn(H[k] - lo, si[h]); };
  } else {
    const ph = Object.fromEntries(all.map(i => [i, Math.round(pct * hc(i))])), lo = Math.min(...Object.values(ph));
    side = (k, h) => { const v = m[k].map(i => g(i, h)); if (v.some(x => x == null)) return null;
      return F.pts ? Math.max(...m[k].map(i => stbPts(g(i, h) - strokesOn(ph[i], si[h]), par[h], F.mod)))
                   : Math.min(...m[k].map(i => g(i, h) - strokesOn(ph[i] - lo, si[h]))); };
  }
  const nm = k => m[k].map(i => short(P(i)?.name || '?')).join(' & ');
  let up = 0, played = 0, closed = '', ta = 0, tb = 0;
  for (const h of HOLES) {
    const x = side('a', h), y = side('b', h); if (x == null || y == null) continue;
    if (F.pts) { ta += x; tb += y; played++; continue; }
    if (closed) continue;
    up += x < y ? 1 : x > y ? -1 : 0; played++;
    if (Math.abs(up) > 18 - played) closed = `${Math.abs(up)} & ${18 - played}`;
  }
  const over = F.pts ? played === 18 : !!closed || played === 18;
  if (F.pts) { const lead = ta > tb ? 'a' : tb > ta ? 'b' : null;
    return { over, played, winner: over ? lead : null, halved: over && !lead,
      status: !played ? `${nm('a')} v ${nm('b')}: not started` : `${nm('a')} ${ta} – ${tb} ${nm('b')}${over ? (lead ? ` · ${nm(lead)} win` : ' · halved') : ` thru ${played}`}` }; }
  const lead = up > 0 ? 'a' : up < 0 ? 'b' : null;
  return { over, played, winner: over ? lead : null, halved: over && !lead,
    status: !played ? `${nm('a')} v ${nm('b')}: not started` : !up ? `${nm('a')} v ${nm('b')}: ${over ? 'halved' : 'all square thru ' + played}`
      : `${nm(lead)} ${over ? 'win ' + (closed || Math.abs(up) + ' up') : Math.abs(up) + ' up thru ' + played} (v ${nm(lead === 'a' ? 'b' : 'a')})` };
}
GAMES.cup = {
  name: 'Ryder Cup Round', stake: 0, unit: 'points', min: 1, max: 16, col: 'Points', team: true, hidden: true,
  blurb: 'A round of your Ryder Cup. Set it up from Play → Ryder Cup.', opts: [],
  run(c, g) {
    const o = g.opts, log = []; let pa = 0, pb = 0, open = 0;
    for (const m of o.matches || []) { const x = cupMatch(c, m, o); log.push(x.status);
      if (!x.over) { open++; continue; } if (x.halved) { pa += o.halve; pb += o.halve; } else if (x.winner === 'a') pa += o.win; else pb += o.win; }
    const [n1, n2] = o.names || ['Team 1', 'Team 2'], pr = o.prior || { a: 0, b: 0 };
    const cup = `${o.cupName || 'Cup'}: ${n1} ${ptsTxt(pr.a + pa)} – ${ptsTxt(pr.b + pb)} ${n2}`;
    return { money: zero(c.ids), log, cupPts: { a: pa, b: pb, open },
      line: `${CUP_FORMATS[o.fmt].name} · ${n1} ${ptsTxt(pa)} – ${ptsTxt(pb)} ${n2}${open ? ` (${open} match${open > 1 ? 'es' : ''} going)` : ''} · ${cup}`,
      rows: [[n1, pa, 1], [n2, pb, 2]].map(([n, v, t]) => ({ id: c.ids.find(i => teamOf(i) === t) || c.ids[0], label: n, disp: ptsTxt(v) })) };
  }
};
const BBB = ['bingo', 'bango', 'bongo'];
const BBB_LABEL = { bingo: 'Bingo · first on the green', bango: 'Bango · closest once all are on', bongo: 'Bongo · first in the hole' };
// Per-game picks (Wolf partner, Bingo Bango Bongo winners) live in r.picks under a key per game and hole
const pickOf = k => (R().picks || {})[k] ?? null;
const wolfPick = (g, h) => pickOf(`w:${g.id}:${h}`) ?? (R().wolf || {})[h] ?? null;   // older rounds kept one wolf pick per hole
const fits = (g, c) => !!GAMES[g.type] && !gameNeed(g, gameCtx(c, g));
function runAll(c) {
  const totals = zero(c.ids), results = R().games.filter(g => GAMES[g.type]).map(g => {
    const gc = gameCtx(c, g), need = gameNeed(g, gc);
    if (need) return { g, bad: true, need };
    const res = GAMES[g.type].run(gc, g);
    c.ids.forEach(i => totals[i] += res.money[i] || 0);
    return { g, gc, ...res };
  });
  return { results, totals };
}
// Game names were title-cased in Dec 2026; rounds saved before that use the old capitals
const canonGame = n => { const k = Object.keys(GAMES).find(k => GAMES[k].name.toLowerCase() === String(n).toLowerCase()); return k ? GAMES[k].name : n; };
