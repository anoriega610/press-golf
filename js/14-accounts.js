// Strokes · Accounts, your profile and friends
// Part of the app script, loaded in order by index.html (all files share one scope).
/* =========================================================
   11. ACCOUNTS – Supabase handles sign-in; one row per person holds their data
   ========================================================= */
const CFG = window.STROKES_CONFIG || {};
const cloud = { sb: null, user: null, msg: '', busy: false, recovery: false, lastPull: 0, mode: 'signin', email: '', method: 'email', phone: '', codeSent: false, pmsg: '', link: '', linkCodeSent: false, linkMsg: '' };
function initCloud() {
  if (!CFG.supabaseUrl || !CFG.supabaseAnonKey || !window.supabase?.createClient) return;   // accounts not switched on yet
  cloud.sb = window.supabase.createClient(CFG.supabaseUrl, CFG.supabaseAnonKey,
    { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } });
  cloud.sb.auth.onAuthStateChange((event, session) => {
    const u = session?.user || null, changed = (u?.id || null) !== (cloud.user?.id || null);   // USER_UPDATED also lands here after linking
    cloud.user = u;
    if (event === 'PASSWORD_RECOVERY') { cloud.recovery = true; location.hash = '#account'; }
    // Supabase asks us not to call it again inside this callback, so the sync waits a tick
    if (u && changed) setTimeout(async () => { try { await syncDown(); } catch (e) { console.error(e); } handlePendingLinks(); pushResave(); setTimeout(syncGhin, 2500); }, 0);   // syncDown also loads friends
    if (!u) { pill(localLabel()); Object.assign(social, { ready: false, profile: null, friends: [], incoming: [], outgoing: [], results: [], msg: '' }); }
    bgRender();   // this also fires on its own a moment after the page opens; keep anything being typed
  });
}
// Pull your saved data. Whichever copy (this device or the account) was changed last wins.
async function syncDown() {
  if (!cloud.user) return;
  cloud.lastPull = Date.now(); pill('Syncing…');
  const { data, error } = await cloud.sb.from('user_state').select('data').eq('user_id', cloud.user.id).maybeSingle();
  if (error) { console.error(error); pill('Sync problem: ' + localLabel().toLowerCase()); return; }
  const remote = data && valid(data.data);
  if (remote && (S.sample || (remote.updatedAt || 0) > (S.updatedAt || 0))) {
    S = remote;
    if (isLeftoverSample(S)) { clearLeftoverSample(S); pushUp(); }   // an account that saved the old sample round
    saveLocal(); bgRender(); pill('Synced');
  } else if (!S.sample) await pushUp();
  else pill('Synced');
  loadSocial();
}
let pushChain = Promise.resolve();
function pushUp() {
  if (!cloud.user) return pushChain;
  const row = { user_id: cloud.user.id, data: JSON.parse(JSON.stringify(S)), updated_at: new Date().toISOString() };
  pill('Syncing…');
  pushChain = pushChain.catch(() => {}).then(async () => {   // one save at a time, in order; a failed save never blocks the next
    const { error } = await cloud.sb.from('user_state').upsert(row);
    if (error) console.error(error);
    pill(error ? 'Sync problem: ' + localLabel().toLowerCase() : 'Synced');
    if (!error) await syncMyIndex();
  });
  return pushChain;
}
/* ---------- Your profile: edited on Account, read everywhere else ---------- */
const prof = () => S.profile || (S.profile = { name: '', username: '', venmo: '', ghin: '', index: null, updatedAt: 0 });
// First and last name: required for accounts; scorecards and leaderboards show "First Last"
const cleanName = v => String(v || '').trim().replace(/\s+/g, ' ').slice(0, 30);
const fullName = (f, l) => [cleanName(f), cleanName(l)].filter(Boolean).join(' ');
const splitName = n => { const w = cleanName(n).split(' '); return w.length > 1 ? [w.slice(0, -1).join(' '), w[w.length - 1]] : [w[0] || '', '']; };
const hasFullName = pf => !!(cleanName(pf.first) && cleanName(pf.last));
// In the social feed people show by @username (their name if they haven't picked one)
const handleOf = id => { if (id === cloud.user?.id) { const pf = prof(); return pf.username ? '@' + pf.username : (pf.name || 'You'); }
  const f = social.friends.find(x => x.id === id); return f ? (f.username ? '@' + f.username : f.display_name) : null; };
function applyProfileToMe() {   // your player in every round mirrors your profile
  const me = P(S.meId), pf = prof(); if (!me) return false;
  let ch = false;
  if (pf.name && me.name !== pf.name) { me.name = pf.name; ch = true; }
  if (pf.index != null && me.index !== pf.index) { me.index = pf.index; ch = true; }
  if ((pf.venmo || '') !== (me.venmo || '')) { me.venmo = pf.venmo || ''; ch = true; }
  return ch;
}
// After signing in: whichever copy of the profile changed last wins
async function reconcileProfile() {
  const sp = social.profile; if (!cloud.user || !sp) return;
  const pf = prof(), serverAt = Date.parse(sp.updated_at || 0) || 0;
  if (serverAt > (pf.updatedAt || 0) && (sp.display_name || sp.username || sp.venmo)) {
    Object.assign(pf, { name: sp.display_name || pf.name, username: sp.username || '', venmo: sp.venmo || '', ghin: sp.ghin || '',
      index: sp.handicap_index != null ? +sp.handicap_index : pf.index, updatedAt: serverAt });
    if (sp.first_name && sp.last_name) Object.assign(pf, { first: sp.first_name, last: sp.last_name });
    applyProfileToMe(); S.updatedAt = Date.now(); save();
  } else if ((pf.updatedAt || 0) > serverAt) await pushProfile();
  // A name saved on another device fills in here; a name saved here (before the server had one) goes up
  if (sp.first_name && sp.last_name && !hasFullName(pf)) { Object.assign(pf, { first: sp.first_name, last: sp.last_name, name: fullName(sp.first_name, sp.last_name) }); applyProfileToMe(); save(); }
  else if (hasFullName(pf) && !(social.profile.first_name && social.profile.last_name)) await pushProfile();
}
// Accounts made before names were required are asked once for their first and last name
function askForName() {
  if (!cloud.user || !social.profile || hasFullName(prof()) || document.querySelector('.namebox')) return;
  const pf = prof(), now = social.profile.display_name || pf.name || '', [f0, l0] = / /.test(cleanName(now)) ? splitName(now) : ['', ''];
  const back = document.createElement('div'); back.className = 'modal-back namebox';
  back.innerHTML = `<form class="modal" role="dialog" aria-modal="true" aria-labelledby="npT">
    <h2 id="npT">Add Your Name</h2>
    <p class="mbody">Scorecards and leaderboards show first and last names so everyone knows who's who.${now ? ` Right now friends see you as <b>${esc(now)}</b>.` : ''}</p>
    <div class="grid4"><label class="f">First name<input id="npFirst" value="${esc(f0)}" maxlength="30" autocomplete="given-name" required></label>
    <label class="f">Last name<input id="npLast" value="${esc(l0)}" maxlength="30" autocomplete="family-name" required></label></div>
    <p class="warn" id="npMsg" hidden></p>
    <div class="row mact"><button class="pri" type="submit">Save Name</button></div></form>`;
  back.querySelector('form').addEventListener('submit', async e => {
    e.preventDefault(); e.stopPropagation();
    const f = cleanName(back.querySelector('#npFirst').value), l = cleanName(back.querySelector('#npLast').value), m = back.querySelector('#npMsg');
    if (!f || !l) { m.textContent = 'Add both your first and last name.'; m.hidden = false; return; }
    const before = { ...pf }; Object.assign(pf, { first: f, last: l, name: fullName(f, l), updatedAt: Date.now() });
    const { error } = await pushProfile();
    if (error) { Object.assign(pf, before); m.textContent = "Couldn't save your name. Check your connection and try again."; m.hidden = false; return; }
    back.remove(); document.body.classList.remove('modal-open'); applyProfileToMe(); S.updatedAt = Date.now(); save(); render();
  });
  document.body.appendChild(back); document.body.classList.add('modal-open');
  (back.querySelector('#npFirst').value ? back.querySelector('#npLast') : back.querySelector('#npFirst')).focus();
}
async function pushProfile() {
  if (!cloud.user) return { error: null };
  const pf = prof();
  const row = { id: cloud.user.id, display_name: (hasFullName(pf) && fullName(pf.first, pf.last)) || pf.name || 'Golfer', username: pf.username || null, venmo: pf.venmo || '', ghin: pf.ghin || '',
    handicap_index: pf.index == null ? null : Math.round(pf.index * 10) / 10, updated_at: new Date(pf.updatedAt || Date.now()).toISOString() };
  if (hasFullName(pf)) Object.assign(row, { first_name: cleanName(pf.first), last_name: cleanName(pf.last) });   // never blank out a name saved elsewhere
  const { error } = await cloud.sb.from('profiles').upsert(row);
  if (!error) social.profile = { ...(social.profile || {}), ...row };
  return { error };
}
// "Let people find me by name" lives on the server profile (searching by exact username or email always works)
async function setFindable(on) {
  if (!cloud.user) return;
  const { error } = await cloud.sb.from('profiles').update({ findable: on }).eq('id', cloud.user.id);
  if (!error) social.profile = { ...(social.profile || {}), findable: on };
  cloud.pmsg = error ? "Couldn't save that setting. Check your connection and try again." : on ? 'Saved: friends can find you by name.' : 'Saved: only people with your exact username or email can find you.';
  bgRender();
}
async function saveProfileForm() {
  const say = m => { cloud.pmsg = m; render(); };
  const first = cleanName($('#pfFirst')?.value), last = cleanName($('#pfLast')?.value), name = fullName(first, last), uname = ($('#pfUser')?.value || '').trim().replace(/^@/, '').toLowerCase();
  const venmo = ($('#pfVenmo')?.value || '').trim().replace(/^@/, '').replace(/\s/g, '').slice(0, 30), ghin = ($('#pfGhin')?.value || '').replace(/\D/g, '').slice(0, 10);
  if (cloud.user && !(first && last)) return say('Add your first and last name. They show on scorecards and leaderboards.');
  const rawIdx = ($('#pfIdx')?.value || '').trim(), n = parseFloat(rawIdx.replace('+', ''));
  if (!name) return say('Add the name your friends know you by.');
  if (uname && !/^[a-z0-9_]{3,20}$/.test(uname)) return say('Usernames are 3–20 characters: lowercase letters, numbers or _.');
  if (rawIdx && (isNaN(n) || n > 54)) return say('Handicap index should be a number up to 54 (use + for plus handicaps).');
  const pf = prof(), before = { ...pf };
  Object.assign(pf, { name, first, last, username: cloud.user ? uname : pf.username, venmo, ghin, index: rawIdx ? (rawIdx.startsWith('+') ? -Math.abs(n) : n) : null, updatedAt: Date.now() });
  if (cloud.user) {
    const { error } = await pushProfile();
    if (error) { Object.assign(pf, before); return say(error.code === '23505' ? 'That username is taken. Try another.' : error.message); }
  }
  applyProfileToMe(); S.sample = false; S.updatedAt = Date.now(); save();
  say('Profile saved.');
}

/* ---------- Friends: profiles, requests, and pulling friends into games ---------- */
const social = { ready: false, missing: false, feedMissing: false, profile: null, friends: [], incoming: [], outgoing: [], results: [], msg: '', q: '',
  notes: [], posts: [], comments: [], reactions: [], live: [], members: [] };
const tableMissing = e => ['42P01', 'PGRST205', 'PGRST202', '42883'].includes(e?.code) || /does not exist|could not find/i.test(e?.message || '');
async function loadSocial() {
  try { await loadSocialInner(); } catch (e) { console.error('Friends unavailable', e); social.missing = tableMissing(e); bgRender(); }
}
async function loadSocialInner() {
  if (!cloud.user) return;
  const uid = cloud.user.id;
  const pr = await cloud.sb.from('profiles').select('*').eq('id', uid).maybeSingle();
  if (pr.error) { social.missing = tableMissing(pr.error); console.error(pr.error); return render(); }
  social.missing = false; social.profile = pr.data || null;
  await reconcileProfile(); askForName();
  const [fr, rq] = await Promise.all([
    cloud.sb.from('friendships').select('id, requester, addressee, status').eq('status', 'accepted'),
    cloud.sb.rpc('my_requests')]);
  if (fr.error || rq.error) { console.error(fr.error || rq.error); social.missing = tableMissing(fr.error || rq.error); return render(); }
  const other = f => f.requester === uid ? f.addressee : f.requester;
  const ids = (fr.data || []).map(other);
  let profs = [];
  if (ids.length) { const r = await cloud.sb.from('profiles').select('id, display_name, first_name, last_name, username, venmo, ghin, handicap_index, updated_at').in('id', ids); profs = r.data || []; }
  social.friends = (fr.data || []).map(f => ({ fid: f.id, ...(profs.find(p => p.id === other(f)) || { id: other(f), display_name: 'Friend' }) }))
    .sort((a, b) => String(a.display_name).localeCompare(String(b.display_name)));
  social.incoming = (rq.data || []).filter(x => x.direction === 'incoming');
  social.outgoing = (rq.data || []).filter(x => x.direction === 'outgoing');
  const sg = await cloud.sb.rpc('people_you_may_know');   // people you've played with, group-mates, friends of friends
  social.suggest = sg.error ? [] : (sg.data || []);
  await loadGroups(uid);
  await loadLeagues(uid);
  syncPaidMarks();
  await loadFeed(uid);
  loadStatPosts();
  social.ready = true;
  refreshLinkedPlayers();
  await syncMyIndex();
  render();
}
// Groups you're in (or invited to), with each member's profile
async function loadGroups(uid) {
  const mine = await cloud.sb.from('group_members').select('group_id, status').eq('user_id', uid);
  if (mine.error) { social.groups = []; return; }   // database update not run yet
  const gids = (mine.data || []).map(m => m.group_id);
  if (!gids.length) { social.groups = []; return; }
  const [gs, ms] = await Promise.all([
    cloud.sb.from('groups').select('id, name, owner, invite_code, created_at').in('id', gids),
    cloud.sb.from('group_members').select('group_id, user_id, status').in('group_id', gids)]);
  const ids = [...new Set((ms.data || []).map(m => m.user_id))];
  const pr = ids.length ? await cloud.sb.from('profiles').select('id, display_name, first_name, last_name, username, venmo, ghin, handicap_index').in('id', ids) : { data: [] };
  // People still only invited show by name alone (their details stay private until they join)
  const known = new Set((pr.data || []).map(p => p.id));
  if (ids.some(i => !known.has(i))) { const inv = await cloud.sb.rpc('group_invitee_names', { gids }); if (!inv.error) pr.data = [...(pr.data || []), ...(inv.data || []).filter(p => !known.has(p.id))]; }
  social.groups = (gs.data || []).map(g => ({ ...g, mine: (mine.data.find(m => m.group_id === g.id) || {}).status,
    members: (ms.data || []).filter(m => m.group_id === g.id).map(m => ({ ...(pr.data || []).find(p => p.id === m.user_id) || { id: m.user_id, display_name: 'Golfer' }, status: m.status }))
      .sort((a, b) => (a.id === g.owner ? -1 : b.id === g.owner ? 1 : 0) || String(a.display_name).localeCompare(String(b.display_name))) }))
    .sort((a, b) => (a.mine === 'invited' ? -1 : 0) - (b.mine === 'invited' ? -1 : 0) || a.name.localeCompare(b.name));
  // Groups you're only invited to: you can't see the members yet, so get the owner's name and the size from the invite preview
  await Promise.all(social.groups.filter(g => g.mine === 'invited').map(async g => {
    const { data } = await sb_groupPreview(g.invite_code); if (data) { g.ownerName = data.owner_name; g.count = data.members; } }));
}
const sb_groupPreview = async code => { const { data } = await cloud.sb.rpc('group_by_code', { code }); return { data: Array.isArray(data) ? data[0] : data }; };
async function groupAction(kind, d, btn) {
  const sb = cloud.sb; let r;
  social.groupMsg = '';
  if (kind === 'create') { const nm = ($('#grName')?.value || '').trim(); if (!nm) { social.groupMsg = 'Give the group a name.'; return render(); }
    r = await sb.rpc('group_create', { gname: nm }); if (!r.error) { social.groupNew = false; social.groupOpen = r.data; } }
  else if (kind === 'invite') { r = await sb.rpc('group_invite', { gid: d.g, friend: d.f }); if (!r.error) social.groupMsg = 'Invite sent.'; }
  else if (kind === 'accept') r = await sb.from('group_members').update({ status: 'joined' }).eq('group_id', d.g).eq('user_id', cloud.user.id);
  else if (kind === 'leave') r = await sb.from('group_members').delete().eq('group_id', d.g).eq('user_id', cloud.user.id);
  else if (kind === 'remove') r = await sb.from('group_members').delete().eq('group_id', d.g).eq('user_id', d.f);
  else if (kind === 'delete') r = await sb.from('groups').delete().eq('id', d.g);
  else if (kind === 'rename') { const nm = (btn?.value || '').trim(); if (!nm) return; r = await sb.from('groups').update({ name: nm.slice(0, 40) }).eq('id', d.g); }
  else if (kind === 'join') { r = await sb.rpc('join_group_by_code', { code: d.code }); if (!r.error) social.groupMsg = `You're in ${r.data}.`; }
  if (r?.error) social.groupMsg = r.error.message || 'That didn\'t work. Try again.';
  await loadGroups(cloud.user.id); render();
}
async function shareGroup(btn, g) {
  await shareOrCopy(btn, 'Join ' + g.name, `Join our group "${g.name}" on Strokes so we can set up rounds together: ${appUrl()}?group=${g.invite_code}`, 'Link copied. Paste it in a text');
}
// Add a group's members to the round you're setting up
// Only friends can be added to your round; group-mates who aren't your friends join with the round's link
function addGroupToGame(gid) {
  const g = (social.groups || []).find(x => x.id === gid); if (!g) return;
  const others = g.members.filter(m => m.status === 'joined' && m.id !== cloud.user?.id);
  const friends = others.filter(m => social.friends.some(f => f.id === m.id)), rest = others.filter(m => !friends.includes(m));
  friends.forEach(addProfileToGame);
  social.groupMsg = rest.length ? `Added ${friends.length} friend${friends.length === 1 ? '' : 's'}. ${rest.map(m => m.display_name || 'Golfer').join(', ')} ${rest.length === 1 ? "isn't" : "aren't"} your friend${rest.length === 1 ? '' : 's'} yet: send them the round's invite link, or a friend request first.` : '';
  roundNotice = social.groupMsg;
}
let roundNotice = '';
// Friends in your roster keep their latest handicap index and Venmo from their own profile
function refreshLinkedPlayers() {
  let changed = false;
  for (const p of S.players) {
    if (!p.friendId) continue;
    const f = social.friends.find(x => x.id === p.friendId); if (!f) continue;
    if (f.handicap_index != null && +f.handicap_index !== p.index) { p.index = +f.handicap_index; changed = true; }
    if (f.venmo && f.venmo !== p.venmo) { p.venmo = f.venmo; changed = true; }
    if (f.first_name && f.last_name && f.display_name && f.display_name !== p.name) { p.name = f.display_name; changed = true; }
  }
  if (changed) { S.updatedAt = Date.now(); save(); }
}
// Your own profile shows your current index to friends
async function syncMyIndex() {
  if (!cloud.user || !social.profile) return;
  const pi = prof().index, idx = pi == null ? null : Math.round(pi * 10) / 10;
  if ((social.profile.handicap_index == null ? null : +social.profile.handicap_index) === idx) return;
  try {
    const { error } = await cloud.sb.from('profiles').update({ handicap_index: idx, updated_at: new Date().toISOString() }).eq('id', cloud.user.id);
    if (!error) social.profile.handicap_index = idx;
  } catch (e) { console.warn('Could not share handicap with friends', e); }
}
async function socialAction(kind, arg) {
  const uid = cloud.user?.id; if (!uid) return;
  const say = m => { social.msg = m; render(); };
  try {
    if (kind === 'saveProfile') { return saveProfileForm(); }
    if (kind === 'find') {
      const q = ($('#frQ')?.value || '').trim(); social.q = q;
      if (q.length < 3) return say('Type at least 3 letters of their name, or their username or email.');
      const { data, error } = await cloud.sb.rpc('find_player', { q });
      if (error) throw error;
      social.results = data || [];
      return say(social.results.length ? '' : 'No one found. Try their first and last name, or their exact username or email. Not on Strokes yet? Send them your invite link.');
    }
    if (kind === 'request') {
      const { error } = await cloud.sb.from('friendships').insert({ requester: uid, addressee: arg });
      if (error) return say(error.code === '23505' ? 'You already have a request or friendship with them.' : error.message);
      social.results = []; social.q = ''; social.msg = 'Friend request sent.';
    }
    if (kind === 'accept') { const { error } = await cloud.sb.from('friendships').update({ status: 'accepted' }).eq('id', arg); if (error) throw error; social.msg = 'You\'re now friends.'; }
    if (kind === 'remove') { const { error } = await cloud.sb.from('friendships').delete().eq('id', arg); if (error) throw error; social.msg = ''; }
    await loadSocial();
  } catch (e) { console.error(e); say(e.message || 'Something went wrong. Try again.'); }
}
function addFriendToGame(fid) {
  const f = social.friends.find(x => x.id === fid); if (f) addProfileToGame(f);
}
function addProfileToGame(f) {
  const fid = f.id;
  let p = S.players.find(x => x.friendId === fid);
  if (!p) {
    p = { id: uid(), name: f.display_name || f.username || 'Friend', index: f.handicap_index != null ? +f.handicap_index : 18, venmo: f.venmo || '', ghin: f.ghin || undefined, friendId: fid };
    S.players.push(p); R().scores[p.id] = HOLES.map(() => null);
  }
  if (!R().playing.includes(p.id)) { R().playing = S.players.map(x => x.id).filter(id => id === p.id || R().playing.includes(id)); placeNew(p.id); }
}
function socialCards() {
  const me = P(S.meId), pf = social.profile || {};
  const st = id => social.friends.some(f => f.id === id) ? '<span class="chip good">Friends</span>'
    : social.outgoing.some(r => r.other_id === id) ? '<span class="chip">Request sent</span>'
    : social.incoming.some(r => r.other_id === id) ? '<span class="chip">Wants to be friends</span>'
    : `<button class="pri" data-act="frRequest" data-id="${esc(id)}">Add Friend</button>`;
  const who = x => `<b>${esc(x.display_name || 'Golfer')}</b>${x.username ? ` <span class="hint" style="margin:0">@${esc(x.username)}</span>` : ''}`;
  const msg = social.msg ? `<p class="${/saved|sent|now friends/i.test(social.msg) ? 'hint' : 'warn'}">${esc(social.msg)}</p>` : '';
  const pf2 = prof();
  const profileCard = `
  <section class="card row">
    <span class="avatar in" aria-hidden="true">${esc((pf2.name || '?')[0].toUpperCase())}</span>
    <div style="flex:1 1 200px"><b>${esc(pf2.name || 'Your name')}</b>${pf2.username ? ` <span class="hint" style="margin:0">@${esc(pf2.username)}</span>` : ''}
      <div class="hint" style="margin:2px 0 0">Index ${esc(showIdx(pf2.index))}${pf2.venmo ? ' · Venmo @' + esc(pf2.venmo) : ''}${pf2.ghin ? ' · GHIN ' + esc(pf2.ghin) : ''}</div>
      ${pf2.username ? '' : '<div class="hint" style="margin:2px 0 0">Add a username so friends can find you.</div>'}</div>
    <div class="row end"><a class="btn ghost" href="#player/me">View Profile</a><a class="btn" href="#account">Edit Profile</a></div>
  </section>`;
  // Friends: header with the invite button, search, then requests, your friends, and requests you've sent
  const mono = x => `<span class="mono" aria-hidden="true">${esc((x.display_name || x.username || '?').trim()[0].toUpperCase())}</span>`;
  const nameLine = x => `<div class="fname">${esc(x.display_name || 'Golfer')}${x.username ? `<small>@${esc(x.username)}</small>` : ''}</div>`;
  const nameLink = x => `<div class="fname"><a class="plink" href="#player/${esc(x.id)}">${esc(x.display_name || 'Golfer')}</a>${x.username ? `<small>@${esc(x.username)}</small>` : ''}</div>`;
  const idxOf = x => x.handicap_index == null ? null : +x.handicap_index;
  const inRound = f => S.players.some(p => p.friendId === f.id && R().playing.includes(p.id));
  const friendRow = f => `<li class="frow">${mono(f)}${nameLink(f)}
      <div class="fidx">${esc(showIdx(idxOf(f)))}<small>index</small></div>
      <div class="fmeta">${f.ghin ? `GHIN <b class="ghin">${esc(f.ghin)}</b>` : 'No GHIN number yet'} · ${f.venmo ? 'Venmo @' + esc(f.venmo) : 'No Venmo yet'}</div>
      <div class="fact">${inRound(f) ? '<span class="chip good">In your round</span>' : `<button class="pri" data-act="frToRound" data-id="${esc(f.id)}">Add to Round</button>`}
        ${f.ghin ? `<button data-act="checkGhin" data-g="${esc(f.ghin)}">Check GHIN</button>` : ''}
        <button class="linkish" data-act="frUnfriend" data-fid="${esc(f.fid)}">Remove</button></div></li>`;
  const friendsCard = `
  <section class="card" id="friends-card">
    <div class="fhead"><h2>Friends</h2>${social.friends.length ? `<span class="chip">${social.friends.length}</span>` : ''}
      ${pf2.username ? '<button class="end" data-act="shareInvite">Invite to Strokes</button>' : '<a class="btn end" href="#account">Add a Username</a>'}</div>
    <form id="findForm" class="fsearch">
      <input id="frQ" type="search" value="${esc(social.q)}" placeholder="Search by name, username or email" autocapitalize="none" aria-label="Find a friend">
      <button class="pri" type="submit">Find</button>
    </form>
    ${msg}
    ${social.results.length ? `<div class="fsec" id="results"><h3>Search Results</h3><ul class="list">${social.results.map(x => `<li class="frow">${mono(x)}${nameLine(x)}<div class="fidx">${st(x.id)}</div></li>`).join('')}</ul></div>` : ''}
    ${social.incoming.length ? `<div class="fsec"><h3>Friend Requests</h3><ul class="list">${social.incoming.map(x => `<li class="frow">${mono(x)}${nameLine(x)}<div></div>
      <div class="fact"><button class="pri" data-act="frAccept" data-fid="${esc(x.id)}">Accept</button><button class="linkish" data-act="frRemove" data-fid="${esc(x.id)}">Decline</button></div></li>`).join('')}</ul></div>` : ''}
    <div class="fsec">${social.incoming.length || social.results.length ? '<h3>Your Friends</h3>' : ''}
      ${social.friends.length ? `<ul class="list">${social.friends.map(friendRow).join('')}</ul>`
        : `<div class="fempty">No friends yet. ${pf2.username ? 'Tap <b>Invite to Strokes</b> and text the link: anyone who signs up from it is added here.' : 'Add a username in Account, then invite your group.'}</div>`}</div>
    ${(social.suggest || []).filter(x => !(S.hideSuggest || []).includes(x.id)).length ? `<div class="fsec" id="suggest"><h3>People You May Know</h3><ul class="list">${social.suggest.filter(x => !(S.hideSuggest || []).includes(x.id)).map(x => `<li class="frow">${mono(x)}<div class="fname">${esc(x.display_name || 'Golfer')}<small>${x.username ? '@' + esc(x.username) + ' · ' : ''}${esc(x.reason)}</small></div><div></div>
      <div class="fact">${st(x.id)}<button class="linkish" data-act="hideSuggest" data-id="${esc(x.id)}" aria-label="Hide ${esc(x.display_name || 'this suggestion')}">Hide</button></div></li>`).join('')}</ul></div>` : ''}
    ${social.outgoing.length ? `<div class="fsec"><h3>Waiting to Accept</h3><ul class="list">${social.outgoing.map(x => `<li class="frow">${mono(x)}${nameLine(x)}<div></div>
      <div class="fact"><button class="linkish" data-act="frRemove" data-fid="${esc(x.id)}">Cancel Request</button></div></li>`).join('')}</ul></div>` : ''}
  </section>`;
  // Groups: your foursome, family, league
  const groups = social.groups || [], meId = cloud.user?.id;
  const gmsg = social.groupMsg ? `<p class="${/sent|You're in|New link/.test(social.groupMsg) ? 'hint' : 'warn'}">${esc(social.groupMsg)}</p>` : '';
  const groupBody = g => {
    const owner = g.owner === meId, joined = g.members.filter(m => m.status === 'joined'), invited = g.members.filter(m => m.status === 'invited');
    const canAdd = social.friends.filter(f => !g.members.some(m => m.id === f.id));
    return `<div class="gbody">
      <ul class="list">${joined.map(m => `<li class="frow">${mono(m)}${nameLine(m)}<div class="fidx">${esc(showIdx(idxOf(m)))}<small>index</small></div>
        <div class="fmeta">${m.id === g.owner ? 'Owner' : 'Member'}${m.ghin ? ` · GHIN <b class="ghin">${esc(m.ghin)}</b>` : ''}${m.venmo ? ' · Venmo @' + esc(m.venmo) : ''}</div>
        ${owner && m.id !== meId ? `<div class="fact"><button class="linkish" data-act="grRemove" data-g="${g.id}" data-f="${m.id}">Remove</button></div>` : ''}</li>`).join('')}</ul>
      ${invited.length ? `<p class="hint">Invited: ${invited.map(m => esc(m.display_name || 'Golfer')).join(', ')}</p>` : ''}
      <div class="row" style="margin:10px 0"><button class="pri" data-act="grToRound" data-g="${g.id}">Add Group to Round</button><button data-act="grShare" data-g="${g.id}">Invite with a Link</button></div>
      ${canAdd.length ? `<details class="gadd"><summary>Invite friends on Strokes (${canAdd.length})</summary><ul class="list">${canAdd.map(f => `<li class="frow">${mono(f)}${nameLine(f)}<div></div>
        <div class="fact"><button data-act="grInvite" data-g="${g.id}" data-f="${f.id}">Invite</button></div></li>`).join('')}</ul></details>` : ''}
      <div class="row" style="margin-top:10px">${owner ? `<label class="f" style="flex:1 1 200px">Group name<input data-grname="${g.id}" value="${esc(g.name)}" maxlength="40"></label>
        <button class="linkish" data-act="grNewLink" data-g="${g.id}">Reset Link</button><button class="linkish end" data-act="grDelete" data-g="${g.id}">Delete Group</button>` : `<button class="linkish end" data-act="grLeave" data-g="${g.id}">Leave Group</button>`}</div>
    </div>`;
  };
  const groupsCard = `
  <section class="card" id="groups-card">
    <div class="fhead"><h2>Groups</h2>${groups.filter(g => g.mine === 'joined').length ? `<span class="chip">${groups.filter(g => g.mine === 'joined').length}</span>` : ''}
      <button class="end" data-act="grNew">+ New Group</button></div>
    ${social.groupNew ? `<form id="groupForm" class="fsearch"><input id="grName" maxlength="40" placeholder="Saturday foursome, Family, League…" aria-label="Group name" autofocus><button class="pri" type="submit">Create</button></form>` : ''}
    ${gmsg}
    ${groups.length ? groups.map(g => g.mine === 'invited'
      ? `<div class="grow invited"><div class="gname"><b>${esc(g.name)}</b><small>${esc(g.ownerName || (g.members.find(m => m.id === g.owner) || {}).display_name || 'A friend')} invited you${g.count ? ` · ${g.count} member${g.count === 1 ? '' : 's'}` : ''}</small></div>
          <div class="fact"><button class="pri" data-act="grAccept" data-g="${g.id}">Join</button><button class="linkish" data-act="grLeave" data-g="${g.id}">Decline</button></div></div>`
      : `<div class="grow ${social.groupOpen === g.id ? 'open' : ''}"><button class="ghead" data-act="grOpen" data-g="${g.id}" aria-expanded="${social.groupOpen === g.id}">
          <span class="gname"><b>${esc(g.name)}</b><small>${g.members.filter(m => m.status === 'joined').map(m => esc(short(m.display_name || 'Golfer'))).join(', ')}</small></span>
          <span class="gcount">${g.members.filter(m => m.status === 'joined').length}</span></button>
          ${social.groupOpen === g.id ? groupBody(g) : ''}</div>`).join('')
      : '<div class="fempty">Make a group for the people you play with most: your Saturday foursome, family, a league. Then add the whole group to a round in one tap.</div>'}
  </section>`;
  return { profileCard, friendsCard, groupsCard };
}

