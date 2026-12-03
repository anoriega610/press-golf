// Strokes · Scoring a round, game sheets, strokes, summary, payments, round history
// Part of the app script, loaded in order by index.html (all files share one scope).
/* ---------- Play tab: set up, then score ---------- */
let roundMode = 'enter', editing = false, viewGroup = null;
// Which group's scores this phone shows: your own group by default
const curGroup = c => { if (!isMulti()) return 'all'; if (viewGroup === 'all' || viewGroup) return viewGroup; return c.ids.includes(S.meId) ? groupOf(S.meId) : 1; };
const anyScores = () => Object.values(R().scores || {}).some(a => a && a.some(v => v != null));
const isStarted = () => R().started ?? anyScores();
// A thin strip on other tabs while a round is going: where you are and how you stand
function roundBar() {
  const r = R(), c = makeCtx(); let mine = null;
  try { const { totals } = runAll(c); mine = c.ids.includes(S.meId) ? totals[S.meId] || 0 : null; } catch (_) {}
  return `<a class="roundbar" href="#round"><span class="rbdot" aria-hidden="true"></span><span><b>Hole ${r.hole + 1}</b> · ${esc(r.courseName)}</span>${mine != null ? `<span class="${cls(mine)}">You ${fmt(mine)}</span>` : ''}<span class="rbgo">Back to Scoring →</span></a>`;
}
function playHome() {
  const r = R(), last = S.lastSetup, half = r.playing.length > 1 || !r.noCourse;
  const lastPlayers = last ? last.playing.filter(P).map(i => P(i).name) : [], lastGames = last ? last.games.filter(g => GAMES[g.type]).map(g => GAMES[g.type].name) : [];
  return `<section class="card wizhead"><h1>Play</h1><p class="hint" style="margin:4px 0 0">Set up today's round, run it back with last time's group, or schedule one and send the invite.</p></section>
  <section class="card"><div class="grid2"><button class="pri tall" data-act="newDraft">Start a Round</button><button class="tall" data-act="newPlan">Schedule a Round</button></div>
    ${half ? `<p class="hint" style="margin:12px 0 0">You have a round partly set up (${r.playing.length} player${r.playing.length === 1 ? '' : 's'}${r.noCourse ? '' : ' at ' + esc(r.courseName)}). <button class="linkish" data-act="playContinue">Continue Setup</button></p>` : ''}</section>
  ${last ? `<section class="card playagain"><div class="row"><h2 style="margin:0">Play Again</h2><button class="pri end" data-act="playAgain">Play Again</button></div>
    <p class="hint" style="margin:6px 0 10px">Same group, course and games as last time. You can change anything before you start.</p>
    <dl class="gfacts"><div><dt>Players</dt><dd>${esc(lastPlayers.join(', ') || 'Just you')}</dd></div><div><dt>Course</dt><dd>${esc(last.courseName || 'Pick on the Course step')}</dd></div><div><dt>Games</dt><dd>${esc(lastGames.join(', ') || 'None')}</dd></div></dl></section>` : ''}
  ${upcomingCard()}
  <section class="card"><div class="row"><a class="btn ghost" href="#discover" data-act="discShow" data-v="games">Game Guide</a><a class="btn ghost" href="#discover" data-act="discShow" data-v="courses">Courses</a><a class="btn ghost" href="#rounds">Past Rounds</a></div></section>`;
}
// Someone added mid-round: fill in the holes they missed (others' scores are already in)
let catchUpOpen = null;
function missedHoles(c, i) { const r = R(); return HOLES.filter(h => h < r.hole && gross(i, h) == null && c.ids.some(j => j !== i && gross(j, h) != null)); }
function catchUpCard(c) {
  const vg = curGroup(c), vis = isMulti() && vg !== 'all' ? c.ids.filter(i => groupOf(i) === vg) : c.ids;
  const late = vis.map(i => ({ i, holes: missedHoles(c, i) })).filter(x => x.holes.length); if (!late.length) return '';
  const span = hs => { const out = []; hs.forEach(h => { const l = out[out.length - 1]; if (l && l[1] === h - 1) l[1] = h; else out.push([h, h]); }); return out.map(([a, b]) => a === b ? `${a + 1}` : `${a + 1}–${b + 1}`).join(', '); };
  return `<section class="card catchup">${late.map(({ i, holes }) => catchUpOpen === i ? `<h3 style="margin:0 0 4px">${esc(c.name(i))}: Fill In Missed Holes</h3>
      <p class="hint" style="margin:0 0 8px">Leave a box empty to skip it for now. Games and money update as soon as you save.</p>
      <div class="cugrid">${holes.map(h => `<label><span>Hole ${h + 1}<small>Par ${R().pars[h]}</small></span><input type="number" inputmode="numeric" min="1" max="15" data-cu="${h}" placeholder="${R().pars[h]}" aria-label="Hole ${h + 1} score"></label>`).join('')}</div>
      <div class="row" style="margin-top:10px"><button class="pri" data-act="catchUpSave" data-p="${i}">Save Scores</button><button data-act="catchUpPar" data-p="${i}">Par on Every Hole</button><button class="linkish" data-act="catchUpClose">Later</button></div>`
    : `<div class="row"><span style="flex:1 1 200px"><b>${esc(c.name(i))}</b> joined late: hole${holes.length === 1 ? '' : 's'} ${span(holes)} to fill in.</span><button class="small" data-act="catchUpOpen" data-p="${i}">Fill In</button></div>`).join('')}</section>`;
}
function viewRound() {
  const r = R(), c = makeCtx();
  if (inShared && !isStarted()) return `<section class="card"><h2>${esc(r.courseName)}</h2><p class="hint">The host hasn't started the round yet.</p></section>`;
  if (!isStarted() && !editing && !isDrafting()) return playHome();
  if (!isStarted() || editing) return (editing ? `<section class="card row"><div><h3>Editing the Round in Progress</h3><p class="hint" style="margin:2px 0 0">Changes apply to the live round. Scores are kept.</p></div></section>` : '') + viewSetup();
  if (!c.ids.length) { editing = true; return viewSetup(); }
  const parts = playParts(), done = HOLES.filter(c.done).length, dt = r.tees[r.teeIdx] || r.tees[0];
  const seg = [['enter', 'Scores'], ['card', 'Card'], ['games', 'Games'], ['money', 'Money'], ['strokes', 'Strokes']];
  const body = roundMode === 'card' ? parts.card : roundMode === 'games' ? gameSheets(c) : roundMode === 'money' ? moneyView() : roundMode === 'strokes' ? strokesView(c) : catchUpCard(c) + parts.entry + parts.live;
  return `
  <section class="card">
    <div class="rhead"><div><h2 style="margin:0">${esc(r.courseName)}</h2>
      <p class="hint" style="margin:2px 0 0">${r.leagueId ? `<span class="chip good">League: ${esc((social.leagues || []).find(L => L.id === r.leagueId)?.name || 'league round')}</span> ` : ''}${esc(dt.name)} · ${c.ids.length} players${isMulti() ? ` · ${R().groupN || 2} groups` : ''}${R().teamMode === 'teams' ? ` · ${teamsOf(c.ids).length} teams` : ''} · ${done === 18 ? 'all 18 in' : done ? 'thru ' + done : HOLES.some(h => c.ids.some(i => gross(i, h) != null)) ? 'in progress' : 'not started'}</p></div>
      ${inShared === 'score' ? '' : r.cup ? '<button class="ghost" data-act="editCup">Edit Cup</button>' : '<button class="ghost" data-act="editSetup">Edit Setup</button>'}</div>
    <div class="seg" role="tablist" aria-label="Round view">${seg.map(([k, l]) =>
      `<button role="tab" aria-selected="${roundMode === k}" class="${roundMode === k ? 'on' : ''}" data-act="rmode" data-m="${k}">${l}</button>`).join('')}</div>
  </section>
  ${body}
  ${inShared ? '' : `<section class="card row">
    <div style="flex:1 1 220px"><h3>Share the Scorecard</h3><p class="hint" style="margin:2px 0 0">Anyone with the link can follow along live, no app or account needed. To let someone enter scores, tick <b>Allowed to edit scores</b> for them on the Players step. Only you can change the games and setup.</p>
      ${roundLinkErr ? `<p class="warn" style="margin:6px 0 0">${esc(roundLinkErr)}</p>` : ''}</div>
    <div class="row end">${cloud.user ? '<button class="pri" data-act="shareLink" data-k="view">Share Scorecard</button>' : '<a class="btn pri" href="#account">Sign In to Share</a>'}</div>
  </section>`}
  ${inShared ? '' : `<section class="card row">
    <div style="flex:1 1 220px"><h3>Done Playing?</h3><p class="hint" style="margin:2px 0 0">Finish saves the round to your history and season money. Discard throws the scores away.</p></div>
    <div class="row end">
      <button data-act="discardRound">Discard Round</button>
      ${done ? '<button class="pri" data-act="finishRound">Finish &amp; Save Round</button>' : ''}
    </div>
  </section>`}`;
}

/* ---------- Game sheets: each game's results, hole by hole ---------- */
const short = n => { const s = String(n); return esc(/^Player \d+$/.test(s) ? s : s.split(' ')[0]); };   // first name (default names keep their number)
function sheetTable(cols, rows, foot) {
  return `<div class="scroll"><table class="gtab"><thead><tr>${cols.map(x => `<th>${x}</th>`).join('')}</tr></thead>
    <tbody>${rows.length ? rows.map(r => `<tr>${r.map(x => `<td>${x}</td>`).join('')}</tr>`).join('') : `<tr><td colspan="${cols.length}" class="hint">No holes finished yet.</td></tr>`}</tbody>
    ${foot ? `<tfoot><tr>${foot.map(x => `<td>${x}</td>`).join('')}</tr></tfoot>` : ''}</table></div>`;
}
const toParTxt = d => d === 0 ? 'E' : d > 0 ? '+' + d : String(d);
// Each hole label shows par and SI underneath
const holeCell = (c, h) => `<b>${h + 1}</b><span class="hs">P${c.r.pars[h]} · SI ${c.r.si[h]}</span>`;
// Outright best on a hole, or null for a tie
const soleBest = (ids, vals, high) => { const b = high ? Math.max(...vals) : Math.min(...vals), w = ids.filter((i, k) => vals[k] === b); return w.length === 1 ? w[0] : null; };
// Games without their own sheet show their hole-by-hole log
function genericSheet(c, g, res) {
  return { note: 'What happened on each hole.', html: res.log.length ? `<ul class="live">${res.log.map(l => `<li>${esc(l)}</li>`).join('')}</ul>` : '<p class="hint">Nothing yet.</p>' };
}
const SHEETS = {
  modstable(c, g) { return SHEETS.stableford(c, g, true); },
  match(c, g) {
    const [A, B] = c.ids, m = matchPlay(c, A, B, g.opts.net);
    const rows = m.holes.map(x => [holeCell(c, x.h), `<span class="${x.r > 0 ? 'win' : ''}">${x.x}</span>`, `<span class="${x.r < 0 ? 'win' : ''}">${x.y}</span>`,
      x.over ? '–' : x.r ? `<b class="pos">${short(c.name(x.r > 0 ? A : B))}</b>` : 'Halved', x.over ? '<span class="hint" style="margin:0">Match over</span>' : x.up ? `${short(c.name(x.up > 0 ? A : B))} ${Math.abs(x.up)} up` : 'AS']);
    return { note: `${g.opts.net ? `Net scores${m.d ? `: ${short(c.name(m.d > 0 ? A : B))} gets ${Math.abs(m.d)}` : ''}` : 'Gross scores'}.`, html: sheetTable(['Hole', short(c.name(A)), short(c.name(B)), 'Won by', 'Match'], rows) };
  },
  bbb(c, g) {
    const pts = zero(c.ids), rows = [];
    for (const h of HOLES) { const w = BBB.map(k => pickOf(`b:${g.id}:${h}:${k}`)); if (!w.some(Boolean)) continue;
      w.forEach(x => { if (x && c.ids.includes(x)) pts[x]++; });
      rows.push([holeCell(c, h), ...w.map(x => x && c.ids.includes(x) ? short(c.name(x)) : '–')]); }
    return { note: 'Who won Bingo, Bango and Bongo on each hole.', html: sheetTable(['Hole', 'Bingo', 'Bango', 'Bongo'], rows, null) +
      `<p class="hint">Totals: ${c.ids.map(i => `${esc(short(c.name(i)))} ${pts[i]}`).join(' · ')}</p>` };
  },
  skins(c, g) {
    let carry = 0; const won = zero(c.ids), rows = [];
    for (const h of HOLES) {
      if (!c.done(h)) continue;
      const sc = c.ids.map(i => g.opts.net ? c.net(i, h) : c.gross(i, h)), w = soleBest(c.ids, sc), val = 1 + carry;
      let res;
      if (w) { won[w] += val; carry = 0; res = `<b class="pos">${short(c.name(w))}</b> +${val}`; }
      else if (g.opts.carry) { carry = val; res = `<span class="hint" style="margin:0">Carry ${val}</span>`; } else res = 'Tie';
      rows.push([holeCell(c, h), ...c.ids.map((i, k) => `<span class="${w === i ? 'win' : ''}">${sc[k]}</span>`), res]);
    }
    return { note: `${g.opts.net ? 'Net' : 'Gross'} scores. Lowest score on a hole wins the skin outright; ties ${g.opts.carry ? 'carry to the next hole' : 'win nothing'}.`,
      html: sheetTable(['Hole', ...c.ids.map(i => short(c.name(i))), 'Won by'], rows, ['Skins', ...c.ids.map(i => `<b>${won[i]}</b>`), carry ? `${carry} riding` : '']) };
  },
  stableford(c, g, mod) {
    const pts = zero(c.ids), rows = [];
    for (const h of HOLES) {
      if (!c.done(h)) continue;
      const sc = c.ids.map(i => g.opts.net ? c.net(i, h) : c.gross(i, h)), pp = sc.map(s => stbPts(s, c.r.pars[h], mod)), w = soleBest(c.ids, pp, true);
      c.ids.forEach((i, k) => pts[i] += pp[k]);
      rows.push([holeCell(c, h), ...c.ids.map((i, k) => `<b class="${w === i ? 'win' : ''}">${pp[k]}</b><span class="hint" style="margin:0"> (${sc[k]})</span>`), w ? `<b class="pos">${short(c.name(w))}</b>` : 'Tie']);
    }
    return { note: `Points per hole (${g.opts.net ? 'net' : 'gross'} score in brackets): ${mod ? 'albatross 8, eagle 5, birdie 2, par 0, bogey −1, double or worse −3' : 'bogey 1, par 2, birdie 3, eagle 4'}.`,
      html: sheetTable(['Hole', ...c.ids.map(i => short(c.name(i))), 'Won by'], rows, ['Total', ...c.ids.map(i => `<b>${pts[i]}</b>`), '']) };
  },
  medal(c, g) {
    const tot = zero(c.ids), par = zero(c.ids), rows = [];
    for (const h of HOLES) {
      if (!c.done(h)) continue;
      const sc = c.ids.map(i => g.opts.net ? c.net(i, h) : c.gross(i, h)), w = soleBest(c.ids, sc);
      c.ids.forEach((i, k) => { tot[i] += sc[k]; par[i] += c.r.pars[h]; });
      rows.push([holeCell(c, h), ...c.ids.map((i, k) => `<span class="${w === i ? 'win' : ''}">${sc[k]}</span><span class="hint" style="margin:0"> ${toParTxt(tot[i] - par[i])}</span>`), w ? `<b class="pos">${short(c.name(w))}</b>` : 'Tie']);
    }
    return { note: `${g.opts.net ? 'Net' : 'Gross'} score on each hole with the running total to par. The pot goes to the lowest 18-hole total.`,
      html: sheetTable(['Hole', ...c.ids.map(i => short(c.name(i))), 'Low'], rows, ['Total', ...c.ids.map(i => rows.length ? `<b>${tot[i]}</b> ${toParTxt(tot[i] - par[i])}` : ''), '']) };
  },
  nassau(c, g) {
    const out = [];
    for (let a = 0; a < c.ids.length; a++) for (let b = a + 1; b < c.ids.length; b++) {
      const A = c.ids[a], B = c.ids[b], d = g.opts.net ? c.ph[A] - c.ph[B] : 0, rows = [];
      let seg = 0, all = 0;
      const st = n => n === 0 ? 'AS' : `${short(c.name(n > 0 ? A : B))} ${Math.abs(n)} up`;
      for (const h of HOLES) {
        if (h === 9) seg = 0;
        if (!c.done(h)) continue;
        let x = c.gross(A, h), y = c.gross(B, h);
        if (d > 0) x -= strokesOn(d, c.r.si[h]); if (d < 0) y -= strokesOn(-d, c.r.si[h]);
        const r = x < y ? 1 : x > y ? -1 : 0; seg += r; all += r;
        rows.push([holeCell(c, h), `<span class="${r > 0 ? 'win' : ''}">${x}</span>`, `<span class="${r < 0 ? 'win' : ''}">${y}</span>`, r ? `<b class="pos">${short(c.name(r > 0 ? A : B))}</b>` : 'Halved', st(seg), st(all)]);
      }
      out.push(`<details ${out.length ? '' : 'open'}><summary><b style="color:var(--ink)">${short(c.name(A))} v ${short(c.name(B))}</b>${d ? ` · ${short(c.name(d > 0 ? A : B))} gets ${Math.abs(d)}` : ''}</summary>
        ${sheetTable(['Hole', short(c.name(A)), short(c.name(B)), 'Won by', 'Front / back', 'Overall'], rows)}</details>`);
    }
    return { note: `${g.opts.net ? 'Net' : 'Gross'} scores for each match. The front 9 count resets at hole 10; overall runs all 18.`, html: out.join('') };
  },
  bestball(c, g) {
    const [A, B] = teamsFor(c, g), tn = t => t.map(i => short(c.name(i))).join(' & ');
    let up = 0, played = 0, closed = ''; const rows = [];
    for (const h of HOLES) {
      if (!c.done(h)) continue;
      const a = Math.min(...A.map(i => c.net(i, h))), b = Math.min(...B.map(i => c.net(i, h))), r = a < b ? 1 : a > b ? -1 : 0;
      if (closed) { rows.push([holeCell(c, h), a, b, '–', `<span class="hint" style="margin:0">Match over</span>`]); continue; }
      up += r; played++;
      if (Math.abs(up) > 18 - played) closed = `Team ${up > 0 ? 1 : 2} wins ${Math.abs(up)} & ${18 - played}`;
      rows.push([holeCell(c, h), `<span class="${r > 0 ? 'win' : ''}">${a}</span>`, `<span class="${r < 0 ? 'win' : ''}">${b}</span>`, r ? `<b class="pos">Team ${r > 0 ? 1 : 2}</b>` : 'Halved', closed ? `<b class="pos">${closed}</b>` : up ? `Team ${up > 0 ? 1 : 2} ${Math.abs(up)} up` : 'AS']);
    }
    return { note: `Team 1: ${tn(A)}. Team 2: ${tn(B)}. Better net score on each team counts.`,
      html: sheetTable(['Hole', 'Team 1', 'Team 2', 'Won by', 'Match'], rows) };
  },
  wolf(c, g) {
    const tot = zero(c.ids), rows = [];
    for (const h of HOLES) {
      if (!c.done(h)) continue;
      const wolf = c.ids[h % 4], pick = wolfPick(g, h), each = zero(c.ids);
      let res = '<span class="hint" style="margin:0">Not picked</span>';
      if (pick) {
        const lone = pick === 'lone', W = lone ? [wolf] : [wolf, pick], O = c.ids.filter(i => !W.includes(i));
        const bw = Math.min(...W.map(i => c.net(i, h))), bo = Math.min(...O.map(i => c.net(i, h)));
        if (bw === bo) res = 'Push';
        else { const win = bw < bo ? W : O, lose = bw < bo ? O : W, per = lone ? 2 * g.stake : g.stake;
          win.forEach(i => each[i] += per * lose.length); lose.forEach(i => each[i] -= per * win.length);
          res = `<b class="pos">${win.map(i => short(c.name(i))).join(' & ')}</b>`; }
      }
      c.ids.forEach(i => tot[i] += each[i]);
      rows.push([holeCell(c, h), short(c.name(wolf)), !pick ? '–' : pick === 'lone' ? '<b>Lone</b>' : short(c.name(pick)), res, ...c.ids.map(i => each[i] ? `<span class="${cls(each[i])}">${fmt(each[i])}</span>` : '')]);
    }
    return { note: 'Who was the Wolf, who they picked, who won, and what each hole was worth.',
      html: sheetTable(['Hole', 'Wolf', 'Picked', 'Won by', ...c.ids.map(i => short(c.name(i)))], rows, ['', '', '', 'Total', ...c.ids.map(i => `<b class="${cls(tot[i])}">${fmt(tot[i])}</b>`)]) };
  },
};
function gameSheets(c) {
  const games = R().games;
  if (!games.length) return `<section class="card"><h2>No Games Yet</h2><p class="hint">Tap Edit setup to add Skins, Nassau, Wolf and more.</p></section>`;
  return games.filter(g => GAMES[g.type]).map(g => {
    const G = GAMES[g.type], gc = gameCtx(c, g), need = gameNeed(g, gc);
    if (need) return `<section class="card"><h2>${G.name}</h2><p class="warn">${esc(need)}</p></section>`;
    const res = G.run(gc, g), sh = (SHEETS[g.type] || genericSheet)(gc, g, res), team = !!G.team;
    // 1) the game score first
    const stand = `<table class="stand"><thead><tr><th>${team ? 'Team' : 'Player'}</th><th class="num">${G.col}</th>${team ? '' : '<th class="num">Money</th>'}</tr></thead><tbody>
      ${res.rows.map((rw, k) => `<tr class="${k === 0 && (team ? rw.disp : true) ? 'lead' : ''}"><td>${esc(rw.label || c.name(rw.id))}</td><td class="num">${esc(rw.disp) || '–'}</td>${team ? '' : `<td class="num ${cls(res.money[rw.id])}">${fmt(res.money[rw.id])}</td>`}</tr>`).join('')}
    </tbody></table>`;
    // 2) then hole by hole
    return `<section class="card">
      <div class="row"><h2 style="margin:0">${G.name}</h2><span class="hint end" style="margin:0">${usd(g.stake)} ${G.unit.replace(/^\$ ?/, '')}</span></div>
      ${gc.ids.length < makeCtx().ids.length ? `<p class="hint" style="margin:2px 0 0">${gc.ids.map(i => esc(short(c.name(i)))).join(', ')}</p>` : ''}
      <p style="margin:6px 0 10px"><b>${esc(res.line)}</b></p>
      ${stand}
      <details class="hbh" open><summary><b style="color:var(--ink)">Hole by hole</b></summary>
        <p class="hint" style="margin:4px 0 8px">${sh.note}</p>${sh.html}</details>
    </section>`;
  }).join('');
}

/* ---------- Strokes: who gets strokes on which holes ---------- */
function strokesView(c, setup) {
  const r = R(), low = c.ids.length ? c.ids.reduce((a, b) => c.ph[a] <= c.ph[b] ? a : b) : null;
  const chips = gets => { const hs = HOLES.map(h => ({ h, n: strokesOn(gets, r.si[h]) })).filter(x => x.n !== 0);
    return hs.length ? hs.map(x => `<span class="hchip ${x.n > 1 ? 'two' : ''} ${x.n < 0 ? 'give' : ''}" title="SI ${r.si[x.h]}">${x.h + 1}${x.n > 1 ? '×2' : ''}</span>`).join('') : '<span class="hint" style="margin:0">None</span>'; };
  const nassau = r.games.find(g => g.type === 'nassau' && g.opts.net && fits(g, c));
  const pairs = [];
  if (nassau) for (let a = 0; a < c.ids.length; a++) for (let b = a + 1; b < c.ids.length; b++) {
    const A = c.ids[a], B = c.ids[b], d = c.ph[A] - c.ph[B];
    if (!d) { pairs.push(`<li><div><b>${esc(c.name(A))} v ${esc(c.name(B))}</b><div class="sub">Even, no strokes</div></div></li>`); continue; }
    const hi = d > 0 ? A : B, lo = d > 0 ? B : A;
    pairs.push(`<li><div><b>${esc(c.name(hi))} gets ${Math.abs(d)} from ${esc(c.name(lo))}</b><div style="margin-top:4px">${chips(Math.abs(d))}</div></div></li>`);
  }
  const controls = setup ? `<div class="row" style="margin:0 0 12px">
      <label class="f" style="width:170px">Handicap allowance<select id="f-allow" data-f="allowance">${[100,95,90,85,80,75].map(a => `<option ${a === r.allowance ? 'selected' : ''} value="${a}">${a}%</option>`).join('')}</select></label>
      <label class="chk"><input type="checkbox" id="f-offlow" data-f="offLow" ${r.offLow ? 'checked' : ''}> Play off the low man</label></div>` : '';
  return `<section class="card">
    <h2>${setup ? 'Strokes summary' : 'Strokes'}</h2>${controls}
    <p class="hint" style="margin:0 0 10px">${r.offLow && low ? `Playing off the low man: ${esc(c.name(low))} plays at scratch and everyone else gets the difference.` : 'Everyone plays their full course handicap.'}${r.allowance < 100 ? ` ${r.allowance}% allowance.` : ''} Numbers are hole numbers; ×2 means two strokes on that hole.</p>
    <ul class="list">${c.ids.map(i => `<li>
      <div><b>${esc(c.name(i))}</b> <span class="sub">${esc(teeOf(i).name)} · course hcp ${courseHcp(P(i).index, teeOf(i), r.pars)}</span>
        <div style="margin-top:6px">${chips(c.hcp[i])}</div></div>
      <div style="text-align:right"><div class="val">${c.hcp[i] < 0 ? '+' + Math.abs(c.hcp[i]) : c.hcp[i]}</div><div class="sub">${c.hcp[i] < 0 ? 'gives' : 'strokes'}</div></div></li>`).join('')}</ul>
    <p class="hint">Total strokes given this round: <b style="color:var(--ink)">${sum(c.ids.map(i => Math.max(0, c.hcp[i])))}</b></p>
  </section>
  ${pairs.length ? `<section class="card"><h2>Nassau Matches</h2><p class="hint" style="margin:0 0 6px">Each match uses the difference between the two players' handicaps.</p><ul class="list">${pairs.join('')}</ul></section>` : ''}`;
}

// Money for the round in progress: the Money view on Play (the old Pay tab)
function moneyView() {
  const c = makeCtx(), r = R();
  if (!c.ids.length) return `<section class="card"><h2>No Round Yet</h2><p>Add players on the <a href="#round">Play</a> tab.</p></section>`;
  if (!isStarted() && !anyScores()) return `<section class="card"><h2>Money</h2>
    <p>Nothing to settle yet. Each game's money shows up here as scores go in.</p>
    <div class="row">${S.lastSummary ? '<a class="btn pri" href="#summary">Last Round\'s Summary</a>' : ''}<a class="btn ghost" href="#rounds">Past Rounds</a></div></section>`;
  if (!anyScores() && S.lastSummary) return `<section class="card row"><div><h2 style="margin:0">No Round in Progress</h2><p class="hint" style="margin:4px 0 0">Your last round's totals and Venmo links are in its summary. Every past round is on the <a href="#rounds">Rounds</a> page.</p></div><a class="btn pri end" href="#summary" data-act="showLastSummary">See Last Round</a></section>`;
  const { results, totals } = runAll(c), tx = settle(totals);
  const maxAbs = Math.max(1, ...Object.values(totals).map(Math.abs));
  const holesDone = HOLES.filter(c.done).length, me = P(S.meId);
  const note = `Strokes · ${r.courseName} · ${today()}`;
  const canPost = me && c.ids.includes(me.id) && HOLES.every(h => gross(me.id, h) != null);
  return `${payQueueCard()}
  <section class="card">
    <h2>Settle Up</h2>
    <p class="hint" style="margin:0 0 6px">${holesDone === 18 ? 'Final, all 18 holes in.' : `Through ${holesDone} hole${holesDone === 1 ? '' : 's'}. Amounts are what's settled so far.`}</p>
    ${c.ids.map(i => { const v = totals[i], w = Math.abs(v) / maxAbs * 50; return `<div class="mbar"><b>${esc(c.name(i))}</b>
      <div class="track"><i style="${v >= 0 ? `left:50%;width:${w}%;background:var(--pos)` : `right:50%;width:${w}%;background:var(--red)`}"></i></div>
      <span class="num ${cls(v)}" style="font-weight:700">${fmt(v)}</span></div>`; }).join('')}
    <div style="margin-top:12px">${tx.length ? tx.map(t => { const to = P(t.to), from = P(t.from); return `<div class="tx">
      <span><b>${esc(from.name)}</b> pays <b>${esc(to.name)}</b></span><span class="amt">${usd(t.amt)}</span>
      <span class="row end">
        ${to.venmo ? `<button class="venmo" data-act="venmo" data-u="${esc(to.venmo)}" data-t="pay" data-a="${t.amt}" data-n="${esc(note)}">Pay ${esc(to.name)} in Venmo</button>` : ''}
        ${from.venmo ? `<a class="btn" href="${venmoLink(from.venmo, 'charge', t.amt, note)}" target="_blank" rel="noopener">Request From ${esc(from.name)}</a>` : ''}
        ${!to.venmo && !from.venmo ? '<span class="hint" style="margin:0">Add Venmo usernames on the Players step for one-tap pay</span>' : ''}
      </span></div>`; }).join('') : '<p>Nobody owes anything yet.</p>'}</div>
    <div class="row" style="margin-top:12px">${tx.filter(t => t.from === S.meId && P(t.to).venmo).length > 1 ? '<button class="venmo" data-act="payAll" data-src="results">Pay Everyone I Owe</button>' : ''}<button data-act="copy" id="copyBtn">Copy Summary for the Group Chat</button></div>
  </section>

  ${results.map(x => { const G = GAMES[x.g.type]; return `<section class="card">
    <div class="row"><h2 style="margin:0">${G.name}</h2><span class="hint end" style="margin:0">${usd(x.g.stake)} · ${G.unit}</span></div>
    ${x.bad ? `<p class="warn">Needs ${G.min === G.max ? G.min : G.min + ' to ' + G.max} players. Change who's playing in Setup.</p>` : `
    <p>${esc(x.line)}</p>
    <table><thead><tr><th>${x.g.type === 'bestball' ? 'Team' : 'Player'}</th><th class="num">${G.col}</th>${x.g.type === 'bestball' ? '' : '<th class="num">Money</th>'}</tr></thead><tbody>
      ${x.rows.map(rw => `<tr><td>${esc(rw.label || c.name(rw.id))}</td><td class="num">${esc(rw.disp)}</td>${x.g.type === 'bestball' ? '' : `<td class="num ${cls(x.money[rw.id])}">${fmt(x.money[rw.id])}</td>`}</tr>`).join('')}
    </tbody></table>
    ${x.log.length ? `<details><summary>Hole by hole</summary><ul>${x.log.map(l => `<li>${esc(l)}</li>`).join('')}</ul></details>` : ''}`}
  </section>`; }).join('')}

  ${canPost ? `<section class="card row"><div><h3>Post ${esc(me.name)}'s Round to Your Handicap</h3>
    <p class="hint" style="margin:2px 0 0">Applies net double bogey caps, then adds the score to My handicap.</p></div>
    <button class="pri end" data-act="postRound">Post Round</button></section>` : ''}

  ${holesDone === 18 && !S.sample ? `<section class="card row"><div><h3>Finish Round</h3>
    <p class="hint" style="margin:2px 0 0">Saves the results to your round history and season money, then clears the card for next time.</p></div>
    <button class="end" data-act="finishRound">Finish &amp; Save Round</button></section>` : ''}`;
}

/* ---------- Round summary: who owes whom, with Venmo buttons ---------- */
const summary = { kind: null, id: null, data: null, err: '' };   // kind 'local' = your last round, 'live' = a friend's
function summarize(state) {
  return withRound(state, () => {
    const c = makeCtx(), { results, totals } = runAll(c), tx = settle(totals);
    const players = c.ids.map(i => ({ id: i, name: c.name(i), venmo: P(i)?.venmo || '', friendId: P(i)?.friendId || null,
      gross: sum(HOLES.map(h => gross(i, h))), net: Math.round((totals[i] || 0) * 100) / 100 }));
    const byId = Object.fromEntries(players.map(p => [p.id, p]));
    return { course: R().courseName, games: results.filter(x => !x.bad).map(x => GAMES[x.g.type].name), players,
      tx: tx.map(t => ({ from: byId[t.from], to: byId[t.to], amt: t.amt })), meId: S.meId };
  });
}
async function openSummary(id) {
  summary.kind = 'live'; summary.id = id; summary.data = null; summary.err = ''; location.hash = '#summary';
  const { data, error } = await cloud.sb.from('live_rounds').select('*').eq('id', id).maybeSingle();
  if (error || !data?.state?.round) summary.err = error?.message || 'That round is no longer available.';
  else summary.data = { date: (data.updated_at || '').slice(0, 10), state: data.state };
  render();
}
function summaryText(sm, date) {
  const d = new Date((date || today()) + 'T12:00').toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  const note = `Strokes · ${sm.course} · ${date || today()}`;
  const lines = [`⛳ Strokes · ${sm.course} · ${d}`, '', ...[...sm.players].sort((a, b) => b.net - a.net).map(p => `${p.name}: ${p.net > 0.004 ? 'is owed ' + usd(p.net) : p.net < -0.004 ? 'owes ' + usd(-p.net) : 'even'} (shot ${p.gross})`)];
  if (sm.tx.length) { lines.push('', 'Settle up:'); sm.tx.forEach(t => lines.push(`${t.from.name} pays ${t.to.name} ${usd(t.amt)}${t.to.venmo ? ': ' + venmoLink(t.to.venmo, 'pay', t.amt, note) : ''}`)); }
  return lines.join('\n');
}
// Paid marks on the summary page: your own finished round keeps them on its history entry; a friend's
// round (opened from a notification) uses the shared marks on the server
const sumEntry = () => summary.kind === 'live' ? null : (S.rounds || []).find(e => e.id === S.lastSummary?.entryId);
function sumIsPaid(k) { const e = sumEntry(); return e ? !!(e.paid || {})[k] : !!(summary.marks || {})[k]; }
async function summaryPaid(k, on) {
  const e = sumEntry(); if (e) return markPaid(e, k, on);
  if (summary.kind !== 'live' || !summary.data || !cloud.user) return;
  summary.marks ||= {}; if (on) summary.marks[k] = 1; else delete summary.marks[k]; render();
  const { error } = await cloud.sb.rpc(on ? 'pay_mark' : 'pay_unmark', { ref: summary.data.id, k });
  if (error) { console.error(error); if (on) delete summary.marks[k]; else summary.marks[k] = 1; render(); }
}
async function loadSummaryMarks() {
  if (summary.marksFor === summary.data?.id || !cloud.user) return; summary.marksFor = summary.data.id;
  const { data } = await cloud.sb.rpc('pay_marks_for', { refs: [summary.data.id] });
  summary.marks = Object.fromEntries((data || []).map(m => [m.tx_key, 1])); bgRender();
}
function viewSummary() {
  let sm, date, mine;
  if (summary.kind === 'live') {
    if (summary.err) return `<section class="card"><h2>Round Unavailable</h2><p class="hint">${esc(summary.err)}</p><a class="btn" href="#social">Back</a></section>`;
    if (!summary.data) return `<section class="card"><h2>Loading Summary…</h2></section>`;
    sm = summarize(summary.data.state); date = summary.data.date; mine = sm.players.find(p => p.friendId === cloud.user?.id)?.id; loadSummaryMarks();
  } else {
    if (!S.lastSummary) return `<section class="card"><h2>No Finished Round Yet</h2><p class="hint">Finish a round and its summary shows up here.</p><a class="btn" href="#round">Go to Play</a></section>`;
    sm = summarize(S.lastSummary.state); date = S.lastSummary.date; mine = S.lastSummary.state.round && S.meId;
  }
  const note = `Strokes · ${sm.course} · ${date}`, d = new Date(date + 'T12:00').toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
  const iOwe = sm.tx.filter(t => t.from.id === mine && t.to.venmo);
  const friendsSent = summary.kind !== 'live' && cloud.user && (S.lastSummary?.state.players || []).some(p => p.friendId);
  return `${payQueueCard()}
  <section class="card">
    <h2>Round Summary</h2>
    <p class="hint" style="margin:0 0 10px">${esc(sm.course)} · ${esc(d)}${sm.games.length ? ' · ' + esc(sm.games.join(', ')) : ''}</p>
    <ul class="list">${[...sm.players].sort((a, b) => b.net - a.net).map(p => `<li>
      <div><b>${esc(p.name)}</b>${p.id === mine ? ' <span class="chip good">You</span>' : ''}<div class="sub">Shot ${esc(p.gross)}</div></div>
      <div style="text-align:right"><div class="val ${cls(p.net)}">${fmt(p.net)}</div><div class="sub">${p.net > 0.004 ? 'is owed' : p.net < -0.004 ? 'owes' : 'even'}</div></div></li>`).join('')}</ul>
  </section>
  <section class="card">
    <div class="rhead"><h2 style="margin:0">Settle Up</h2>${iOwe.length > 1 ? `<button class="venmo" data-act="payAll" data-src="summary">Pay Everyone I Owe (${iOwe.length})</button>` : ''}</div>
    ${sm.tx.length ? sm.tx.map(t => { const k = t.from.id + '|' + t.to.id, mineTx = t.from.id === mine || t.to.id === mine, paid = sumIsPaid(k); return `<div class="tx ${mineTx ? 'mine' : ''} ${paid ? 'paid' : ''}">
      <span><b>${esc(t.from.name)}</b> pays <b>${esc(t.to.name)}</b></span><span class="amt">${usd(t.amt)}</span>
      <span class="row end">${paid ? `<span class="chip good">Paid ✓</span>${mineTx ? `<button class="linkish" data-act="sumPaid" data-k="${esc(k)}" data-v="0">Undo</button>` : ''}`
        : `${t.to.venmo ? `<button class="venmo" data-act="venmo" data-u="${esc(t.to.venmo)}" data-t="pay" data-a="${t.amt}" data-n="${esc(note)}">Pay ${esc(t.to.name)} in Venmo</button>` : '<span class="hint" style="margin:0">No Venmo username for ' + esc(t.to.name) + '</span>'}
        ${mineTx ? `<button data-act="sumPaid" data-k="${esc(k)}" data-v="1">Mark as Paid</button>` : ''}`}</span></div>`; }).join('') : '<p>Everyone came out even.</p>'}
  </section>
  <section class="card row">
    <div style="flex:1 1 220px"><h3>Send to the Group</h3><p class="hint" style="margin:2px 0 0">${friendsSent ? 'Friends in this round with Strokes already got this summary. ' : ''}Text everyone the totals and a Venmo link for each payment.</p></div>
    <button class="pri end" data-act="shareSummary" id="shareBtn">Text to Group</button>
  </section>
  ${summary.kind === 'live' ? '<a class="btn ghost" href="#social">Back to Social</a>' : '<a class="btn ghost" href="#home">Done</a>'}`;
}

/* ---------- Payments after a round: who pays whom, Mark as Paid, reminders 4, 12 and 24 hours later ---------- */
const roundTx = e => e.tx || settle(Object.fromEntries(e.players.map(p => [p.id, p.money || 0]))).map(t => ({ ...t, key: t.from + '|' + t.to }));
const roundRef = e => e.ref || e.liveId || e.id;
const isPaid = (e, t) => !!(e.paid || {})[t.key];
const pName = (e, id) => e.players.find(p => p.id === id)?.name || P(id)?.name || 'Player';
const pVenmo = (e, id) => e.players.find(p => p.id === id)?.venmo || P(id)?.venmo || '';
async function schedulePayReminders(e) {
  if (!cloud.sb || !cloud.user || S.sample) return;
  const acct = id => id === S.meId ? cloud.user.id : (e.players.find(p => p.id === id)?.friendId || null), rows = [];
  for (const t of roundTx(e)) {
    const amt = usd(t.amt), from = pName(e, t.from), to = pName(e, t.to), at = e.course ? ` from ${e.course}` : '';
    const who = [[acct(t.from), `You owe ${to} ${amt}${at}. Paid already? Mark it paid in Strokes.`], [acct(t.to), `Did ${from} pay you ${amt}${at}? Mark it paid in Strokes.`]];
    for (const [uid2, body] of who) if (uid2) for (const h of [4, 12, 24]) rows.push({ user_id: uid2, round_ref: roundRef(e), tx_key: t.key, body: body.slice(0, 200), due_at: new Date(Date.now() + h * 3600e3).toISOString() });
  }
  if (!rows.length) return;
  const { error } = await cloud.sb.from('pay_reminders').insert(rows);
  if (error && !tableMissing(error)) console.error(error);
}
async function markPaid(e, key, on) {
  e.paid ||= {}; if (on) e.paid[key] = Date.now(); else delete e.paid[key];
  S.updatedAt = Date.now(); save(); render();
  if (cloud.sb && cloud.user) { const { error } = await cloud.sb.rpc(on ? 'pay_mark' : 'pay_unmark', { ref: roundRef(e), k: key }); if (error && !/Not part/.test(error.message) && !tableMissing(error)) console.error(error); }
}
// Paid marks made on someone else's phone (the person you paid, or who paid you)
async function syncPaidMarks() {
  if (!cloud.sb || !cloud.user) return;
  const since = new Date(Date.now() - 120 * 864e5).toISOString().slice(0, 10);
  const open = (S.rounds || []).filter(e => e.date >= since && roundTx(e).some(t => !isPaid(e, t)));
  if (!open.length) return;
  const { data, error } = await cloud.sb.rpc('pay_marks_for', { refs: open.map(roundRef) });
  if (error || !data?.length) return;
  let changed = false;
  data.forEach(m => { const e = open.find(x => roundRef(x) === m.round_ref); if (e && !(e.paid || {})[m.tx_key]) { (e.paid ||= {})[m.tx_key] = Date.parse(m.marked_at) || Date.now(); changed = true; } });
  if (changed) { S.updatedAt = Date.now(); save(); bgRender(); }
}
// What you still owe or are owed from finished rounds (newest first)
function openPayments() {
  return (S.rounds || []).flatMap(e => roundTx(e).filter(t => !isPaid(e, t) && (t.from === S.meId || t.to === S.meId)).map(t => ({ e, t })))
    .sort((a, b) => a.e.date < b.e.date ? 1 : -1);
}
function payRow(e, t, compact) {
  const mine = t.from === S.meId, theirs = t.to === S.meId, note = `Strokes · ${e.course} · ${e.date}`, paid = isPaid(e, t);
  const to = pName(e, t.to), from = pName(e, t.from), toV = pVenmo(e, t.to), fromV = pVenmo(e, t.from);
  const who = mine ? `You owe <b>${esc(to)}</b>` : theirs ? `<b>${esc(from)}</b> owes you` : `<b>${esc(from)}</b> pays <b>${esc(to)}</b>`;
  const day = new Date(e.date + 'T12:00').toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  return `<div class="tx paytx ${paid ? 'paid' : ''} ${mine || theirs ? 'mine' : ''}">
    <span>${who}${compact ? `<small class="sub"><a class="plink" href="#rounds/${esc(e.id)}">${esc(e.course)} · ${esc(day)}</a></small>` : ''}</span><span class="amt">${usd(t.amt)}</span>
    <span class="row end">${paid ? `<span class="chip good">Paid ✓</span><button class="linkish" data-act="markPaid" data-e="${esc(e.id)}" data-k="${esc(t.key)}" data-v="0">Undo</button>`
      : `${toV && !theirs ? `<button class="venmo" data-act="venmo" data-u="${esc(toV)}" data-t="pay" data-a="${t.amt}" data-n="${esc(note)}">Pay${mine ? '' : ' ' + esc(to)} in Venmo</button>` : ''}
        ${fromV && theirs ? `<a class="btn" href="${venmoLink(fromV, 'charge', t.amt, note)}" target="_blank" rel="noopener">Request</a>` : ''}
        <button data-act="markPaid" data-e="${esc(e.id)}" data-k="${esc(t.key)}" data-v="1">Mark as Paid</button>`}</span></div>`;
}
/* ---------- Round history: a short summary of each finished round ---------- */
function archiveRound(liveId) {
  const c = makeCtx(), played = HOLES.filter(c.done).length;
  if (!played || S.sample) return;
  const { totals, results } = runAll(c), cents = v => Math.round((v || 0) * 100) / 100;
  const entry = { id: uid(), rid: R().rid || null, date: today(), course: R().courseName, holes: played, liveId: liveId || null,
    games: R().games.filter(g => fits(g, c)).map(g => GAMES[g.type].name),
    players: c.ids.map(i => ({ id: i, name: c.name(i), venmo: P(i)?.venmo || '', friendId: P(i)?.friendId || null, team: R().teamMode === 'teams' ? teamOf(i) || null : null, group: isMulti() ? groupOf(i) : null,
      gross: sum(HOLES.map(h => gross(i, h))), money: cents(totals[i]),
      birdies: HOLES.filter(h => c.done(h) && gross(i, h) != null && gross(i, h) < R().pars[h]).length,
      net: played >= 18 ? sum(HOLES.map(h => gross(i, h))) - courseHcp(P(i)?.index ?? 18, teeOf(i), R().pars) : null })),
    detail: results.filter(x => !x.bad && GAMES[x.g.type]).map(x => ({ name: GAMES[x.g.type].name, stake: x.g.stake, unit: GAMES[x.g.type].unit, line: x.line,
      money: Object.fromEntries((x.gc?.ids || c.ids).map(i => [i, cents(x.money?.[i])])) })),
    tx: settle(totals).map(t => ({ from: t.from, to: t.to, amt: t.amt, key: t.from + '|' + t.to })), paid: {} };
  entry.ref = entry.liveId || entry.id;
  S.rounds = [entry, ...(S.rounds || [])].slice(0, 200);
  schedulePayReminders(entry);
  createPost(entry);
  if (R().leagueId && !R().cup) postLeagueScores(R().leagueId, entry, c);
  return entry;
}

// Delete a finished round everywhere: your money totals, the feed post, the shared live round
// (with its notifications) and the handicap score you posted from it
async function deleteRound(id) {
  const e = (S.rounds || []).find(x => x.id === id); if (!e) return;
  S.rounds = S.rounds.filter(x => x.id !== id);
  const fromRound = h => roundScoreOf(e, h);
  S.history = S.history.filter(h => !fromRound(h));
  if (S.lastSummary?.date === e.date && S.lastSummary.state?.round?.courseName === e.course) S.lastSummary = null;
  S.updatedAt = Date.now(); save(); render();
  if (!cloud.user) return;
  try {
    if (e.postId) await cloud.sb.from('posts').delete().eq('id', e.postId);
    else await cloud.sb.from('posts').delete().eq('user_id', cloud.user.id).eq('played_on', e.date).eq('course', e.course);
    if (e.liveId) await cloud.sb.from('live_rounds').delete().eq('id', e.liveId);
    loadSocial();
  } catch (err) { console.error(err); }
}
let seasonAll = false;
// A small confirm pop-up. Resolves true when confirmed; Cancel, Esc or tapping outside resolves false.
function confirmBox({ title, body, ok = 'Delete', cancel = 'Cancel', danger = true }) {
  return new Promise(done => {
    const back = document.createElement('div'), prev = document.activeElement;
    back.className = 'modal-back';
    back.innerHTML = `<div class="modal" role="alertdialog" aria-modal="true" aria-labelledby="mdT" aria-describedby="mdB">
      <h2 id="mdT">${esc(title)}</h2><div id="mdB" class="mbody">${body}</div>
      <div class="row mact"><button type="button" data-m="0">${esc(cancel)}</button><button type="button" class="${danger ? 'dangerbtn' : 'pri'}" data-m="1">${esc(ok)}</button></div></div>`;
    const close = v => { document.removeEventListener('keydown', key, true); back.remove(); document.body.classList.remove('modal-open'); prev?.focus?.(); done(v); };
    const key = e => { if (e.key === 'Escape') { e.preventDefault(); close(false); }
      if (e.key === 'Tab') { const bs = [...back.querySelectorAll('button')], i = bs.indexOf(document.activeElement); e.preventDefault(); bs[(i + (e.shiftKey ? bs.length - 1 : 1)) % bs.length].focus(); } };
    back.addEventListener('click', e => { e.stopPropagation(); const m = e.target.closest('[data-m]'); if (m) close(m.dataset.m === '1'); else if (e.target === back) close(false); });
    document.addEventListener('keydown', key, true);
    document.body.appendChild(back); document.body.classList.add('modal-open');
    back.querySelector('[data-m="0"]').focus();
  });
}
// What deleting a round takes with it
async function confirmDeleteRound(id) {
  const e = (S.rounds || []).find(x => x.id === id); if (!e) return;
  const me = e.players.find(p => p.id === S.meId), sc = (S.history || []).find(h => roundScoreOf(e, h));
  const items = [me ? `Your ${fmt(me.money)} from this round comes off your money totals` : 'Its money comes off your totals',
    sc ? `Your handicap score of ${sc.score} is removed and your handicap recalculates` : '',
    'The post in your friends\' feed is removed', 'The shared scorecard link stops working'].filter(Boolean);
  const okd = await confirmBox({ title: 'Delete this round?', ok: 'Delete round',
    body: `<p><b>${esc(e.course)}</b> · ${esc(new Date(e.date + 'T12:00').toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' }))}</p>
      <ul>${items.map(t => `<li>${esc(t)}</li>`).join('')}</ul><p class="hint" style="margin:0">This can't be undone.</p>` });
  if (okd) { if (location.hash.startsWith('#rounds/')) location.hash = '#rounds'; deleteRound(id); }   // off the detail page first
}
// Is this handicap score the one posted from this round?
const roundScoreOf = (e, h) => e.rid ? h.rid === e.rid : !h.rid && h.date === e.date && String(h.course).startsWith(e.course + ' · ');

/* ---------- Rounds: every round and score in one place ---------- */
let roundsYear = 'all', roundsOpen = null;
// One finished round: the group, every game and its money, and who pays whom
function viewRoundDetail(e) {
  const hist = S.history || [], sc = hist.find(h => roundScoreOf(e, h)), tx = roundTx(e), left = tx.filter(t => !isPaid(e, t));
  const d = new Date(e.date + 'T12:00').toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
  const players = [...e.players].sort((a, b) => (b.money || 0) - (a.money || 0)), grouped = players.some(p => p.group), teams = players.some(p => p.team);
  return `<section class="card wizhead"><a class="btn ghost small" href="#rounds">← Rounds</a><h1 style="margin-top:10px">${esc(e.course || 'Round')}</h1>
    <p class="hint" style="margin:4px 0 0">${esc(d)} · ${e.holes} holes${e.games.length ? ' · ' + esc(e.games.join(', ')) : ''}</p></section>
  <section class="card"><h2>The Group</h2><table class="rtable"><thead><tr><th>Player</th>${grouped ? '<th class="num">Group</th>' : ''}${teams ? '<th class="num">Team</th>' : ''}<th class="num">Gross</th><th class="num">Money</th></tr></thead><tbody>
    ${players.map(p => `<tr><td>${p.friendId ? `<a class="plink" href="#player/${esc(p.friendId)}">${esc(p.name)}</a>` : esc(p.name)}${p.id === S.meId ? ' <span class="chip good">You</span>' : ''}</td>${grouped ? `<td class="num">${p.group || '–'}</td>` : ''}${teams ? `<td class="num">${p.team ? 'T' + p.team : '–'}</td>` : ''}<td class="num">${p.gross}</td><td class="num ${cls(p.money)}">${fmt(p.money)}</td></tr>`).join('')}
    </tbody></table>${sc ? `<p class="hint" style="margin:8px 0 0">Posted to your handicap: ${sc.score}.</p>` : ''}</section>
  <section class="card"><h2>Games</h2>${(e.detail || []).length ? e.detail.map(g => `<div class="rdgame"><div class="row"><h3 style="margin:0">${esc(g.name)}</h3><span class="hint end" style="margin:0">${usd(g.stake)} · ${esc(g.unit || '')}</span></div>
      ${g.line ? `<p class="hint" style="margin:4px 0 6px">${esc(g.line)}</p>` : ''}
      <div class="rdmoney">${Object.entries(g.money).sort((a, b) => b[1] - a[1]).map(([id, v]) => `<span>${esc(pName(e, id))} <b class="${cls(v)}">${fmt(v)}</b></span>`).join('')}</div></div>`).join('')
      : `<p class="hint">${e.games.length ? esc(e.games.join(', ')) + '. Game-by-game money is saved for rounds finished from now on.' : 'No games this round.'}</p>`}</section>
  <section class="card"><div class="row"><h2 style="margin:0">Settle Up</h2><span class="chip end ${left.length ? '' : 'good'}">${tx.length ? left.length ? `${left.length} of ${tx.length} open` : 'All paid ✓' : 'Nothing owed'}</span></div>
    ${tx.length ? tx.map(t => payRow(e, t)).join('') : '<p class="hint">Everyone came out even.</p>'}
    ${left.length && cloud.user ? '<p class="hint" style="margin:10px 0 0">Reminders go out 4, 12 and 24 hours after the round until a payment is marked paid.</p>' : ''}</section>
  <div class="row"><button class="linkish danger" data-act="rdDelRound" data-id="${esc(e.id)}">Delete Round</button></div>`;
}
function viewRounds() {
  const openId = routeArg(), openE = openId && (S.rounds || []).find(x => x.id === openId);
  if (openE) return viewRoundDetail(openE);
  const rounds = S.rounds || [], hist = S.history || [];
  const tied = new Set(); rounds.forEach(e => hist.forEach(h => { if (roundScoreOf(e, h)) tied.add(h.id); }));
  const items = [...rounds.map(e => ({ k: 'round', date: e.date, e })), ...hist.filter(h => !tied.has(h.id)).map(h => ({ k: 'score', date: h.date, h }))];
  const years = [...new Set(items.map(x => String(x.date).slice(0, 4)))].sort().reverse();
  const shown = items.filter(x => roundsYear === 'all' || String(x.date).startsWith(roundsYear)).sort((a, b) => a.date < b.date ? 1 : a.date > b.date ? -1 : 0);
  const myOf = e => e.players.find(p => p.id === S.meId);
  const money = sum(shown.filter(x => x.k === 'round').map(x => myOf(x.e)?.money || 0));
  const nR = shown.filter(x => x.k === 'round').length, nS = shown.filter(x => x.k === 'score').length + shown.filter(x => x.k === 'round' && hist.some(h => roundScoreOf(x.e, h))).length;
  const day = d => { const t = new Date(d + 'T12:00'); return `<span>${t.toLocaleDateString(undefined, { weekday: 'short' })}</span><b>${t.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}</b><span>${t.getFullYear()}</span>`; };
  const row = x => {
    if (x.k === 'score') { const h = x.h;
      return `<li class="rrow"><div class="pwhen">${day(h.date)}</div><div class="rinfo"><b>${esc(h.course)}</b><div class="sub">Handicap score only · differential ${differential(h).toFixed(1)}</div>
        <button class="linkish danger" data-act="rdDelScore" data-id="${esc(h.id)}">Delete Score</button></div><div class="val">${h.score}</div></li>`; }
    const e = x.e, me = myOf(e), sc = hist.find(h => roundScoreOf(e, h)), open = roundsOpen === e.id;
    return `<li class="rrow ${open ? 'open' : ''}"><div class="pwhen">${day(e.date)}</div>
      <div class="rinfo"><a class="rhead plink" href="#rounds/${esc(e.id)}"><b>${esc(e.course)}</b>
        <span class="sub">${e.holes} holes${e.games.length ? ' · ' + esc(e.games.join(', ')) : ''}</span></a>
        <div class="rtags">${me ? `<span class="chip">Shot ${me.gross}</span>` : ''}${sc ? `<span class="chip">Handicap score ${sc.score}</span>` : ''}${e.postId ? '<span class="chip">In feed</span>' : ''}${(() => { const o = roundTx(e).filter(t => !isPaid(e, t) && (t.from === S.meId || t.to === S.meId)).length; return o ? `<span class="chip bad">${o} unpaid</span>` : ''; })()}</div>
        ${open ? `<table class="rtable"><thead><tr><th>Player</th><th class="num">Gross</th><th class="num">Money</th></tr></thead><tbody>
            ${e.players.map(p => `<tr><td>${esc(p.name)}</td><td class="num">${p.gross}</td><td class="num ${cls(p.money)}">${fmt(p.money)}</td></tr>`).join('')}</tbody></table>
          <button class="linkish danger" data-act="rdDelRound" data-id="${esc(e.id)}">Delete Round</button>` : ''}
      </div><div class="val ${me ? cls(me.money) : ''}">${me ? fmt(me.money) : '–'}</div></li>`;
  };
  return `<section class="card"><div class="rhead2"><h2 style="margin:0">Rounds</h2>
      ${years.length > 1 ? `<div class="seg">${['all', ...years].map(y => `<button type="button" data-act="rdYear" data-y="${y}" class="${roundsYear === y ? 'on' : ''}">${y === 'all' ? 'All' : y}</button>`).join('')}</div>` : ''}</div>
    <div class="tiles t3" style="margin-top:12px">
      <div class="tile"><b class="${cls(money)}">${fmt(money)}</b><span>Your money</span></div>
      <div class="tile"><b>${nR}</b><span>Rounds played</span></div>
      <div class="tile"><b>${nS}</b><span>Handicap scores</span></div></div>
    ${shown.length ? `<ul class="list rounds">${shown.map(row).join('')}</ul>`
      : '<p class="hint">Rounds you finish on the Play tab, and scores you post on the Handicap tab, show up here.</p>'}
  </section>`;
}
