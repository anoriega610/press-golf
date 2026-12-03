// Strokes · Feed, notifications, live rounds and shared scoring
// Part of the app script, loaded in order by index.html (all files share one scope).
/* ---------- Feed, notifications and live rounds ---------- */
const REACTS = [['fire', '🔥'], ['clap', '👏'], ['laugh', '😂'], ['flag', '⛳'], ['money', '💸']];
async function loadFeed(uid) {
  const [nt, ps, mem] = await Promise.all([
    cloud.sb.from('notifications').select('*').order('created_at', { ascending: false }).limit(40),
    cloud.sb.from('posts').select('*').order('created_at', { ascending: false }).limit(30),
    cloud.sb.from('round_members').select('round_id, status').eq('user_id', uid)]);
  const err = nt.error || ps.error || mem.error;
  if (err) { social.feedMissing = tableMissing(err); if (!social.feedMissing) console.error(err); return; }
  social.feedMissing = false;
  social.notes = nt.data || []; social.posts = ps.data || [];
  const pids = social.posts.map(p => p.id);
  if (pids.length) {
    const [cm, rx] = await Promise.all([
      cloud.sb.from('comments').select('*').in('post_id', pids).order('created_at', { ascending: true }),
      cloud.sb.from('reactions').select('post_id, user_id, kind').in('post_id', pids)]);
    social.comments = cm.data || []; social.reactions = rx.data || [];
  } else { social.comments = []; social.reactions = []; }
  const rids = (mem.data || []).filter(x => x.status !== 'declined').map(x => x.round_id);
  if (rids.length) {
    const lr = await cloud.sb.from('live_rounds').select('id, host, course, status, updated_at').in('id', rids);
    social.live = (lr.data || []).map(l => ({ ...l, my: (mem.data.find(x => x.round_id === l.id) || {}).status }));
  } else social.live = [];
  await loadMembers();
}
async function loadMembers() {
  if (!R().liveId) { social.members = []; return; }
  const rm = await cloud.sb.from('round_members').select('user_id, status').eq('round_id', R().liveId);
  social.members = rm.data || [];
}
const nameOf = id => id === cloud.user?.id ? (prof().name || 'You') : (social.friends.find(f => f.id === id)?.display_name || null);
const unreadCount = () => social.notes.filter(n => !n.read).length + social.incoming.length;
async function markNotesRead() {
  if (!cloud.user || !social.notes.some(n => !n.read)) return;
  social.notes.forEach(n => n.read = true);
  await cloud.sb.from('notifications').update({ read: true }).eq('user_id', cloud.user.id).eq('read', false);
}

// Hosting a live round: friends you add get an invite and can follow along
function liveState() {
  const r = R();
  r.playing.forEach(i => r.scores[i] ||= HOLES.map(() => null));   // the server only takes scores for players it has a row for
  return { v: 2, host: prof().name || P(S.meId)?.name || 'Host', hostId: S.meId,
    players: S.players.filter(p => r.playing.includes(p.id)).map(({ id, name, index, venmo, friendId }) => ({ id, name, index, venmo, friendId })),
    round: JSON.parse(JSON.stringify(r)) };
}
let liveCreating = null;
async function ensureLive() {
  if (R().liveId) return R().liveId;
  if (liveCreating) return liveCreating;
  liveCreating = (async () => {
    const { data, error } = await cloud.sb.from('live_rounds').insert({ host: cloud.user.id, course: R().courseName, state: liveState() }).select('*').single();
    if (error) throw error;
    R().liveId = data.id; R().shareCode = data.share_code || null;
    R().codes = { view: data.share_code, score: data.score_code, edit: data.edit_code, join: data.join_code };
    S.liveSync = { id: data.id, rev: data.setup_rev || 0 };
    S.updatedAt = Date.now(); saveLocal(); save();
    rtRounds();
    return data.id;
  })();
  try { return await liveCreating; } finally { liveCreating = null; }
}
async function inviteFriends(ids) {
  if (!cloud.user || !ids.length) return;
  try {
    const rid = await ensureLive();
    for (const fid of ids) {
      if (social.members.some(m => m.user_id === fid)) continue;
      const { error } = await cloud.sb.from('round_members').insert({ round_id: rid, user_id: fid });
      if (error && error.code !== '23505') console.error(error);
    }
    await loadMembers(); render();
  } catch (e) { console.error('Invite failed', e); }
}
const friendIdsInRound = () => S.players.filter(p => p.friendId && R().playing.includes(p.id)).map(p => p.friendId);
let liveTimer;
function publishLive() {
  if (!cloud.user || !R().liveId) return;
  clearTimeout(liveTimer);
  liveTimer = setTimeout(async () => {
    const id = R().liveId; if (!id) return;
    if (S.liveSync?.id !== id || !R().codes?.edit) await pullHostRound();   // first time on this device
    if (R().liveId !== id) return;
    const { data, error } = await cloud.sb.rpc('round_publish', { rid: id, new_state: liveState(), base_rev: S.liveSync?.rev ?? 0 });
    if (error) return console.error(error);
    if (data === -1) return pullHostRound();                  // an editor changed the setup first: take theirs
    if (data !== S.liveSync.rev) { S.liveSync.rev = data; saveLocal(); ping(id); }
    retryCells(hostSync, R().codes?.edit);
  }, 400);
}
async function closeLive(status) {
  const id = R().liveId; if (!cloud.user || !id) return;
  const state = liveState();
  R().liveId = null; R().shareCode = null; R().codes = null; social.members = []; hostSync.pend = {};
  await cloud.sb.from('live_rounds').update({ state, status, updated_at: new Date().toISOString() }).eq('id', id);
  ping(id); rtRounds();   // tell everyone watching, then stop listening
}
// Post a finished round to friends
async function createPost(entry) {
  if (!cloud.user || S.shareRounds === false) return;
  const me = entry.players.find(p => p.id === S.meId);
  const summary = { holes: entry.holes, games: entry.games, players: entry.players.map(p => ({ name: p.name, gross: p.gross, money: p.money, birdies: p.birdies ?? null, net: p.net ?? null, me: p.id === S.meId })) };
  const { data, error } = await cloud.sb.from('posts').insert({ user_id: cloud.user.id, played_on: entry.date, course: entry.course, score: me ? me.gross : null, summary }).select('id').maybeSingle();
  if (error) console.error(error); else { const e = (S.rounds || []).find(x => x.id === entry.id); if (e && data?.id) { e.postId = data.id; S.updatedAt = Date.now(); save(); } loadSocial(); }
}
async function feedAction(kind, a, b) {
  const uid = cloud.user?.id; if (!uid) return;
  try {
    if (kind === 'react') {
      const mine = social.reactions.find(x => x.post_id === a && x.user_id === uid && x.kind === b);
      if (mine) { social.reactions = social.reactions.filter(x => x !== mine); render(); await cloud.sb.from('reactions').delete().eq('post_id', a).eq('user_id', uid).eq('kind', b); }
      else { social.reactions.push({ post_id: a, user_id: uid, kind: b }); render(); await cloud.sb.from('reactions').insert({ post_id: a, user_id: uid, kind: b }); }
      return;
    }
    if (kind === 'comment') {
      const input = document.querySelector(`[data-cinput="${CSS.escape(a)}"]`), body = (input?.value || '').trim().slice(0, 500);
      if (!body) return;
      const { error } = await cloud.sb.from('comments').insert({ post_id: a, user_id: uid, body }); if (error) throw error;
    }
    if (kind === 'delComment') { await cloud.sb.from('comments').delete().eq('id', a); }
    if (kind === 'delPost') { await cloud.sb.from('posts').delete().eq('id', a); }
    if (kind === 'join' || kind === 'decline') {
      const { error } = await cloud.sb.from('round_members').update({ status: kind === 'join' ? 'joined' : 'declined' }).eq('round_id', a).eq('user_id', uid);
      if (error) throw error;
      if (kind === 'join') { await loadSocial(); return openLive(a); }
    }
    await loadSocial();
  } catch (e) { console.error(e); social.msg = e.message || 'Something went wrong.'; render(); }
}

// Watching a live round: a friend's (you're a member) or anyone's through its share link
const live = { id: null, code: null, data: null, at: 0, mode: 'card', err: '', joining: false };
function openLive(id) { shared.hole = null; shared.pend = {}; live.id = id; live.code = null; live.data = null; live.mode = 'card'; live.err = ''; location.hash = '#live'; fetchLive(); }
async function fetchLive() {
  if (!cloud.sb) return;
  let data, error;
  if (live.code) {   // share link: works without an account
    ({ data, error } = await cloud.sb.rpc('round_by_code', { code: live.code }));
    data = Array.isArray(data) ? data[0] : data;
    if (data) {
      live.id = data.id; shared.role = data.role || 'view';
      if (shared.setupPending) return;             // your setup change is still on its way up
      shared.rev = data.setup_rev || 0;
      const r = data.state?.round;
      if (r) { r.scores ||= {}; overlayPending(shared, r); if (shared.hole != null) r.hole = shared.hole; }
    }
  } else {
    if (!live.id || !cloud.user) return;
    ({ data, error } = await cloud.sb.from('live_rounds').select('*').eq('id', live.id).maybeSingle());
  }
  if (error || !data) { live.err = error ? 'Couldn\'t load this round. ' + (error.message || '') : 'This round link isn\'t valid anymore.'; }
  else { live.data = data; live.at = Date.now(); live.err = ''; }
  // Ticked "Allowed to edit scores" by the host? Get this round's scoring link and switch to scoring
  if (data && cloud.user && data.status === 'live' && !['score', 'edit'].includes(shared.role) && !live.edAsk) {
    const st = data.state || {}, me = (st.players || []).find(p => p.friendId === cloud.user.id);
    if (me && (st.round?.editors || []).includes(me.id)) {
      live.edAsk = true;
      const { data: code } = await cloud.sb.rpc('round_editor_code', { rid: data.id });
      live.edAsk = false;
      if (code) { live.code = code; shared.role = 'score'; shared.mode = 'enter'; return fetchLive(); }
    }
  }
  if (route() === 'live') bgRender();
}

/* ---------- Shared rounds: score-keepers and editors working on someone else's round ----------
   Scores go up one cell at a time (round_score), so people entering at once never overwrite each other.
   Setup (players, games, course) goes up whole with a version number (setup_rev); a stale copy is refused. */
const shared = { role: 'view', rev: 0, pend: {}, chain: Promise.resolve(), setupPending: 0, hole: null, mode: 'enter', editing: false, msg: '' };
const hostSync = { pend: {} };            // the host's own score cells still on their way up
let inShared = null;                      // 'score' or 'edit' while drawing or changing someone else's round
const sharedRole = () => live.code && live.data && live.data.status === 'live' && live.data.state?.round?.started && ['score', 'edit'].includes(shared.role) ? shared.role : 'view';
function withShared(fn) {
  if (inShared) return fn();             // already drawing the shared round
  const saved = S, se = editing, sm = roundMode, si = inShared, st = live.data.state;
  S = { ...saved, players: st.players, round: st.round, myCourses: [], sample: false, meId: st.players.find(p => p.friendId && p.friendId === cloud.user?.id)?.id || '-' };
  editing = shared.editing; roundMode = shared.mode; inShared = sharedRole();
  try { return fn(); }
  finally { shared.editing = editing; shared.mode = roundMode; S = saved; editing = se; roundMode = sm; inShared = si; }
}
const setupPart = st => { const c = JSON.parse(JSON.stringify(st)); ['scores', 'wolf', 'picks', 'hole', 'liveId', 'shareCode', 'codes'].forEach(k => delete c.round[k]); return JSON.stringify(c); };
const cellsOf = r => JSON.parse(JSON.stringify({ scores: r.scores || {}, wolf: r.wolf || {}, picks: r.picks || {} }));
const SCORE_ACTS = new Set(['sc', 'scPar', 'go', 'catchUpOpen', 'catchUpClose', 'catchUpSave', 'catchUpPar', 'wolf', 'bbb', 'grp', 'rmode', 'liveMode', 'venmo', 'joinByCode', 'joinAfterSignup', 'liveSummary', 'sharedDismiss']);
const HOST_ONLY = new Set(['finishRound', 'discardRound', 'newRound', 'startRound', 'shareLink', 'searchCourse', 'pickRemote', 'addFriend', 'frToRound', 'saveCourse', 'forgetCourse', 'postRound', 'copy']);
// Every click and change goes through here: normal on your own round, redirected on a shared one
function sharedWrap(e, fn) {
  const role = route() === 'live' ? sharedRole() : 'view';
  if (role === 'view') {                  // your own round: send score cells up if it's live
    const b = e.type === 'click' ? e.target.closest('[data-act]') : null;
    if (!b || !['sc', 'scPar', 'go', 'wolf', 'bbb', 'catchUpSave', 'catchUpPar'].includes(b.dataset.act) || !R().liveId || !cloud.user) return fn(e);   // 'go' can keep par for everyone
    const before = cellsOf(R()); fn(e); sendCells(hostSync, before, R(), () => R().codes?.edit, R().liveId); return;
  }
  if (!e.target.closest('#view')) return fn(e);   // header and tabs still act on your own data
  if (e.type === 'click') {
    const b = e.target.closest('[data-act]'); if (!b) return;
    const act = b.dataset.act;
    if (act === 'sharedDismiss') { shared.msg = ''; return render(); }
    if (HOST_ONLY.has(act) || (role === 'score' && !SCORE_ACTS.has(act))) { shared.msg = role === 'score' ? 'This link can enter scores. Only the host or an editor can change the setup.' : 'Only the host can do that.'; return render(); }
  } else {
    const d = e.target.dataset;
    if (role === 'score' || d.me || d.share) return;
  }
  const st = live.data.state, before = cellsOf(st.round), setup = setupPart(st);
  withShared(() => fn(e));
  shared.hole = st.round.hole;
  sendCells(shared, before, st.round, () => live.code, live.id);
  if (role === 'edit' && setupPart(st) !== setup) sendSetup();
}
// Compare score cells and wolf picks before/after a change and send the ones that moved
function sendCells(ctx, before, r, code, id) {
  for (const pid of Object.keys(r.scores || {})) { const a = r.scores[pid] || [], o = before.scores[pid]; if (!o) continue;
    HOLES.forEach(h => { if ((a[h] ?? null) !== (o[h] ?? null)) sendCell(ctx, code, id, 's', pid, h, a[h] ?? null); }); }
  const w = r.wolf || {}, ow = before.wolf;
  HOLES.forEach(h => { if ((w[h] ?? null) !== (ow[h] ?? null)) sendCell(ctx, code, id, 'w', null, h, w[h] ?? null); });
  const pk = r.picks || {}, opk = before.picks || {};
  new Set([...Object.keys(pk), ...Object.keys(opk)]).forEach(k => { if ((pk[k] ?? null) !== (opk[k] ?? null)) sendCell(ctx, code, id, 'p', k, null, pk[k] ?? null); });
}
async function sendCell(ctx, code, id, kind, pid, h, v) {
  const k = kind === 's' ? pid + '|' + h : kind === 'p' ? 'p|' + pid : 'w|' + h;
  ctx.pend[k] = { kind, pid, h, v };
  let c = code();
  if (!c && ctx === hostSync) { await pullHostRound(); c = code(); }
  if (!c) return;
  const { error } = kind === 's' ? await cloud.sb.rpc('round_score', { code: c, pid, hole: h, val: v })
                  : kind === 'p' ? await cloud.sb.rpc('round_pick', { code: c, k: pid, pick: v })
                                 : await cloud.sb.rpc('round_wolf', { code: c, hole: h, pick: v });
  if (ctx.pend[k] && ctx.pend[k].v === v && !error) delete ctx.pend[k];
  if (error) { console.error(error); if (ctx === shared) { delete ctx.pend[k]; shared.msg = "Couldn't save that: " + error.message; fetchLive(); } return; }
  ping(id);
}
function retryCells(ctx, c) {
  if (!c) return;
  Object.values(ctx.pend).forEach(p => sendCell(ctx, () => c, R().liveId, p.kind, p.pid, p.h, p.v));
}
// Put cells that are still on their way up back on top of a fresh copy from the server
function overlayPending(ctx, r) {
  Object.values(ctx.pend).forEach(p => {
    if (p.kind === 's') { (r.scores[p.pid] ||= HOLES.map(() => null))[p.h] = p.v; }
    else if (p.kind === 'p') { r.picks ||= {}; if (p.v == null) delete r.picks[p.pid]; else r.picks[p.pid] = p.v; }
    else { r.wolf ||= {}; if (p.v == null) delete r.wolf[p.h]; else r.wolf[p.h] = p.v; }
  });
}
function sendSetup() {
  shared.setupPending++;
  shared.chain = shared.chain.then(async () => {
    const { data, error } = await cloud.sb.rpc('round_setup', { code: live.code, new_state: live.data.state, base_rev: shared.rev });
    shared.setupPending--;
    if (error) shared.msg = "Couldn't save that change: " + error.message;
    else if (data === -1) shared.msg = 'Someone changed the setup at the same time, so you\'re seeing the latest. Make your change again if it\'s missing.';
    else { shared.rev = data; ping(live.id); }
    if (!shared.setupPending) await fetchLive();
  });
}
// The host's app taking in what score-keepers and editors did
async function pullHostRound() {
  const id = R().liveId; if (!cloud.user || !id) return;
  const { data, error } = await cloud.sb.from('live_rounds').select('state, setup_rev, share_code, score_code, edit_code, join_code').eq('id', id).maybeSingle();
  if (error || !data || R().liveId !== id) return;
  const r = R(), rs = data.state?.round || {}, before = JSON.stringify([S.players, r]);
  r.codes = { view: data.share_code, score: data.score_code, edit: data.edit_code, join: data.join_code };
  const known = S.liveSync?.id === id ? S.liveSync.rev : -1;
  if (data.setup_rev > known && rs.pars) {   // an editor changed players, games or the course
    const keep = { scores: r.scores, wolf: r.wolf, picks: r.picks, hole: r.hole, liveId: r.liveId, shareCode: r.shareCode, codes: r.codes, started: r.started };
    Object.keys(r).forEach(k => delete r[k]); Object.assign(r, JSON.parse(JSON.stringify(rs)), keep);
    for (const p of data.state.players || []) { const mine = P(p.id);
      if (mine) { if (p.id !== S.meId) Object.assign(mine, { name: p.name, index: p.index, venmo: p.venmo }); } else S.players.push({ ...p }); }
  }
  S.liveSync = { id, rev: Math.max(data.setup_rev, known) };
  for (const pid of Object.keys(rs.scores || {})) { const a = r.scores[pid] ||= HOLES.map(() => null);
    HOLES.forEach(h => { if (!hostSync.pend[pid + '|' + h]) a[h] = rs.scores[pid][h] ?? null; }); }
  const w = {}; Object.entries(rs.wolf || {}).forEach(([h, v]) => w[h] = v); r.wolf = w;
  r.picks = { ...(rs.picks || {}) };
  overlayPending(hostSync, r);
  r.outs = data.state?.outs || [];
  r.votes = data.state?.votes || {};
  // People who added themselves with the invite link
  for (const j of data.state?.joins || []) {
    if ((r.joinSeen ||= []).includes(j.id)) continue;
    r.joinSeen.push(j.id);
    const standIn = j.claims && S.players.find(p => p.id === j.claims && !p.friendId && p.id !== S.meId);
    if (standIn) {   // they took over a stand-in: keep the spot and its scores, use their details
      Object.assign(standIn, { name: j.name || standIn.name, index: j.index ?? standIn.index, venmo: j.venmo || standIn.venmo, ghin: j.ghin || standIn.ghin, friendId: j.friendId || undefined, guest: !j.friendId || undefined });
      if (!r.playing.includes(standIn.id)) { r.playing.push(standIn.id); r.scores[standIn.id] ||= HOLES.map(() => null); }
      continue;
    }
    if (j.friendId && S.players.some(p => p.friendId === j.friendId)) { const p = S.players.find(x => x.friendId === j.friendId); if (!r.playing.includes(p.id)) { r.playing.push(p.id); r.scores[p.id] ||= HOLES.map(() => null); placeNew(p.id); } continue; }
    S.players.push({ id: j.id, name: j.name, index: j.index ?? 18, venmo: j.venmo || '', ghin: j.ghin || undefined, friendId: j.friendId || undefined, guest: !j.friendId || undefined });
    r.playing.push(j.id); r.scores[j.id] = HOLES.map(() => null); placeNew(j.id);
  }
  if (JSON.stringify([S.players, r]) !== before) { S.updatedAt = Date.now(); saveLocal(); if (cloud.user) pushUp(); if (['round', 'home', 'results'].includes(route())) bgRender(); }
}

