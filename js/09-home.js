// Strokes · Home tab
// Part of the app script, loaded in order by index.html (all files share one scope).
/* ---------- Home ---------- */
// Friends' shared rounds from the last 12 months, for the stat boards (yours come from your round history)
async function loadStatPosts() {
  const ids = (social.friends || []).map(f => f.id); if (!cloud.sb || !ids.length) { social.statPosts = []; return; }
  const since = new Date(Date.now() - 365 * 864e5).toISOString().slice(0, 10);
  const { data, error } = await cloud.sb.from('posts').select('user_id, played_on, course, score, summary').in('user_id', ids).gte('played_on', since).order('played_on', { ascending: false }).limit(1000);
  social.statPosts = error ? [] : (data || []); if (route() === 'home') bgRender();
}
let homeBoard = 'index';
const BOARDS = [['index', 'Index'], ['birdies', 'Most Birdies'], ['gross', 'Low Gross'], ['net', 'Low Net']];
// Everyone's rounds as { gross, net, birdies, holes, course, date }: yours from history, friends' from their posts
function boardRounds() {
  const since = new Date(Date.now() - 365 * 864e5).toISOString().slice(0, 10), out = { me: [] };
  (S.rounds || []).filter(e => e.date >= since).forEach(e => { const p = e.players.find(x => x.id === S.meId); if (p) out.me.push({ gross: p.gross, net: p.net ?? null, birdies: p.birdies ?? null, holes: e.holes, course: e.course, date: e.date }); });
  (social.statPosts || []).forEach(x => { const sm = x.summary || {}, p = (sm.players || []).find(y => y.me) || {};
    (out[x.user_id] ||= []).push({ gross: x.score ?? p.gross ?? null, net: p.net ?? null, birdies: p.birdies ?? null, holes: sm.holes || 18, course: x.course, date: x.played_on }); });
  return out;
}
function leaderboardCard(myName) {
  const pf = prof(), people = [{ id: 'me', name: myName, idx: pf.index, me: true }, ...(social.friends || []).map(f => ({ id: f.id, name: f.display_name || f.username || 'Friend', idx: f.handicap_index == null ? null : +f.handicap_index }))];
  const rounds = boardRounds(), day = d => new Date(d + 'T12:00').toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  let rows, note = '';
  if (homeBoard === 'index') rows = people.map(p => ({ ...p, v: p.idx, show: p.idx == null ? '–' : showIdx(p.idx), sub: '' })).sort((a, b) => (a.v == null) - (b.v == null) || (a.v ?? 0) - (b.v ?? 0));
  else if (homeBoard === 'birdies') {
    rows = people.map(p => { const rs = (rounds[p.id] || []).filter(r => r.birdies != null), n = sum(rs.map(r => r.birdies)); return { ...p, v: rs.length ? n : null, show: rs.length ? String(n) : '–', sub: rs.length ? `${rs.length} round${rs.length === 1 ? '' : 's'}` : '' }; })
      .sort((a, b) => (a.v == null) - (b.v == null) || (b.v ?? 0) - (a.v ?? 0));
    note = 'Birdies or better, from rounds finished in Strokes from Dec 2 on.';
  } else {
    const k = homeBoard;
    rows = people.map(p => { const best = (rounds[p.id] || []).filter(r => r.holes >= 18 && r[k] != null).sort((a, b) => a[k] - b[k])[0];
      return { ...p, v: best ? best[k] : null, show: best ? String(best[k]) : '–', sub: best ? `${esc(best.course || '')} · ${day(best.date)}` : '' }; })
      .sort((a, b) => (a.v == null) - (b.v == null) || (a.v ?? 0) - (b.v ?? 0));
    note = k === 'net' ? 'Best 18-hole round after full course handicap.' : 'Best 18-hole round.';
  }
  let place = 0; rows.forEach((x, i) => { x.rank = x.v == null ? '–' : i && rows[i - 1].v === x.v ? rows[i - 1].rank : (place = i + 1); });
  return `<section class="card leader wide">
    <div class="row"><h2 style="margin:0">Friends Leaderboard</h2><a class="btn ghost end" href="#social">Friends</a></div>
    <div class="seg boardseg" role="tablist" aria-label="Leaderboard">${BOARDS.map(([k, l]) => `<button role="tab" data-act="homeBoard" data-v="${k}" class="${homeBoard === k ? 'on' : ''}" aria-selected="${homeBoard === k}">${l}</button>`).join('')}</div>
    ${people.length > 1 ? `<ol class="lboard">${rows.map(x => `<li class="${x.me ? 'me' : ''}"><span class="lrank">${x.rank}</span>
        <a class="lname plink" href="#player/${x.me ? 'me' : esc(x.id)}">${esc(x.name)}${x.me ? ' <small>You</small>' : ''}${x.sub ? `<small class="lsub">${x.sub}</small>` : ''}</a><span class="lidx">${esc(x.show)}</span></li>`).join('')}</ol>
      ${homeBoard === 'index' ? '' : `<p class="hint" style="margin:8px 0 0">${note} Last 12 months; friends' rounds count when they share them.</p>`}`
      : '<p class="hint">Add friends on the Social tab and their GHIN indexes, birdies and best rounds show up here next to yours.</p>'}
  </section>`;
}
// Money you owe or are owed from finished rounds, with Venmo and Mark as Paid right there
function moneyCard() {
  const open = openPayments(); if (!open.length) return '';
  const owe = sum(open.filter(o => o.t.from === S.meId).map(o => o.t.amt)), due = sum(open.filter(o => o.t.to === S.meId).map(o => o.t.amt));
  return `<section class="card moneycard wide"><div class="row"><h2 style="margin:0">Money</h2><span class="hint end" style="margin:0">${owe ? `You owe ${usd(owe)}` : ''}${owe && due ? ' · ' : ''}${due ? `You're owed ${usd(due)}` : ''}</span></div>
    ${open.slice(0, 6).map(o => payRow(o.e, o.t, true)).join('')}
    ${open.length > 6 ? `<p class="hint" style="margin:8px 0 0">${open.length - 6} more on <a href="#rounds">Rounds</a>.</p>` : ''}</section>`;
}
const sortedHistory = () => [...S.history].sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : 0);
function sparkline(vals) {
  if (vals.length < 2) return '';
  const lo = Math.min(...vals) - 0.5, hi = Math.max(...vals) + 0.5;
  const x = i => 2 + (i / (vals.length - 1)) * 96, y = v => 4 + (hi - v) / (hi - lo) * 32;   // a little inset so the end dot isn't clipped
  const pts = vals.map((v, i) => `${x(i).toFixed(2)},${y(v).toFixed(2)}`).join(' ');
  const last = vals.length - 1;
  return `<svg class="spark" viewBox="0 0 100 40" preserveAspectRatio="none" role="img" aria-label="Handicap index trend">
    <polygon points="0,40 ${pts} 100,40" fill="rgba(241,213,138,.14)"/>
    <polyline points="${pts}" fill="none" stroke="#F1D58A" stroke-width="2.5" vector-effect="non-scaling-stroke" stroke-linejoin="round"/>
    <circle cx="${x(last)}" cy="${y(vals[last])}" r="2.2" fill="#0B2E22" stroke="#F1D58A" stroke-width="1.5" vector-effect="non-scaling-stroke"/></svg>`;
}
function viewHome() {
  const me = P(S.meId), name = me?.name || 'golfer', r = R();
  const hr = new Date().getHours(), greet = hr < 12 ? 'Good morning' : hr < 17 ? 'Good afternoon' : 'Good evening';
  const hist = sortedHistory(), calc = calcIndex(hist);

  // round in progress
  const c = makeCtx(), done = HOLES.filter(c.done).length, started = isStarted() && c.ids.length > 0;
  const { totals } = runAll(c), nextHole = HOLES.find(h => !c.done(h)) ?? 17;
  const myMoney = me && c.ids.includes(me.id) ? totals[me.id] : null;
  const roundCard = (started ? `<section class="card live-round">
      <div class="row"><h2 style="margin:0">Round in Progress</h2>${S.sample ? '<span class="chip end">Sample</span>' : ''}</div>
      <p class="hint" style="margin:2px 0 12px">${esc(r.courseName)} · ${c.ids.length} players · ${r.games.length} game${r.games.length === 1 ? '' : 's'}</p>
      <div class="row" style="align-items:flex-end;gap:22px">
        <div><div class="hole">${done === 18 ? 'Done' : 'Hole ' + (nextHole + 1)}</div><span class="hint" style="margin:0">${done === 18 ? 'All 18 in' : 'Thru ' + done}</span></div>
        ${myMoney != null ? `<div><div class="hole ${cls(myMoney)}">${fmt(myMoney)}</div><span class="hint" style="margin:0">${esc(name)} so far</span></div>` : ''}
      </div>
      <div class="row" style="margin-top:14px">${done === 18 ? '<button class="pri" data-act="openMoney">Settle Up</button>' : '<a class="btn pri" href="#round">Continue Scoring</a>'}<button data-act="openMoney">Money</button></div>
    </section>`
    : `<section class="card live-round"><div class="grid2"><button class="pri tall" data-act="newDraft">Set Up a Round</button><button class="tall" data-act="newPlan">Schedule a Round</button></div></section>`) + moneyCard() + upcomingCard();

  // stats from posted scores
  const yr = String(new Date().getFullYear()), scores = hist.map(x => x.score);
  const last10 = scores.slice(-10), avg = last10.length ? (sum(last10) / last10.length).toFixed(1) : '–';
  const best = scores.length ? Math.min(...scores) : '–';
  const thisYear = hist.filter(x => String(x.date).startsWith(yr)).length;

  // season money from finished rounds
  const mine = (S.rounds || []).filter(x => String(x.date).startsWith(yr)).map(x => ({ x, p: x.players.find(p => p.id === S.meId) })).filter(o => o.p);
  const season = sum(mine.map(o => o.p.money)), up = mine.filter(o => o.p.money > 0).length;
  const used = new Set(calc.used), pf = prof();
  // most-played games across your finished rounds
  const gameCount = {}; (S.rounds || []).forEach(x => (x.games || []).forEach(g => { gameCount[g] = (gameCount[g] || 0) + 1; }));
  const topGames = Object.entries(gameCount).sort((a, b) => b[1] - a[1]).slice(0, 3);
  // the leaderboard: GHIN index, most birdies, lowest gross, lowest net
  const leaderCard = cloud.user ? leaderboardCard(pf.name || name) : '';
  return `<div class="home">
    <section class="card hero wide">
      <div>
        <p class="hello">${greet}${prof().name ? ', ' + esc(prof().name) : ''}</p>
        <div class="idx">${pf.index == null ? '–' : showIdx(pf.index)}</div>
        <div class="row" style="gap:8px;margin-top:8px"><span class="hint" style="margin:0">GHIN Index${pf.ghin ? ` · #${esc(pf.ghin)}` : ''}</span>${pf.ghinAt ? `<span class="chip">Updated ${esc(ago(pf.ghinAt))}</span>` : ''}</div>
        ${pf.index == null ? '<p class="hint">Add your GHIN Index in Account so games give the right strokes.</p>' : ''}
      </div>
      <div class="row" style="justify-content:flex-end;align-self:end">${pf.ghin ? `<button class="ghost" data-act="checkGhin" data-g="${esc(pf.ghin)}">Check on GHIN</button>` : ''}<a class="btn ghost" href="#handicap">Handicap</a><a class="btn" href="#account">${pf.index == null ? 'Add My Index' : 'Update'}</a></div>
    </section>

    ${leaderCard}

    ${roundCard}

    <section class="card">
      <h2>Your Stats</h2>
      <div class="tiles">
        <div class="tile"><b>${avg}</b><span>Scoring average${last10.length ? ', last ' + last10.length : ''}</span></div>
        <div class="tile"><b>${best}</b><span>Best round</span></div>
        <div class="tile"><b>${topGames.length ? esc(topGames[0][0]) : '–'}</b><span>${topGames.length ? `Top game · ${topGames[0][1]} round${topGames[0][1] === 1 ? '' : 's'}${topGames.length > 1 ? `<br>Then ${topGames.slice(1).map(([g, k]) => `${esc(g)} (${k})`).join(', ')}` : ''}` : 'Top games show up after you finish rounds'}</span></div>
        <div class="tile"><b>${thisYear}</b><span>Rounds in ${yr}</span></div>
      </div>
    </section>

    <section class="card">
      <div class="row"><h2 style="margin:0">Recent Scores</h2><a class="btn ghost end" href="#rounds">All Rounds</a></div>
      ${hist.length ? `<ul class="list">${[...hist].reverse().slice(0, 5).map(x => `<li>
          <div><b>${esc(x.course)}</b><div class="sub">${esc(x.date)} · diff ${differential(x).toFixed(1)}${used.has(x.id) ? ' · <span class="ok">counts</span>' : ''}</div></div>
          <div class="val">${x.score}</div></li>`).join('')}</ul>`
        : '<p class="hint">No scores yet. Post one on the Handicap tab, or finish a round and tap Post round.</p>'}
    </section>

    <section class="card">
      <div class="row"><h2 style="margin:0">Season Money</h2><a class="btn ghost end" href="#rounds">All Rounds</a></div>
      ${mine.length ? `<div class="row" style="align-items:flex-end;gap:18px"><div class="idx ${cls(season)}" style="font:700 52px/1 var(--serif)">${fmt(season)}</div>
          <span class="hint" style="margin:0 0 6px">${mine.length} round${mine.length === 1 ? '' : 's'} in ${yr} · up in ${up}</span></div>
        <ul class="list" style="margin-top:8px">${(seasonAll ? mine : mine.slice(0, 3)).map(o => `<li><div><b>${esc(o.x.course)}</b><div class="sub">${esc(o.x.date)} · shot ${o.p.gross}${o.x.games.length ? ' · ' + esc(o.x.games.join(', ')) : ''}</div>
            ${seasonAll ? `<button class="linkish danger" data-act="delRound" data-id="${esc(o.x.id)}">Delete Round</button>` : ''}</div>
          <div class="val ${cls(o.p.money)}">${fmt(o.p.money)}</div></li>`).join('')}</ul>
        <div class="row" style="margin-top:6px"><button class="ghost" data-act="seasonAll">${seasonAll ? 'Done' : mine.length > 3 ? `All ${mine.length} rounds · delete` : 'Manage rounds'}</button></div>
`
        : '<p class="hint">Your winnings and losses add up here after each round you finish.</p>'}
    </section>

    ${social.live.filter(l => l.status === 'live' && l.my === 'invited').map(l => `<section class="card row wide"><div><h3>${esc(nameOf(l.host) || 'A friend')} Invited You to Play</h3><p class="hint" style="margin:2px 0 0">${esc(l.course)}</p></div><div class="row end"><button class="ghost" data-act="declineRound" data-id="${esc(l.id)}">Decline</button><button class="pri" data-act="joinRound" data-id="${esc(l.id)}">Join</button></div></section>`).join('')}
    ${social.incoming.length ? `<section class="card row wide"><div><h3>${social.incoming.length} friend request${social.incoming.length === 1 ? '' : 's'}</h3><p class="hint" style="margin:2px 0 0">${social.incoming.map(x => esc(x.display_name)).join(', ')} want${social.incoming.length === 1 ? 's' : ''} to be friends.</p></div><a class="btn pri end" href="#social">Review</a></section>` : ''}
    ${cloud.sb && !cloud.user ? `<section class="card row wide"><div><h3>Keep Everything on Every Device</h3><p class="hint" style="margin:2px 0 0">Sign in and your rounds, players and handicap follow you from computer to phone.</p></div><a class="btn pri end" href="#account">Sign In</a></section>` : ''}
  </div>`;
}

function viewHandicap() {
  const me = P(S.meId), hist = [...S.history].sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : 0);
  const calc = calcIndex(hist), used = new Set(calc.used), recent = new Set(hist.slice(-20).map(x => x.id));
  return `
  <section class="card">
    <div class="row">
      <div><h2 style="margin:0">My Handicap</h2><p class="hint" style="margin:2px 0 0">Calculated with the World Handicap System formula. Unofficial; GHIN remains the official record.</p></div><a class="btn ghost end" href="#rounds">All Rounds</a>
      <label class="f end" style="width:180px">This is me<select id="meSel" data-me="1">${S.players.map(p => `<option value="${p.id}" ${p.id === S.meId ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select></label>
    </div>
    <div class="row" style="margin-top:14px;align-items:flex-end;gap:24px">
      <div><div class="big">${showIdx(calc.index)}</div><div class="hint" style="margin:0">${calc.index == null ? `Post ${3 - calc.n} more round${3 - calc.n === 1 ? '' : 's'} to get an index` : `Best ${calc.k} of your last ${calc.n} differentials`}</div></div>
      ${calc.index != null && me ? `<button data-act="applyIdx">Use ${showIdx(calc.index)} as My Index</button>` : ''}
    </div>
    <div class="fig" style="margin-top:16px"><svg id="hchart" role="img" aria-label="Handicap index over time"></svg></div>
  </section>

  <section class="card">
    <h2>Post a Score</h2>
    <form id="histForm" class="grid4">
      <label class="f">Date<input id="h-date" name="date" type="date" value="${today()}" required></label>
      <label class="f">Course<input id="h-course" name="course" required placeholder="Course and tees" value="${esc(R().courseName + ' · ' + teeOf(S.meId).name)}"></label>
      <label class="f">Course rating<input id="h-rating" name="rating" type="number" step="0.1" required value="${teeOf(S.meId).rating}"></label>
      <label class="f">Slope<input id="h-slope" name="slope" type="number" min="55" max="155" required value="${teeOf(S.meId).slope}"></label>
      <label class="f">Adjusted gross score<input id="h-score" name="score" type="number" min="40" max="200" required></label>
      <label class="f">&nbsp;<button class="pri" type="submit">Add Round</button></label>
    </form>
  </section>

  <section class="card">
    <div class="row"><h2 style="margin:0">Score History</h2>${hist.length ? '' : '<button class="end" data-act="sampleHist">Load Sample Rounds</button>'}</div>
    ${hist.length ? `<div class="scroll" style="margin-top:10px"><table class="stack"><thead><tr><th>Date</th><th>Course</th><th class="num">Score</th><th class="num">Rating / slope</th><th class="num">Differential</th><th>Counts</th><th></th></tr></thead><tbody>
      ${[...hist].reverse().map(x => `<tr style="${recent.has(x.id) ? '' : 'opacity:.5'}"><td>${esc(x.date)}</td><td>${esc(x.course)}</td><td class="num">${x.score}</td><td class="num">${x.rating} / ${x.slope}</td>
        <td class="num">${differential(x).toFixed(1)}</td><td>${used.has(x.id) ? '<span class="ok">✓ counts</span>' : ''}</td>
        <td><button class="ghost" data-act="delHist" data-id="${x.id}" aria-label="Delete round">Delete</button></td></tr>`).join('')}
    </tbody></table></div>` : '<p class="hint">No rounds yet. Post one above, or post straight from a finished scorecard on Results &amp; pay.</p>'}
    <p class="hint">Differential = (113 ÷ slope) × (score − course rating). Your index is the average of your best differentials from the last 20 rounds (best 8 once you have 20).</p>
  </section>`;
}
let ro;
function hookChart() {
  const s = $('#hchart'); if (!s) return;
  const hist = [...S.history].sort((a, b) => a.date < b.date ? -1 : 1);
  const pts = hist.map((x, i) => ({ date: x.date, v: calcIndex(hist.slice(0, i + 1)).index })).filter(p => p.v != null);
  const draw = () => {
    const W = s.clientWidth, H = s.clientHeight;
    if (pts.length < 2) { s.innerHTML = `<text x="${W / 2}" y="${H / 2}" text-anchor="middle" fill="currentColor" opacity=".55" font-size="14">Your trend line appears after 4 posted rounds</text>`; return; }
    const pl = 40, pr = 14, pt = 14, pb = 28, lo = Math.floor(Math.min(...pts.map(p => p.v))) - 1, hi = Math.ceil(Math.max(...pts.map(p => p.v))) + 1;
    const x = i => pl + i * (W - pl - pr) / (pts.length - 1), y = v => pt + (hi - v) * (H - pt - pb) / (hi - lo);
    const ticks = [lo, (lo + hi) / 2, hi].map(v => `<line x1="${pl}" x2="${W - pr}" y1="${y(v)}" y2="${y(v)}" stroke="currentColor" opacity=".12"/><text x="${pl - 8}" y="${y(v) + 4}" text-anchor="end" font-size="12" fill="currentColor" opacity=".6">${v.toFixed(1)}</text>`).join('');
    const d = pts.map((p, i) => `${i ? 'L' : 'M'}${x(i)},${y(p.v)}`).join('');
    s.innerHTML = `${ticks}<path d="${d}" fill="none" stroke="#1F5A40" stroke-width="3" stroke-linejoin="round"/>
      ${pts.map((p, i) => `<circle cx="${x(i)}" cy="${y(p.v)}" r="4" fill="#1F5A40"/>`).join('')}
      <text x="${pl}" y="${H - 6}" font-size="12" fill="currentColor" opacity=".6">${esc(pts[0].date)}</text>
      <text x="${W - pr}" y="${H - 6}" font-size="12" text-anchor="end" fill="currentColor" opacity=".6">${esc(pts[pts.length - 1].date)}</text>
      <circle cx="${x(pts.length - 1)}" cy="${y(pts[pts.length - 1].v)}" r="7" fill="#F2EDDD" stroke="#C9A24D" stroke-width="3"/>`;
  };
  if (ro) ro.disconnect(); ro = new ResizeObserver(draw); ro.observe(s);
}

