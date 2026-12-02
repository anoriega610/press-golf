// Strokes · Instant updates, GHIN, sign-in forms and bot protection
// Part of the app script, loaded in order by index.html (all files share one scope).
/* ---------- Instant updates (Supabase Realtime) ----------
   Your notifications, friends and invites arrive the moment they happen.
   Rounds use a "something changed" signal on a channel; everyone watching reloads it right away. */
const rt = { me: null, meId: null, rounds: {}, timers: {} };
function rtMe() {
  if (!cloud.sb?.channel) return;
  const uid = cloud.user?.id || null;
  if (rt.meId === uid) return;
  if (rt.me) { cloud.sb.removeChannel(rt.me); rt.me = null; }
  rt.meId = uid; if (!uid) return;
  const kick = () => { clearTimeout(rt.timers.me); rt.timers.me = setTimeout(() => { cloud.lastPull = Date.now(); loadSocial(); }, 250); };
  rt.me = cloud.sb.channel('me-' + uid)
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'notifications', filter: `user_id=eq.${uid}` }, kick)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'friendships' }, kick)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'round_members', filter: `user_id=eq.${uid}` }, kick)
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'league_scores' }, () => { clearTimeout(rt.timers.lg); rt.timers.lg = setTimeout(refreshLeagues, 400); })
    .subscribe();
}
function rtRounds() {
  if (!cloud.sb?.channel) return;
  const want = new Set();
  if (cloud.user && R()?.liveId) want.add(R().liveId);
  if (cloud.user) plans().forEach(p => { if (p.round?.liveId && p.id !== R().planId) want.add(p.round.liveId); });
  if (route() === 'live' && live.id && live.data?.status !== 'finished') want.add(live.id);
  for (const id of Object.keys(rt.rounds)) if (!want.has(id)) { cloud.sb.removeChannel(rt.rounds[id]); delete rt.rounds[id]; }
  for (const id of want) if (!rt.rounds[id])
    rt.rounds[id] = cloud.sb.channel('round-' + id, { config: { broadcast: { self: false } } })
      .on('broadcast', { event: 'changed' }, () => roundChanged(id)).subscribe();
}
function roundChanged(id) {
  clearTimeout(rt.timers[id]);
  rt.timers[id] = setTimeout(() => { if (R().liveId === id) pullHostRound(); else if (plans().some(p => p.round?.liveId === id)) { pullPlans.at = 0; pullPlans(); } if (route() === 'live' && live.id === id) fetchLive(); }, 120);
}
function ping(id) { if (id && rt.rounds[id]) rt.rounds[id].send({ type: 'broadcast', event: 'changed', payload: {} }); }

/* ---------- GHIN ----------
   "Check on GHIN": GHIN's golfer lookup needs their sign-in, so we copy the number and open GHIN.
   Automatic: once the USGA approves Strokes for its GPA program, /api/ghin returns the official
   index and every app open refreshes yours. Until then the server says "not set up" and this stays quiet. */
let ghinNote = '';
async function checkGhin(num) {
  let copied = false;
  try { await navigator.clipboard.writeText(num); copied = true; } catch {}
  window.open('https://www.ghin.com/', '_blank', 'noopener');
  ghinNote = copied ? `GHIN number ${esc(num)} copied. On GHIN, open Golfer Lookup and paste it.` : `On GHIN, open Golfer Lookup and search ${esc(num)}.`;
  render();
}
const ghinSync = { off: false, busy: false };
async function syncGhin() {
  const pf = prof();
  if (ghinSync.off || ghinSync.busy || !pf.ghin || !/^https?:/.test(location.protocol)) return;
  ghinSync.busy = true;
  try {
    const r = await fetch('/api/ghin?ghin=' + encodeURIComponent(pf.ghin));
    const j = await r.json().catch(() => ({}));
    if (r.status === 501 || j.configured === false) { ghinSync.off = true; return; }   // not approved yet
    if (!r.ok || typeof j.index !== 'number') return;
    pf.ghinAt = Date.now();
    if (j.index !== pf.index) {
      pf.index = j.index; pf.updatedAt = Date.now();
      applyProfileToMe(); S.updatedAt = Date.now(); save();
      if (cloud.user) pushProfile();
    } else saveLocal();
    render();
  } catch (e) { console.error(e); }
  finally { ghinSync.busy = false; }
}
function ago(t) {
  const m = Math.round((Date.now() - t) / 60000);
  return m < 2 ? 'just now' : m < 60 ? m + ' minutes ago' : m < 1440 ? Math.round(m / 60) + ' hours ago' : Math.round(m / 1440) + ' days ago';
}

// Share links
//   ?watch=CODE   follow a round's scorecard and games live (no account needed)
//   ?ref=username sign up from a friend's invite and become friends automatically
const links = { ref: null, refName: '' };
const store = { get: k => { try { return localStorage.getItem(k); } catch { return null; } },
  set: (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch {} } };
function readLinks() {
  const q = new URLSearchParams(location.search), watch = (q.get('watch') || q.get('join') || '').trim(), ref = (q.get('ref') || '').trim().replace(/^@/, '').toLowerCase();
  if (ref && /^[a-z0-9_]{3,20}$/.test(ref)) { links.ref = ref; store.set('strokes-ref', ref); cloud.mode = 'signup'; }
  else links.ref = store.get('strokes-ref');
  if (watch) { live.code = watch; live.mode = 'card'; }
  if (q.get('join')) shared.role = 'join';
  const grp = (q.get('group') || '').replace(/[^a-z0-9]/gi, ''), lea = (q.get('league') || '').replace(/[^a-z0-9]/gi, '');
  if (grp) { store.set('strokes-group', grp); cloud.mode = 'signup'; }
  if (lea) { store.set('strokes-league', lea); cloud.mode = 'signup'; }
  if (watch || ref || grp || lea) history.replaceState(null, '', location.pathname + (watch ? '#live' : ref ? '#account' : grp ? '#social' : lea ? '#leagues' : location.hash));
}
const appUrl = () => location.origin + location.pathname.replace(/index\.html$/, '');
async function shareOrCopy(btn, title, text, done) {
  if (navigator.share) { try { await navigator.share({ title, text }); } catch {} return; }
  try { await navigator.clipboard.writeText(text); if (btn) btn.textContent = done || 'Copied ✓'; }
  catch { if (btn) btn.textContent = "Couldn't copy here"; }
}
async function shareInvite(btn) {
  const u = prof().username;
  if (!u) { location.hash = '#account'; return; }
  const url = `${appUrl()}?ref=${encodeURIComponent(u)}`;
  await shareOrCopy(btn, 'Join me on Strokes', `Join me on Strokes, the golf games and side-bets app. Sign up here and we'll be friends automatically: ${url}`, 'Link copied. Paste it in a text');
}
// Make the round's link (if it doesn't have one yet), then open its calendar invite
async function planCalendar(btn) {
  if (!cloud.user) { location.hash = '#account'; return; }
  try { await ensureLive(); if (!R().codes?.view) await pullHostRound(); publishLive(); commit();
    const code = R().codes?.view; if (code) location.href = `${appUrl()}api/ics?c=${encodeURIComponent(code)}&host=1`; }
  catch (e) { console.error(e); if (btn) btn.textContent = "Couldn't make the invite"; }
}
// New codes for every link to this round; the old links stop working right away
const newCode = n => Array.from(crypto.getRandomValues(new Uint8Array(n)), b => 'abcdefghijklmnopqrstuvwxyz0123456789'[b % 36]).join('');
async function resetRoundLinks() {
  const r = R(); if (!r.liveId || !cloud.user) return;
  const okd = await confirmBox({ title: 'Reset this round\'s links?', ok: 'Reset links', danger: false,
    body: '<p>Every link you\'ve sent for this round (invite, viewer, score keeper and editor) stops working right away. Players already in the round stay in.</p><p class="hint" style="margin:0">You\'ll need to send new links to anyone who still needs one.</p>' });
  if (!okd) return;
  const codes = { share_code: newCode(12), score_code: 's' + newCode(13), edit_code: 'e' + newCode(15), join_code: 'j' + newCode(12) };
  const { error } = await cloud.sb.from('live_rounds').update(codes).eq('id', r.liveId);
  if (error) { roundLinkErr = 'Couldn\'t reset the links: ' + error.message; return render(); }
  r.codes = { view: codes.share_code, score: codes.score_code, edit: codes.edit_code, join: codes.join_code }; r.shareCode = codes.share_code;
  roundLinkErr = ''; if (r.planId) stashPlan(); S.updatedAt = Date.now(); save(); render();
}
async function shareRoundLink(btn, kind = 'view') {
  if (!cloud.user) { cloud.msg = 'Sign in to share a live link to your round.'; location.hash = '#account'; return; }
  try {
    const id = await ensureLive();
    if (!R().codes?.[kind]) await pullHostRound();
    const code = R().codes?.[kind];
    if (!code) throw new Error('Round links need a one-time database update (run supabase/social.sql).');
    publishLive();
    const url = `${appUrl()}?watch=${code}`, where = R().courseName;
    const when = R().sched ? schedAt(R().sched) : null;
    const text = kind === 'join' ? `Join my round${where ? ' at ' + where : ''}${when ? ' on ' + fmtWhen(when).replace(' · ', ' at ') : ''}. Tap to add yourself on Strokes: ${appUrl()}?join=${code}`
      : kind === 'edit' ? `Help run our round at ${where} on Strokes. This link lets you enter scores and change players, games and the course: ${url}`
      : kind === 'score' ? `Help keep score for our round at ${where} on Strokes. This link lets you enter scores: ${url}`
      : `Follow our round at ${where} live on Strokes: scorecard, games and who owes what. ${url}`;
    await shareOrCopy(btn, 'Strokes round', text, 'Link copied. Paste it in a text');
    if (btn && /copied/i.test(btn.textContent)) setTimeout(bgRender, 1500); else bgRender();   // shows Reset links now that the round has links
  } catch (e) { console.error(e); if (btn) btn.textContent = 'Couldn\'t make a link'; roundLinkErr = e.message || ''; render(); }
}
let roundLinkErr = '';
async function joinByCode(code) {
  live.joining = true; render();
  const { data, error } = await cloud.sb.rpc('join_round_by_code', { code });
  live.joining = false;
  if (error) { live.err = error.message || 'Couldn\'t join this round.'; render(); return; }
  store.set('strokes-join', null);
  await loadSocial(); openLive(data);
}
// Run once you're signed in: finish an invite-link signup, or join the round you were looking at
async function handlePendingLinks() {
  const ref = store.get('strokes-ref'), join = store.get('strokes-join'), play = store.get('strokes-joinplay');
  if (play) {
    store.set('strokes-joinplay', null);
    live.code = play; shared.role = 'join'; live.guestForm = false;
    await fetchLive();
    if (live.data && live.data.status === 'live' && !live.data.state?.round?.started) await joinAsMe();
    location.hash = '#live';
  }
  if (ref) {
    store.set('strokes-ref', null); links.ref = null;
    const { data, error } = await cloud.sb.rpc('accept_referral', { uname: ref });
    if (!error && data) { social.msg = `You and ${data} are now friends.`; cloud.msg = `Welcome! You and ${data} are now friends on Strokes.`; await loadSocial(); render(); }
  }
  if (join) await joinByCode(join);
  const lea = store.get('strokes-league');
  if (lea) { store.set('strokes-league', null); await loadSocial(); await leagueAction('join', { code: lea });
    const L = (social.leagues || []).find(x => x.invite_code === lea); location.hash = L ? '#leagues/' + L.id : '#leagues'; render(); }
  const grp = store.get('strokes-group');
  if (grp) { store.set('strokes-group', null); await loadSocial(); await groupAction('join', { code: grp });
    const g = (social.groups || []).find(x => x.invite_code === grp); if (g) social.groupOpen = g.id; location.hash = '#social'; render(); }
}
function withRound(state, fn) {   // draw someone else's round with the same scorecard code
  const saved = S;
  S = { ...saved, players: state.players || [], round: state.round, meId: (state.players || []).find(p => p.friendId === cloud.user?.id)?.id || saved.meId };
  try { return fn(); } finally { S = saved; }
}
function viewLive() {
  const back = cloud.user ? '#social' : '#home';
  if (!live.id && !live.code) return `<section class="card"><h2>No Round Selected</h2><p><a href="#social">Back to Social</a></p></section>`;
  if (live.err) return `<section class="card"><h2>Round Unavailable</h2><p class="hint">${esc(live.err)}</p><a class="btn" href="${back}">Back</a></section>`;
  if (!live.data) return `<section class="card"><h2>Loading Round…</h2></section>`;
  const st = live.data.state || {};
  const mine = cloud.user && R().liveId && R().liveId === live.data.id;
  const member = cloud.user && social.live.some(l => l.id === live.data.id && l.my === 'joined');
  const fin = live.data.status === 'finished' && st.round ? `<button class="venmo" data-act="liveSummary">See Who Owes What</button>` : '';
  const joinCard = shared.role === 'join' ? '' : !live.code || mine ? (fin ? `<section class="card row"><div style="flex:1 1 200px"><h3>Round's Over</h3></div>${fin}</section>` : '')
    : `<section class="card row"><div style="flex:1 1 220px">${member
        ? `<h3>You're in This Round</h3><p class="hint" style="margin:2px 0 0">You'll get the final summary and Venmo links when it's done.</p>`
        : cloud.user ? `<h3>Playing in This Round?</h3><p class="hint" style="margin:2px 0 0">Join it and the final summary with Venmo links lands in your notifications.</p>`
        : `<h3>Get Strokes, Free</h3><p class="hint" style="margin:2px 0 0">Make an account to join this round, get the final summary with Venmo links, and run your own games.</p>`}</div>
      <div class="row end">${fin}${member ? '' : cloud.user ? `<button class="pri" data-act="joinByCode" ${live.joining ? 'disabled' : ''}>${live.joining ? 'Joining…' : 'Join round'}</button>` : `<button class="pri" data-act="joinAfterSignup">Sign Up &amp; Join</button>`}</div></section>`;
  if (!st.round || !st.players) return `<section class="card"><h2>${esc(live.data.course)}</h2><p class="hint">The host hasn't started scoring yet. This page updates on its own.</p></section>${joinCard}`;
  const role = sharedRole();
  if (role !== 'view') {
    const msg = shared.msg ? `<section class="card row"><p class="warn" style="flex:1 1 200px;margin:0">${esc(shared.msg)}</p><button class="ghost end" data-act="sharedDismiss">OK</button></section>` : '';
    return `<section class="card row tight"><div style="flex:1 1 200px"><span class="chip good">${role === 'edit' ? 'Editor' : 'Score keeper'}</span>
      <span class="hint" style="margin-left:6px">${esc(st.host || 'The host')}'s round · changes show for everyone instantly</span></div>
      <a class="btn ghost end" href="${back}">Leave</a></section>${msg}${withShared(() => viewRound())}${joinCard}`;
  }
  const seg = [['card', 'Card'], ['games', 'Games'], ['strokes', 'Strokes']];
  return withRound(st, () => {
    const c = makeCtx(), done = HOLES.filter(c.done).length;
    const body = live.mode === 'games' ? gameSheets(c) : live.mode === 'strokes' ? strokesView(c) : playParts().card;
    return `<section class="card">
      <div class="rhead"><div><h2 style="margin:0">${esc(live.data.course)}</h2>
        <p class="hint" style="margin:2px 0 0">${live.data.status === 'live' ? '<span class="livedot"></span>Live' : live.data.status === 'finished' ? 'Final' : 'Cancelled'} · ${esc(st.host || 'Host')} keeping score · ${done === 18 ? 'all 18 in' : done ? 'thru ' + done : 'not started'}</p></div>
        <a class="btn ghost" href="${back}">Back</a></div>
      <div class="seg seg3" role="tablist">${seg.map(([k, l]) => `<button role="tab" aria-selected="${live.mode === k}" class="${live.mode === k ? 'on' : ''}" data-act="liveMode" data-m="${k}">${l}</button>`).join('')}</div>
      <p class="hint" style="margin:8px 0 0">Updates every few seconds while you watch.</p>
    </section>${joinCard}${body}`;
  });
}

function postCard(p) {
  const uid = cloud.user.id, mine = p.user_id === uid, who = handleOf(p.user_id) || 'Friend', sm = p.summary || {};
  const me = (sm.players || []).find(x => x.me), coms = social.comments.filter(x => x.post_id === p.id), rx = social.reactions.filter(x => x.post_id === p.id);
  const date = new Date(p.played_on + 'T12:00').toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  return `<article class="card post">
    <div class="rhead"><div class="row" style="gap:10px;flex-wrap:nowrap"><span class="avatar in" aria-hidden="true">${esc(who.replace('@', '')[0].toUpperCase())}</span>
      <div><b>${esc(who)}</b><div class="sub hint" style="margin:0">${esc(p.course)} · ${esc(date)}</div></div></div>
      ${mine ? `<button class="ghost" data-act="delPost" data-id="${esc(p.id)}" aria-label="Delete post">Delete</button>` : ''}</div>
    <div class="row" style="align-items:flex-end;gap:20px;margin:12px 0 4px">
      ${p.score != null ? `<div><div class="pscore">${esc(p.score)}</div><span class="hint" style="margin:0">shot${sm.holes && sm.holes < 18 ? ' (' + esc(sm.holes) + ' holes)' : ''}</span></div>` : ''}
      ${me && me.money ? `<div><div class="pscore ${cls(me.money)}">${fmt(me.money)}</div><span class="hint" style="margin:0">${esc((sm.games || []).join(', ') || 'games')}</span></div>` : ''}
    </div>
    ${(sm.players || []).length > 1 ? `<details><summary>Leaderboard</summary><ul class="list">${[...sm.players].sort((a, b) => a.gross - b.gross).map(x => `<li><div>${esc(x.name)}</div><div class="row" style="gap:14px"><span>${esc(x.gross)}</span>${x.money ? `<span class="${cls(x.money)}">${fmt(x.money)}</span>` : ''}</div></li>`).join('')}</ul></details>` : ''}
    <div class="reacts">${REACTS.map(([k, e]) => { const n = rx.filter(x => x.kind === k).length, on = rx.some(x => x.kind === k && x.user_id === uid);
      return `<button class="${on ? 'on' : ''}" data-act="react" data-id="${esc(p.id)}" data-k="${k}" aria-pressed="${on}" aria-label="React ${k}">${e}${n ? ` <span>${n}</span>` : ''}</button>`; }).join('')}</div>
    ${coms.length ? `<ul class="coms">${coms.map(x => `<li><b>${esc(handleOf(x.user_id) || x.author_name || 'Golfer')}</b> ${esc(x.body)}${x.user_id === uid || mine ? ` <button class="linkish" data-act="delComment" data-id="${esc(x.id)}" aria-label="Delete comment">Delete</button>` : ''}</li>`).join('')}</ul>` : ''}
    <form class="cform row" data-post="${esc(p.id)}" style="margin-top:8px;flex-wrap:nowrap">
      <input data-cinput="${esc(p.id)}" placeholder="Add a comment" maxlength="500" aria-label="Comment" style="flex:1 1 auto;width:auto">
      <button type="submit">Post</button></form>
  </article>`;
}
function noteLine(n) {
  const who = esc(handleOf(n.actor) || n.actor_name || 'Someone');
  const lr = social.live.find(l => l.id === n.round_id);
  switch (n.kind) {
    case 'friend_request': return { text: `<b>${who}</b> sent you a friend request`, act: `<a class="btn" href="#friends-card">Review</a>` };
    case 'friend_accept': return { text: `<b>${who}</b> accepted your friend request` };
    case 'referral': return { text: `<b>${who}</b> joined Strokes from your invite. You're now friends.` };
    case 'comment': return { text: `<b>${who}</b> commented: “${esc(n.body)}”` };
    case 'reaction': return { text: `<b>${who}</b> reacted ${(REACTS.find(r => r[0] === n.body) || [, ''])[1]} to your round` };
    case 'joined': return { text: `<b>${who}</b> joined your round at ${esc(n.body)}` };
    case 'group_invite': { const g = (social.groups || []).find(x => x.id === n.group_id);
      return { text: `<b>${who}</b> invited you to the group ${esc(n.body)}`, act: g?.mine === 'invited' ? `<button class="pri" data-act="grAccept" data-g="${g.id}">Join</button>` : '' }; }
    case 'group_join': return { text: `<b>${who}</b> joined your group ${esc(n.body)}` };
    case 'league_invite': { const L = (social.leagues || []).find(x => x.id === n.league_id);
      return { text: `<b>${who}</b> invited you to the league ${esc(n.body)}`, act: L?.mine === 'invited' ? `<button class="pri" data-act="lgAccept" data-l="${esc(L.id)}">Join</button>` : '' }; }
    case 'league_join': return { text: `<b>${who}</b> joined your league ${esc(n.body)}` };
    case 'declined': return { text: `<b>${who}</b> can't make your round at ${esc(n.body)}` };
    case 'round_final': return { text: `<b>${who}</b> finished the round at ${esc(n.body)}. See who owes what.`, act: `<button class="pri" data-act="openSummary" data-id="${esc(n.round_id)}">See Summary</button>` };
    case 'invite': return { text: `<b>${who}</b> invited you to play at ${esc(n.body)}`,
      act: !lr || lr.status !== 'live' ? '<span class="hint" style="margin:0">Round over</span>' : '' };   // live invites have their buttons under Live rounds
    default: return { text: esc(n.body) };
  }
}
function viewSocialTab() {
  if (!cloud.sb) return `<section class="card"><h2>Social</h2><p>Social needs accounts, which aren't switched on for this site yet.</p></section>`;
  if (!cloud.user && store.get('strokes-group')) { setTimeout(() => { location.hash = '#account'; }, 0); return ''; }
  if (!cloud.user) return `<section class="card"><h2>Social</h2><p>Sign in to add friends, see the rounds they post, and invite them to your games.</p><a class="btn pri" href="#account">Sign In</a></section>`;
  if (social.missing || social.feedMissing) return `<section class="card"><h2>Social</h2><p>Social needs a one-time database update.</p><p class="hint">Site owner: run <code>supabase/social.sql</code> in the Supabase SQL Editor.</p></section>`;
  if (!social.ready) return `<section class="card"><h2>Social</h2><p class="hint">Loading…</p></section>`;
  const { profileCard, friendsCard, groupsCard } = socialCards();
  const liveRounds = social.live.filter(l => l.status === 'live');
  const notes = social.notes.slice(0, 15);
  setTimeout(markNotesRead, 1500);   // seen once the tab has been open a moment
  return `
  ${profileCard}
  ${liveRounds.length ? `<section class="card"><h2>Live Rounds</h2><ul class="list">${liveRounds.map(l => `<li><div><b>${esc(l.course)}</b><div class="sub"><span class="livedot"></span>${esc(nameOf(l.host) || 'A friend')} is keeping score</div></div>
    ${l.my === 'joined' ? `<button class="pri" data-act="watchLive" data-id="${esc(l.id)}">Watch</button>` : `<div class="row"><button class="ghost" data-act="declineRound" data-id="${esc(l.id)}">Decline</button><button class="pri" data-act="joinRound" data-id="${esc(l.id)}">Join</button></div>`}</li>`).join('')}</ul></section>` : ''}
  ${friendsCard}
  ${groupsCard}
  <section class="card feedhead"><div class="rhead"><h2 style="margin:0">Feed</h2><button class="ghost" data-act="syncNow">Refresh</button></div>
    <p class="hint" style="margin:4px 0 0">Rounds you and your friends finish show up here.${S.shareRounds === false ? ' You\'ve turned off sharing your rounds.' : ''}</p></section>
  ${social.posts.length ? social.posts.map(postCard).join('') : `<section class="card"><p class="hint" style="margin:0">Nothing yet. Finish a round on the Play tab and it shows up here.</p></section>`}
  ${notes.length ? `<section class="card"><h2>Notifications</h2><ul class="list notes">${notes.map(n => { const l = noteLine(n);
    return `<li class="${n.read ? '' : 'unread'}"><div>${l.text}<div class="sub">${esc(new Date(n.created_at).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }))}</div></div><div>${l.act || ''}</div></li>`; }).join('')}</ul></section>` : ''}`;
}

// When you come back to the app (say, on your phone after setting up a game on the computer), grab the latest
setInterval(() => {   // keep notifications fresh, and refresh a live round you're watching
  if (document.visibilityState !== 'visible') return;
  if (route() === 'live' && live.code) return fetchLive();
  if (!cloud.user) return;
  if (R().liveId && !isStarted() && route() === 'round') pullHostRound();
  if (route() === 'live') fetchLive(); else if (Date.now() - cloud.lastPull > 25000) loadSocial();
}, 8000);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && cloud.user && Date.now() - cloud.lastPull > 15000) syncDown();
});
// US numbers can be typed any way: (760) 555-1234, 760-555-1234, +1 760 555 1234
function toE164(raw) {
  const t = String(raw || '').trim(), d = t.replace(/\D/g, '');
  if (t.startsWith('+')) return d.length >= 8 ? '+' + d : null;
  if (d.length === 10) return '+1' + d;
  if (d.length === 11 && d[0] === '1') return '+' + d;
  return null;
}
const prettyPhone = p => { const d = String(p || '').replace(/\D/g, ''); return d.length === 11 && d[0] === '1' ? `(${d.slice(1, 4)}) ${d.slice(4, 7)}-${d.slice(7)}` : p ? '+' + d : ''; };
// Add a second way to sign in (email or phone) to the account you're signed in to
async function linkAction(kind) {
  const say = (m, keep) => { cloud.linkMsg = m; cloud.busy = false; if (!keep) cloud.link = ''; render(); };
  const taken = m => /already (been )?registered|already exists|in use/i.test(m || '');
  try {
    if (kind === 'phoneSend') {
      const ph = toE164($('#lkPhone')?.value || '');
      if (!ph) return say('Enter a 10-digit US number, or start with + and a country code.', true);
      cloud.busy = true; render();
      const { error } = await cloud.sb.auth.updateUser({ phone: ph });
      if (error) return say(taken(error.message) ? 'That number already has its own Strokes account. It has to be removed before you can add it here (ask me how).' : (/twilio|OTP to provider|unverified|compliance/i.test(error.message) ? "We couldn't text that number right now. Text codes are being fixed; try again later." : "Couldn't send the code. " + error.message), true);
      cloud.linkPhone = ph; cloud.linkCodeSent = true; return say(`We texted a code to ${prettyPhone(ph)}.`, true);
    }
    if (kind === 'phoneVerify') {
      const code = ($('#lkCode')?.value || '').replace(/\D/g, '');
      if (code.length < 4) return say('Enter the code from the text.', true);
      cloud.busy = true; render();
      const { data, error } = await cloud.sb.auth.verifyOtp({ phone: cloud.linkPhone, token: code, type: 'phone_change' });
      if (error) return say(/expired|invalid/i.test(error.message) ? 'That code is wrong or expired. Try again or send a new one.' : error.message, true);
      if (data?.user) cloud.user = data.user;
      cloud.linkCodeSent = false; return say('Phone number added. You can now sign in with either one.');
    }
    if (kind === 'email') {
      const email = ($('#lkEmail')?.value || '').trim();
      if (!/^\S+@\S+\.\S+$/.test(email)) return say('Enter your email address.', true);
      cloud.busy = true; render();
      const { error } = await cloud.sb.auth.updateUser({ email }, { emailRedirectTo: location.origin + '/' });
      if (error) return say(taken(error.message) ? 'That email already has its own Strokes account. It has to be removed before you can add it here (ask me how).' : error.message, true);
      return say(`Check ${email} and tap the confirmation link. Then set a password below so you can sign in with email.`);
    }
    if (kind === 'password') {
      const a = $('#lkPass')?.value || '', b = $('#lkPass2')?.value || '';
      if (a.length < 6) return say('Passwords need at least 6 characters.', true);
      if (a !== b) return say("Passwords don't match.", true);
      cloud.busy = true; render();
      const { error } = await cloud.sb.auth.updateUser({ password: a }); if (error) return say(error.message, true);
      return say('Password saved. You can sign in with your email and this password.');
    }
  } catch (e) { console.error(e); say(e.message || 'Something went wrong.', true); }
}
/* ---------- Bot protection (Cloudflare Turnstile) ----------
   Sign-in, sign-up, password reset and resend each need a fresh token from Cloudflare's check, which
   Supabase verifies. It's usually invisible. With no site key in config.js, all of this switches off. */
const captchaOn = () => !!window.STROKES_CONFIG?.turnstileSiteKey;
const cap = { token: null, widget: null, el: null, loading: false, waiters: [] };
function loadTurnstile() {
  if (window.turnstile || cap.loading) return; cap.loading = true;
  const sc = document.createElement('script'); sc.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'; sc.async = true;
  sc.onload = () => { cap.loading = false; mountCaptcha(); }; sc.onerror = () => { cap.loading = false; cap.failed = true; };
  document.head.appendChild(sc);
}
// After each redraw: put the check in the account card if it's showing (the card is rebuilt on every redraw)
function mountCaptcha() {
  if (!captchaOn()) return;
  const box = document.getElementById('cfBox'); if (!box) return;
  if (!window.turnstile) return loadTurnstile();
  if (cap.el === box && cap.widget != null) return;
  if (cap.widget != null) { try { turnstile.remove(cap.widget); } catch {} }
  cap.el = box;   // keep any unused token: a redraw doesn't spend it
  cap.widget = turnstile.render(box, { sitekey: STROKES_CONFIG.turnstileSiteKey, appearance: 'interaction-only', theme: 'light',
    callback: t => { cap.token = t; cap.waiters.splice(0).forEach(f => f(true)); },
    'expired-callback': () => { cap.token = null; }, 'error-callback': () => { cap.token = null; } });
}
// Wait up to 6 seconds for the token (it normally arrives in under a second)
function capReady() {
  if (!captchaOn() || cap.token || cap.failed) return Promise.resolve(true);
  mountCaptcha();
  return new Promise(res => { cap.waiters.push(res); setTimeout(() => res(!!cap.token), 6000); });
}
const capOpt = () => cap.token ? { captchaToken: cap.token } : {};
// Tokens work once: get a fresh one for the next try
function capUsed() { cap.token = null; if (cap.widget != null && window.turnstile) { try { turnstile.reset(cap.widget); } catch {} } }
async function phoneAction(kind) {
  const ask = msg => { cloud.msg = msg; cloud.busy = false; render(); };
  const friendly = e => { const m = e?.message || '';
    if (/^unsupported phone provider$|phone (provider|signups?) (is |are )?disabled/i.test(m)) return "Phone sign-in isn't switched on for Strokes yet. Use email for now.";
    // Problems on the texting service's side (trial account, unverified number, sending limits, carrier blocks)
    if (/twilio|OTP to provider|unverified|compliance|21608|21211|21614|30\d{3}/i.test(m)) return "We couldn't text that number right now. Please use Email to sign up for now; text sign-in is being fixed.";
    if (/rate limit|too many|security purposes/i.test(m)) return 'Too many tries. Wait a minute, then try again.';
    return 'Couldn\'t send the code. ' + (m || 'Something went wrong. Try again.'); };
  if (kind === 'send') {
    const ph = toE164($('#acPhone')?.value || cloud.phone);
    cloud.phone = $('#acPhone')?.value || cloud.phone;
    if (!ph) return ask('Enter a 10-digit US number, or start with + and a country code.');
    cloud.busy = true; cloud.msg = ''; render();
    const { error } = await cloud.sb.auth.signInWithOtp({ phone: ph, options: capOpt() }); capUsed();
    if (error) return ask(friendly(error));
    cloud.codeSent = true; cloud.e164 = ph; return ask(`We texted a code to ${prettyPhone(ph)}.`);
  }
  if (kind === 'verify') {
    const code = ($('#acCode')?.value || '').replace(/\D/g, '');
    if (code.length < 4) return ask('Enter the code from the text.');
    cloud.busy = true; cloud.msg = ''; render();
    const { error } = await cloud.sb.auth.verifyOtp({ phone: cloud.e164, token: code, type: 'sms' });
    if (error) return ask(/expired|invalid/i.test(error.message) ? 'That code is wrong or expired. Check it, or send a new one.' : friendly(error));
    cloud.codeSent = false; return ask('');
  }
  if (kind === 'restart') { cloud.codeSent = false; return ask(''); }
}
// Catch common email typos ("gmail.con", "gmial.com") before an account is made with an address that can't get mail
const EMAIL_FIX = { 'gmial.com': 'gmail.com', 'gmai.com': 'gmail.com', 'gnail.com': 'gmail.com', 'gmaill.com': 'gmail.com', 'gmail.co': 'gmail.com', 'gamil.com': 'gmail.com',
  'yahoo.co': 'yahoo.com', 'yaho.com': 'yahoo.com', 'hotmial.com': 'hotmail.com', 'hotmail.co': 'hotmail.com', 'outlok.com': 'outlook.com', 'iclod.com': 'icloud.com', 'icloud.co': 'icloud.com' };
function emailTypo(email) {
  const m = /^([^@\s]+)@([^@\s]+)$/.exec(email.toLowerCase()); if (!m) return null;
  let dom = m[2];
  dom = dom.replace(/\.(con|cpm|cmo|vom|xom|comm|om|c0m)$/, '.com').replace(/\.(nte|ner)$/, '.net');
  dom = EMAIL_FIX[dom] || dom;
  return dom !== m[2] ? `${m[1]}@${dom}` : null;
}
async function authAction(kind) {
  const email = ($('#acEmail')?.value || cloud.email || '').trim(), password = $('#acPass')?.value || '';
  const newPw = $('#acNew')?.value || '', newPw2 = $('#acNew2')?.value || '';   // read before the form redraws
  cloud.email = email;                                   // keep what was typed if the form redraws
  if (kind === 'signUp') { cloud.first = cleanName($('#acFirst')?.value ?? cloud.first); cloud.last = cleanName($('#acLast')?.value ?? cloud.last); }
  const ask = msg => { cloud.msg = msg; cloud.busy = false; render(); };
  if (kind === 'signUp' && !(cloud.first && cloud.last)) return ask('Add your first and last name. They show on scorecards and leaderboards.');
  if (kind !== 'signOut' && kind !== 'newPass' && !/^\S+@\S+\.\S+$/.test(email)) return ask('Enter your email address.');
  const fix = (kind === 'signUp' || kind === 'signIn') && emailTypo(email);
  if (fix && cloud.typoOk !== email) { cloud.typoFix = fix; cloud.pwHold = [password, $('#acPass2')?.value || '']; return ask(`Did you mean ${fix}?`); }
  cloud.typoFix = null;
  if ((kind === 'signIn' || kind === 'signUp') && password.length < 6) return ask('Passwords need at least 6 characters.');
  if (kind === 'signUp' && password !== ($('#acPass2')?.value || '')) return ask("Passwords don't match. Type the same password in both boxes.");
  if (kind === 'newPass' && newPw.length < 6) return ask('Passwords need at least 6 characters.');
  if (kind === 'newPass' && newPw !== newPw2) return ask("Passwords don't match. Type the same password in both boxes.");
  if (['signIn', 'signUp', 'reset'].includes(kind) && !(await capReady())) return ask('One moment: finishing a quick security check. Tap again in a few seconds.');
  cloud.busy = true; cloud.msg = ''; render();
  try {
    if (kind === 'signIn') {
      const { error } = await cloud.sb.auth.signInWithPassword({ email, password, options: capOpt() }); capUsed(); if (error) throw error;
      ask('');
    } else if (kind === 'signUp') {
      const { data, error } = await cloud.sb.auth.signUp({ email, password, options: { emailRedirectTo: location.origin + '/', data: { first_name: cloud.first, last_name: cloud.last }, ...capOpt() } }); capUsed();
      if (error) throw error;
      const pf = prof(); if (!hasFullName(pf)) { Object.assign(pf, { first: cloud.first, last: cloud.last, name: fullName(cloud.first, cloud.last), updatedAt: Date.now() }); applyProfileToMe(); save(); }
      if (!data.session) { cloud.mode = 'signin'; cloud.pendingEmail = email; }   // they'll sign in after confirming their email
      ask(data.session ? 'Account created. You\'re signed in.' : `Almost done: we sent a confirmation link to ${email}. Tap it, then sign in here.`);
    } else if (kind === 'reset') {
      const { error } = await cloud.sb.auth.resetPasswordForEmail(email, { redirectTo: location.origin + '/', ...capOpt() }); capUsed();
      if (error) throw error;
      ask('Check your email for a link to set a new password.');
    } else if (kind === 'newPass') {
      const { error } = await cloud.sb.auth.updateUser({ password: newPw }); if (error) throw error;
      cloud.recovery = false; ask('Password updated.');
    } else if (kind === 'signOut') {
      await pushChain; await cloud.sb.auth.signOut(); ask('Signed out. This device keeps a copy of your data.');
    }
  } catch (e) {
    const m = e.message || '';
    if (/security purposes|after \d+ seconds/i.test(m)) return ask('One moment: that was tapped twice. Wait a few seconds, then try once more.');
    if (/email rate limit|over_email_send_rate_limit/i.test(m)) return ask('Too many sign-up emails were sent in the last hour. Try again in a little while.');
    if (/already registered|already been registered/i.test(m)) { cloud.mode = 'signin'; return ask('That email already has an account. Sign in instead (or tap Forgot password).'); }
    if (/not confirmed/i.test(m)) { cloud.pendingEmail = email; return ask(`${email} hasn't been confirmed yet. Tap the link in the confirmation email, or send a new one below.`); }
    ask(m || 'Something went wrong. Try again.');
  }
}

// Send the sign-up confirmation email again (Supabase allows one a minute per address)
async function resendConfirm() {
  const email = cloud.pendingEmail; if (!email || cloud.resendWait) return;
  if (!(await capReady())) { cloud.msg = 'One moment: finishing a quick security check. Tap again in a few seconds.'; return render(); }
  const { error } = await cloud.sb.auth.resend({ type: 'signup', email, options: { emailRedirectTo: location.origin + '/', ...capOpt() } }); capUsed();
  if (error) {
    const sec = +(/(\d+) seconds/.exec(error.message || '') || [])[1];
    cloud.msg = sec ? `You can send another in ${sec} seconds.` : /rate limit/i.test(error.message) ? 'Too many emails were sent in the last hour. Try again in a little while.' : 'Couldn\'t send it: ' + error.message;
    return render();
  }
  cloud.msg = `Sent a new confirmation link to ${email}. It can take up to 15 minutes, so check Spam and Promotions too.`;
  cloud.resendWait = 60; render();
  const tick = setInterval(() => { cloud.resendWait--; if (cloud.resendWait <= 0) { cloud.resendWait = 0; clearInterval(tick); }
    const b = $('[data-act=resendConfirm]'); if (b) { b.disabled = cloud.resendWait > 0; b.textContent = cloud.resendWait > 0 ? `Sent. Try again in ${cloud.resendWait}s` : 'Resend confirmation email'; } }, 1000);
}
// Delete my account: the account and everything tied to it, then this device's copy too
async function deleteAccount() {
  const owned = (social.groups || []).filter(g => g.owner === cloud.user?.id).length;
  const okd = await confirmBox({ title: 'Delete your account?', ok: 'Delete my account',
    body: `<p>This permanently deletes <b>${esc(cloud.user?.email || cloud.user?.phone || 'your account')}</b> and:</p>
      <ul><li>Your profile, friends and friend requests</li><li>Your rounds, scores, money history and feed posts</li>
      <li>Rounds you're hosting, and their share links</li>${owned ? `<li>The ${owned === 1 ? 'group' : owned + ' groups'} you own</li>` : ''}
      <li>Your notifications and phone alerts</li><li>Everything Strokes saved on this device</li></ul>
      <p class="hint" style="margin:0">Other people keep their own records of rounds you played with them. This can't be undone.</p>` });
  if (!okd) return;
  try {
    const { error } = await cloud.sb.rpc('delete_my_account');
    if (error) throw error;
    try { const sub = await (await navigator.serviceWorker?.ready)?.pushManager?.getSubscription(); await sub?.unsubscribe(); } catch {}
    await cloud.sb.auth.signOut().catch(() => {});
    try { Object.keys(localStorage).filter(k => /^(press-golf|strokes)/.test(k)).forEach(k => localStorage.removeItem(k)); } catch {}
    location.hash = '#home'; location.reload();
  } catch (e) { console.error(e); cloud.msg = 'Couldn\'t delete your account: ' + (e.message || e) + '. Try again, or email for help.'; render(); }
}

