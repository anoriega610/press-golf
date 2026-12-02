// Strokes · Saving: on this device, and to your account when signed in
// Part of the app script, loaded in order by index.html (all files share one scope).
/* =========================================================
   10. SAVING – always on this device; also to your account when signed in
   ========================================================= */
const KEY = 'strokes-v1', OLD_KEY = 'press-golf-v1';   // saves made under the app's first name move over on first load
const pill = t => { $('#saveState').textContent = t; };
// Older saves (version 1) had one rating/slope per round; upgrade them to the tee list
function migrate(s) {
  if (s && s.v === 1 && s.round) {
    const r = s.round;
    r.tees = [{ name: r.tee || 'Tees', rating: r.rating ?? 70, slope: r.slope ?? 113, yards: null, holes: null }];
    r.teeIdx = 0; r.ptee = {}; r.courseId = null;
    delete r.tee; delete r.rating; delete r.slope;
    s.myCourses = []; s.v = 2;
  }
  if (s && !Array.isArray(s.rounds)) s.rounds = [];        // round history (added with the Home page)
  if (s && s.players && !s.profile) {                        // your profile (added with the Account page): start from your player
    const me = s.players.find(p => p.id === s.meId) || s.players[0] || {};
    s.profile = { name: me.name || '', username: '', venmo: me.venmo || '', ghin: '', index: me.index ?? null, updatedAt: 0 };
  }
  if (s?.round && s.round.started === undefined) s.round.started = Object.values(s.round.scores || {}).some(a => a && a.some(v => v != null));
  return s;
}
// ---------- Ryder Cup setup ----------
// Course list for a <select>: favorites, your saved courses, then the built-in list by city
function courseOptions(selected) {
  const byCity = {}; COURSES.forEach(c => (byCity[c.city] ||= []).push(c));
  const opt = c => `<option value="${esc(c.id)}" ${c.id === selected ? 'selected' : ''}>${esc(c.name)}</option>`, favs = (S.favCourses || []).map(findCourse).filter(Boolean);
  return (favs.length ? `<optgroup label="★ Favorites">${favs.map(opt).join('')}</optgroup>` : '') + (S.myCourses?.length ? `<optgroup label="My courses">${S.myCourses.map(opt).join('')}</optgroup>` : '')
    + Object.keys(byCity).sort().map(city => `<optgroup label="${esc(city)}">${byCity[city].map(opt).join('')}</optgroup>`).join('');
}
// The next Cup round plays the course picked for it
function syncCupCourse() {
  const k = cupNext(); if (k < 0) return;
  const id = S.cup.rounds[k].courseId, c = id && id !== R().courseId && findCourse(id);
  if (c) { applyCourse(R(), c); save(); }
}
const cupLive = k => isStarted() && R().cup && R().cup.idx === k;   // the round being played right now
// Adding or cutting rounds mid-cup: keep the live round's "Round 2 of 4" label right
function relabelCup() { const r = R(), g = r.cup && r.games.find(x => x.type === 'cup'); if (g) g.opts.label = `Round ${r.cup.idx + 1} of ${S.cup.rounds.length}`; }
function newCup() {
  const c = makeCtx(), side = balanceTeams(c.ids, 2);
  const rd = fmt => ({ id: uid(), fmt, size: CUP_FORMATS[fmt].size, win: 1, halve: 0.5, allow: CUP_FORMATS[fmt].allow, matches: [], result: null });
  const cid = R().courseId && !R().noCourse ? R().courseId : null;
  return { id: uid(), name: 'Ryder Cup', names: ['Team 1', 'Team 2'], side, rounds: [rd('fourball'), rd('foursomes'), rd('singles')].map(x => ({ ...x, courseId: cid })), status: 'setup' };
}
const cupPlayers = () => S.players.map(p => p.id).filter(i => S.cup && S.cup.side[i]);
const cupSideOf = (i, t) => (S.cup.side || {})[i] === t;
const cupNext = () => S.cup ? S.cup.rounds.findIndex(x => !x.result) : -1;
const cupMatchCount = cr => cr.matches.filter(m => m.a.length && m.b.length).length
  || Math.floor(Math.min(...[1, 2].map(t => cupPlayers().filter(i => cupSideOf(i, t)).length)) / (cr.size || 1));
function cupPoints(upto = Infinity) {
  const p = { a: 0, b: 0 }; S.cup.rounds.forEach((x, k) => { if (k < upto && x.result) { p.a += x.result.a; p.b += x.result.b; } }); return p;
}
function cupTarget() {
  const avail = sum(S.cup.rounds.map(x => x.result ? (x.result.avail ?? cupMatchCount(x) * x.win) : cupMatchCount(x) * x.win));
  const step = Math.min(...S.cup.rounds.map(x => x.halve || x.win).filter(v => v > 0)) || 0.5;
  return { avail, win: Math.floor(avail / 2 / step) * step + step };
}
function cupStandingsCard(compact) {
  const cup = S.cup; if (!cup) return '';
  const p = cupPoints(), t = cupTarget(), nx = cupNext(), [n1, n2] = cup.names;
  const won = p.a >= t.win ? n1 : p.b >= t.win ? n2 : null, fin = nx < 0;
  return `<section class="card cupcard">
    <div class="row"><h2 style="margin:0">${esc(cup.name)}</h2><span class="hint end" style="margin:0">${ptsTxt(t.win)} points to win · ${ptsTxt(t.avail)} available</span></div>
    <div class="cupscore"><div><span class="tdot t1"></span>${esc(n1)}<b>${ptsTxt(p.a)}</b></div><div><span class="tdot t2"></span>${esc(n2)}<b>${ptsTxt(p.b)}</b></div></div>
    ${won ? `<p class="chip good">${esc(won)} ${fin ? 'win' : 'have clinched'} the ${esc(cup.name)}</p>` : fin ? `<p class="chip">${p.a === p.b ? 'Tied' : esc(p.a > p.b ? n1 : n2) + ' win'}</p>` : ''}
    <ol class="cuprounds">${cup.rounds.map((x, k) => `<li class="${x.result ? 'done' : k === nx ? 'next' : ''}"><b>Round ${k + 1}</b> · ${CUP_FORMATS[x.fmt].name}${x.size === 2 && CUP_FORMATS[x.fmt].pts ? ' (pairs)' : ''}
      <span class="end">${x.result ? `${esc(n1)} ${ptsTxt(x.result.a)} – ${ptsTxt(x.result.b)} ${esc(n2)}` : k === nx ? 'Up next' : ''}</span></li>`).join('')}</ol>
    ${compact ? '' : `<div class="row" style="margin-top:10px"><button data-act="cupEdit">${fin ? 'Add a Round' : 'Edit Rounds'}</button>${fin ? '<button data-act="cupNew">Start a New Cup</button>' : `<a class="btn pri" href="#round" data-act="cupGo">${isStarted() && R().cup ? 'Back to scoring' : `Set up round ${nx + 1}`}</a>`}</div>`}
  </section>`;
}
function cupSetupCard() {
  const cup = S.cup, ids = cupPlayers(), [n1, n2] = cup.names;
  const side = t => ids.filter(i => cupSideOf(i, t));
  const warn = [];
  if (ids.some(i => !cup.side[i])) warn.push('Some players aren\'t on a team yet.');
  if (side(1).length !== side(2).length) warn.push(`The teams are uneven (${side(1).length} v ${side(2).length}). Extra players sit out each round.`);
  return `<section class="card">
    <h2>Teams</h2>
    <div class="grid2">
      <label class="f">Cup name<input data-cupf="name" value="${esc(cup.name)}"></label>
      <span></span>
      <label class="f"><span><span class="tdot t1"></span>Team 1 name</span><input data-cupf="n1" value="${esc(n1)}"></label>
      <label class="f"><span><span class="tdot t2"></span>Team 2 name</span><input data-cupf="n2" value="${esc(n2)}"></label>
    </div>
    <div class="teams" style="margin-top:12px">${ids.map(i => `<div class="trow2"><div><b>${esc(P(i).name)}</b><small class="hint" style="margin:0;display:block">Index ${esc(showIdx(P(i).index))}</small></div>
      <div class="seg seg2">${[1, 2].map(t => `<button type="button" class="t${t} ${cup.side[i] === t ? 'on' : ''}" data-act="cupSide" data-p="${i}" data-v="${t}" aria-pressed="${cup.side[i] === t}" ${isStarted() ? 'disabled' : ''}>${esc(short(cup.names[t - 1]))}</button>`).join('')}</div></div>`).join('') || '<p class="hint">Add players in the Players step.</p>'}</div>
    ${isStarted() ? '<p class="hint" style="margin-top:8px">Teams are locked while a round is being played.</p>' : '<div class="row" style="margin-top:8px"><button class="ghost" data-act="cupAutoSides">Even Out by Handicap</button></div>'}
    ${warn.map(w => `<p class="warn">${esc(w)}</p>`).join('')}
  </section>
  <section class="card">
    <h2>Rounds &amp; Scoring</h2>
    <div class="row"><b>${cup.rounds.length} round${cup.rounds.length === 1 ? '' : 's'}</b><span class="hint" style="margin:0">${cup.rounds.filter(x => x.result).length} played</span>
      <button class="end" data-act="cupAddRound" ${cup.rounds.length >= 8 ? 'disabled' : ''}>+ Add a Round</button></div>
    ${cup.rounds.map((x, k) => { const F = CUP_FORMATS[x.fmt], live = cupLive(k), lock = !!x.result || live, cn = findCourse(x.courseId)?.name; return `<div class="game cupround">
      <div class="row"><h3 style="margin:0">Round ${k + 1}</h3>${x.result ? `<span class="chip good end">Played: ${esc(n1)} ${ptsTxt(x.result.a)} – ${ptsTxt(x.result.b)} ${esc(n2)}</span>` : live ? '<span class="chip good end">Being played now</span>'
        : cup.rounds.length > 1 ? `<button class="linkish end" data-act="cupDelRound" data-r="${k}">Cut This Round</button>` : ''}</div>
      <div class="grid2" style="margin-top:8px">
        <label class="f" style="grid-column:1/-1">Course<select data-cupr="${k}" data-cf="course" ${lock ? 'disabled' : ''}>${x.courseId ? '' : '<option value="" selected>Choose a course…</option>'}${courseOptions(x.courseId)}</select></label>
        <label class="f" style="grid-column:1/-1">Format<select data-cupr="${k}" data-cf="fmt" ${lock ? 'disabled' : ''}>${Object.entries(CUP_FORMATS).map(([v, f]) => `<option value="${v}" ${v === x.fmt ? 'selected' : ''}>${f.name}</option>`).join('')}</select></label>
        ${F.pts ? `<label class="f">Played as<select data-cupr="${k}" data-cf="size" ${lock ? 'disabled' : ''}><option value="1" ${x.size === 1 ? 'selected' : ''}>Singles (1 v 1)</option><option value="2" ${x.size === 2 ? 'selected' : ''}>Pairs (2 v 2, better ball)</option></select></label>` : ''}
        <label class="f">Points for a win<input type="number" min="0" step="0.5" inputmode="decimal" data-cupr="${k}" data-cf="win" value="${x.win}" ${lock ? 'disabled' : ''}></label>
        <label class="f">Points for a halve<input type="number" min="0" step="0.5" inputmode="decimal" data-cupr="${k}" data-cf="halve" value="${x.halve}" ${lock ? 'disabled' : ''}></label>
        <label class="f">Handicap allowance %<input type="number" min="0" max="100" inputmode="numeric" data-cupr="${k}" data-cf="allow" value="${x.allow ?? ''}" placeholder="${x.fmt === 'scramble' ? '35% low + 15% high' : F.allow}" ${lock ? 'disabled' : ''}></label>
      </div>
      <p class="hint">${esc(F.how)} ${cupMatchCount(x)} match${cupMatchCount(x) === 1 ? '' : 'es'}: ${ptsTxt(cupMatchCount(x) * x.win)} point${cupMatchCount(x) * x.win === 1 ? '' : 's'} up for grabs.</p>
    </div>`; }).join('')}
    <p class="hint">${ptsTxt(cupTarget().win)} points wins the Cup (${ptsTxt(cupTarget().avail)} available).</p>
    ${cup.rounds.some(x => !x.result && !x.courseId) ? '<p class="hint">Rounds without a course use the one picked on the Tees step.</p>' : ''}
  </section>`;
}
/* Pairings for every unplayed round. Tries many random pairings per round and keeps the one where people have
   met least so far (partners count most, then opponents, then sharing a group), and where nobody sits out twice. */
function cupPairAll(onlyEmpty) {
  const cup = S.cup, met = {}, sat = {}, key = (x, y) => x < y ? x + '|' + y : y + '|' + x;
  const groupsOf = (ms, n) => n === 2 ? ms.map(m => [...m.a, ...m.b]) : ms.reduce((g, m, j) => { if (j % 2) g[g.length - 1].push(...m.a, ...m.b); else g.push([...m.a, ...m.b]); return g; }, []);
  const pairs = (ms, n) => { const out = []; ms.forEach(m => { [m.a, m.b].forEach(sd => sd.forEach(x => sd.forEach(y => x < y && out.push([key(x, y), 3])))); m.a.forEach(x => m.b.forEach(y => out.push([key(x, y), 2]))); });
    groupsOf(ms, n).forEach(g => g.forEach(x => g.forEach(y => x < y && out.push([key(x, y), 1])))); return out; };
  const remember = cr => { const n = cr.size || 1; pairs(cr.matches, n).forEach(([k, w]) => met[k] = (met[k] || 0) + w);
    const inn = cr.matches.flatMap(m => [...m.a, ...m.b]); cupPlayers().forEach(i => { if (!inn.includes(i)) sat[i] = (sat[i] || 0) + 1; }); };
  cup.rounds.forEach(cr => { if (cr.result || (onlyEmpty && cr.matches.length)) remember(cr); });
  cup.rounds.forEach(cr => {
    if (cr.result || (onlyEmpty && cr.matches.length)) return;
    const n = cr.size || 1; let best = [], cost = Infinity;
    for (let t = 0; t < 500 && cost > 0; t++) {
      const [A, B] = [1, 2].map(s => shuffle(cupPlayers().filter(i => cupSideOf(i, s)))), k = Math.floor(Math.min(A.length, B.length) / n), ms = [];
      for (let j = 0; j < k; j++) ms.push({ a: A.slice(j * n, j * n + n), b: B.slice(j * n, j * n + n) });
      const inn = ms.flatMap(m => [...m.a, ...m.b]);
      const c2 = sum(pairs(ms, n).map(([kk, w]) => (met[kk] || 0) * w)) + sum(cupPlayers().filter(i => !inn.includes(i)).map(i => (sat[i] || 0) * 6));
      if (c2 < cost) { cost = c2; best = ms; }
    }
    cr.matches = best; remember(cr);
  });
}
function cupAutoPair(k) {
  const cup = S.cup, cr = cup.rounds[k], n = cr.size || 1, h = i => playingHcp(i);
  const [A, B] = [1, 2].map(t => cupPlayers().filter(i => cupSideOf(i, t)).sort((x, y) => h(x) - h(y)));
  cr.matches = [];
  for (let j = 0; j + n <= Math.min(A.length, B.length); j += n) cr.matches.push({ a: A.slice(j, j + n), b: B.slice(j, j + n) });
}
function cupPairingsCard() {
  const cup = S.cup, nx = cupNext(), [n1, n2] = cup.names;
  if (nx < 0) return `<section class="card"><h2>All Rounds Played</h2><p class="hint">The ${esc(cup.name)} is over.</p><button data-act="cupNew">Start a New Cup</button></section>`;
  if (cup.rounds.some(x => !x.result && !x.matches.length)) cupPairAll(true);
  const dt = R().tees[R().teeIdx] || R().tees[0];
  const roundBox = (cr, k) => {
    const F = CUP_FORMATS[cr.fmt], n = cr.size || 1, title = `<h3 style="margin:0">Round ${k + 1} · ${F.name}${F.pts ? (n === 2 ? ' (pairs)' : ' (singles)') : ''}</h3>`;
    if (cr.result) return `<div class="game cupround done">${title}<p class="hint">${esc(n1)} ${ptsTxt(cr.result.a)} – ${ptsTxt(cr.result.b)} ${esc(n2)}${cr.result.course ? ' · ' + esc(cr.result.course) : ''}</p>
      <ul class="live">${(cr.result.lines || []).map(l => `<li>${esc(l)}</li>`).join('')}</ul></div>`;
    const used = cr.matches.flatMap(m => [...m.a, ...m.b]), out = cupPlayers().filter(i => !used.includes(i)), dup = used.filter((i, j) => i && used.indexOf(i) !== j);
    const pick = (j, sd, slot, t) => `<select data-cupm="${j}" data-r="${k}" data-side="${sd}" data-slot="${slot}" aria-label="Match ${j + 1} ${sd === 'a' ? n1 : n2} player ${slot + 1}"><option value="">–</option>${cupPlayers().filter(i => cupSideOf(i, t)).map(i =>
      `<option value="${i}" ${cr.matches[j][sd][slot] === i ? 'selected' : ''}>${esc(P(i).name)}</option>`).join('')}</select>`;
    const per = n === 2 ? 1 : 2;
    return `<div class="game cupround ${k === nx ? 'nextr' : ''}">${title}<p class="hint" style="margin:2px 0 6px">${k === nx ? 'Up next · ' : ''}win ${ptsTxt(cr.win)}, halve ${ptsTxt(cr.halve)}</p>
      ${cr.matches.map((m, j) => `${j % per === 0 ? `<div class="hint grp">Group ${Math.floor(j / per) + 1}</div>` : ''}<div class="match">
        <div class="mside"><span class="tdot t1"></span>${Array.from({ length: n }, (_, sl) => pick(j, 'a', sl, 1)).join('')}</div><span class="vs">v</span>
        <div class="mside"><span class="tdot t2"></span>${Array.from({ length: n }, (_, sl) => pick(j, 'b', sl, 2)).join('')}</div>
        <button class="ghost" data-act="cupDelMatch" data-r="${k}" data-v="${j}" aria-label="Remove match ${j + 1}">✕</button></div>`).join('')}
      <div class="row" style="margin-top:6px"><button class="ghost" data-act="cupAddMatch" data-r="${k}">+ Add Match</button></div>
      ${out.length ? `<p class="hint">Sitting out: ${out.map(i => esc(P(i).name)).join(', ')}</p>` : ''}
      ${dup.length ? `<p class="warn">${[...new Set(dup)].map(i => esc(P(i).name)).join(', ')} ${new Set(dup).size > 1 ? 'are' : 'is'} in more than one match.</p>` : ''}</div>`;
  };
  const crN = cup.rounds[nx], nN = crN.size || 1, dupN = (() => { const u = crN.matches.flatMap(m => [...m.a, ...m.b]).filter(Boolean); return u.some((i, j) => u.indexOf(i) !== j); })();
  const ready = crN.matches.filter(m => m.a.filter(Boolean).length === nN && m.b.filter(Boolean).length === nN).length;
  return `<section class="card"><div class="row"><h2 style="margin:0">Pairings</h2><button class="pri end" data-act="cupShuffle">🔀 Shuffle All Rounds</button></div>
    ${cup.rounds.map(roundBox).join('')}</section>
  <section class="card startbar">
    <div style="flex:1 1 200px"><b>${esc(R().courseName)} · ${esc(dt.name)}</b>
      <div class="hint" style="margin:2px 0 0">Round ${nx + 1} of ${cup.rounds.length} · ${ready} match${ready === 1 ? '' : 'es'} ready</div></div>
    <button class="pri" data-act="cupStart" ${dupN || !ready ? 'disabled' : ''}>Start Round ${nx + 1} →</button>
  </section>`;
}
// Turn a Cup round into a normal round: players, teams, groups and one "cup" game
function startCupRound() {
  const cup = S.cup, k = cupNext(), cr = cup.rounds[k], F = CUP_FORMATS[cr.fmt], n = cr.size || 1, r = R();
  const ms = cr.matches.map(m => ({ a: m.a.filter(Boolean), b: m.b.filter(Boolean) })).filter(m => m.a.length === n && m.b.length === n);
  if (!ms.length) { alert('Add at least one full match first.'); return false; }
  const players = [...new Set(ms.flatMap(m => [...m.a, ...m.b]))], per = n === 2 ? 1 : 2;
  r.playing = players; r.scores = {}; players.forEach(i => r.scores[i] = HOLES.map(() => null));
  r.teamMode = 'teams'; r.teamN = 2; r.team = Object.fromEntries(players.map(i => [i, cup.side[i]]));
  r.groupN = Math.ceil(ms.length / per); r.group = {}; ms.forEach((m, j) => [...m.a, ...m.b].forEach(i => r.group[i] = Math.floor(j / per) + 1));
  r.silent = F.one ? ms.flatMap(m => [...m.a.slice(1), ...m.b.slice(1)]) : [];
  r.alias = F.one ? Object.fromEntries(ms.flatMap(m => [m.a, m.b]).map(sd => [sd[0], sd.map(i => short(P(i).name)).join(' & ')])) : {};
  r.allowance = 100; r.offLow = false; r.wolf = {}; r.picks = {}; r.hole = 0;
  r.games = [{ id: uid(), type: 'cup', stake: 0, opts: { fmt: cr.fmt, size: n, win: cr.win, halve: cr.halve, allow: cr.allow, matches: ms,
    names: cup.names, prior: cupPoints(k), cupName: cup.name, label: `Round ${k + 1} of ${cup.rounds.length}` } }];
  r.cup = { id: cup.id, idx: k }; r.format = r.groupN > 1 ? 'multi' : 'four'; r.started = true; cup.status = 'live'; viewGroup = null;
  return true;
}
// Record a finished Cup round, then put the round back into Cup setup
function endCupRound(record) {
  const r = R(), cup = S.cup;
  if (record && cup && r.cup && cup.id === r.cup.id) {
    const res = runAll(makeCtx()).results.find(x => x.g.type === 'cup');
    if (res && !res.bad) cup.rounds[r.cup.idx].result = { a: res.cupPts.a, b: res.cupPts.b, avail: res.g.opts.matches.length * res.g.opts.win, lines: res.log, date: today(), course: r.courseName };
    if (cupNext() < 0) cup.status = 'done';
  }
  r.silent = []; r.alias = {}; r.cup = null; r.games = []; r.event = 'cup'; r.allowance = 100;
  if (cup) { r.playing = cupPlayers(); r.playing.forEach(i => r.scores[i] ||= HOLES.map(() => null)); }
  setupStep = cup && cupNext() >= 0 ? 'pairings' : 'cup';
}
// Fair teams: snake draft by handicap index, then swap players while it brings the teams' combined index closer
function balanceTeams(ids, N) {
  const idx = i => +(P(i)?.index ?? 18) || 0, t = {};
  if (N === 2 && ids.length >= 2 && ids.length <= 16) {   // two teams: check every split and keep the closest
    const n = ids.length, half = Math.floor(n / 2), v = ids.map(idx), total = sum(v); let best = null, gap = Infinity;
    const pick = (start, left, chosen, s) => {
      if (!left) { const g = Math.abs(total - 2 * s); if (g < gap - 1e-9) { gap = g; best = [...chosen]; } return; }
      for (let k = start; k <= n - left; k++) { if (!chosen.length && k > 0) break; chosen.push(k); pick(k + 1, left - 1, chosen, s + v[k]); chosen.pop(); }
    };
    pick(0, half, [], 0);
    ids.forEach((i, k) => t[i] = best.includes(k) ? 1 : 2);
    return t;
  }
  [...ids].sort((a, b) => idx(a) - idx(b)).forEach((i, k) => { const rd = Math.floor(k / N), pos = k % N; t[i] = (rd % 2 ? N - 1 - pos : pos) + 1; });
  const spread = () => { const s = Array(N).fill(0); ids.forEach(i => s[t[i] - 1] += idx(i)); return Math.max(...s) - Math.min(...s); };
  for (let guard = 0; guard < 300; guard++) {
    const cur = spread(); let better = false;
    search: for (const x of ids) for (const y of ids) {
      if (t[x] >= t[y]) continue;
      [t[x], t[y]] = [t[y], t[x]];
      if (spread() < cur - 1e-9) { better = true; break search; }
      [t[x], t[y]] = [t[y], t[x]];
    }
    if (!better) break;
  }
  return t;
}
function autoTeams() { const r = R(); r.team = balanceTeams(makeCtx().ids, r.teamN || 2); r.teamsManual = false; }
const shuffle = a => { const x = [...a]; for (let i = x.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [x[i], x[j]] = [x[j], x[i]]; } return x; };
// Random groups of even size; with teams, each team is spread across the groups
function shuffleGroups() {
  const r = R(), c = makeCtx(), G = r.groupN || 2, size = Array(G).fill(0); r.group = {};
  const order = r.teamMode === 'teams' ? teamsOf(c.ids).flatMap(t => shuffle(t)) : shuffle(c.ids);
  const start = Math.floor(Math.random() * G);
  order.forEach(i => { const min = Math.min(...size); let g = start; while (size[g] !== min) g = (g + 1) % G; r.group[i] = g + 1; size[g]++; });
}
// Spread players over groups; with teams, each team's players are spread out so groups mix teams evenly
function autoGroups() { shuffleGroups(); }
// After the format, teams or groups change: a game that no longer fits everyone moves into the first group it fits
function fixGames() {
  const c = makeCtx();
  R().games.forEach(g => { if (!GAMES[g.type] || !gameNeed(g, gameCtx(c, g))) return;
    if ((g.who || []).length && !isMulti()) { g.who = []; if (!gameNeed(g, c)) return; }
    const w = defaultWho(g.type); if (w.length) { const t = { ...g, who: w }; if (!gameNeed(t, gameCtx(c, t))) g.who = w; } });
}
// A player added mid-setup goes to the smallest team and group
function placeNew(id) {
  if (R().event === 'cup' && S.cup) { const n = t => Object.values(S.cup.side).filter(v => v === t).length; S.cup.side[id] ||= n(1) <= n(2) ? 1 : 2; return; }
  const r = R(), ids = makeCtx().ids.filter(i => i !== id), small = (n, of) => Array.from({ length: n }, (_, k) => k + 1).sort((a, b) => ids.filter(i => of(i) === a).length - ids.filter(i => of(i) === b).length)[0];
  if (r.teamMode === 'teams') (r.team ||= {})[id] = small(r.teamN || 2, teamOf);
  if (isMulti()) (r.group ||= {})[id] = small(r.groupN || 2, groupOf);
}
// After a round ends the next one starts fresh: just you playing, no teams or groups, and people who joined
// through an invite link as guests are removed (friends and your regular players stay in your list, unchecked)
const isLinkGuest = p => !p.friendId && (p.guest || /^j[0-9a-f]{8}$/.test(p.id));
function freshAfterRound() {
  const r = R();
  if (!r.cup && !S.sample && r.playing.length >= 2 && !r.noCourse) S.lastSetup = cleanRound({ noCourse: false, leagueId: r.leagueId || null, format: r.format });   // for Play Again
  if (!r.cup) { r.noCourse = true; r.drafting = false; }   // the next round starts from Play's start screen with no course picked
  if (r.cup || S.sample) return;
  S.players = S.players.filter(p => !isLinkGuest(p) || p.id === S.meId);
  r.playing = P(S.meId) ? [S.meId] : r.playing.filter(P).slice(0, 1);
  r.team = {}; r.group = {}; r.teamsManual = false; r.joinSeen = []; r.outs = []; r.sched = null; r.planId = null;
  r.games.forEach(g => { g.who = []; });
  Object.keys(r.scores).forEach(i => { if (!r.playing.includes(i)) delete r.scores[i]; });
}
function finishRoundNow() {
  const r = R(), wasCup = !!r.cup;
  S.lastSummary = { date: today(), state: JSON.parse(JSON.stringify({ players: S.players.filter(p => r.playing.includes(p.id)), round: r })) }; summary.kind = 'local'; payQ = null;
  const lid = r.liveId; closeLive('finished'); const entry = archiveRound(lid); if (entry) S.lastSummary.entryId = entry.id; if (wasCup) endCupRound(true);
  r.scores = {}; r.wolf = {}; r.picks = {}; r.hole = 0; r.started = false; r.rid = null; editing = false; if (!wasCup) { setupStep = 'players'; freshAfterRound(); } location.hash = '#summary';
}
function valid(s) { s = migrate(s); return s && s.v === 2 && Array.isArray(s.players) && s.round && Array.isArray(s.round.tees) && Array.isArray(s.history) ? s : null; }
let lsOk = true, saveTimer;
function loadLocal() { try { const t = localStorage.getItem(KEY) ?? localStorage.getItem(OLD_KEY); return t ? valid(JSON.parse(t)) : null; } catch (e) { lsOk = false; return null; } }
function saveLocal() { try { localStorage.setItem(KEY, JSON.stringify(S)); localStorage.removeItem(OLD_KEY); } catch (e) { lsOk = false; } }
const localLabel = () => lsOk ? 'Saved on this device' : 'Not saved: changes reset on reload';
function save() { clearTimeout(saveTimer); pill('Saving…'); saveTimer = setTimeout(writeNow, 700); }
function writeNow() {
  saveLocal();
  if (cloud.user) { pushUp(); publishLive(); } else pill(localLabel());
}

