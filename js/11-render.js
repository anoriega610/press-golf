// Strokes · Render and routing: tabs live in the URL hash
// Part of the app script, loaded in order by index.html (all files share one scope).
// Filled in by 18-boot.js once every file has loaded (the views live in several files)
const VIEWS = {};
// Invite link page: add yourself to someone's round
function joinCardHtml() {
  const done = store.get('strokes-joined-' + live.code), st = live.data.state || {}, pf = prof(), host = esc(st.host || 'Your friend');
  const sc = st.round?.sched, when = schedAt(sc), course = st.round?.courseName || live.data.course || '';
  const whenLine = when ? `<p class="jwhen"><b>${esc(fmtDay(when))}</b> · ${esc(fmtTime(when))} · ${esc(course)}</p>${sc.notes ? `<p class="hint" style="margin:0 0 8px">${esc(sc.notes)}</p>` : ''}${weatherLine(st.round)}` : '';
  if (done) return `<section class="card"><h2>You're in ✓</h2>${whenLine}<p class="hint" style="margin:2px 0 0">${host} can see you in the player list. This page shows the scorecard and games once the round starts.</p>
    ${when ? calLinks(live.code, sc, course) : ''}</section>${voteCard(st, done)}<section class="card">${getAppCard()}</section>`;
  if (store.get('strokes-out-' + live.code)) return `<section class="card"><h2>Got It</h2>${whenLine}<p class="hint" style="margin:2px 0 0">${host} will see you can't make it. Changed your mind? <button class="linkish" data-act="joinUndoOut">Join After All</button></p></section>`;
  if (live.data.status !== 'live') return '';
  const spots = (st.players || []).filter(p => !p.friendId && p.id !== st.hostId), started = !!st.round?.started;
  if (live.claim === undefined && spots.length && started) live.claim = null;
  const pick = spots.length ? `<fieldset class="claimset"><legend>${started ? 'The round already started. Which spot is yours?' : 'Already on the card?'}</legend>
    ${spots.map(p => `<label class="claimopt ${live.claim === p.id ? 'on' : ''}"><input type="radio" name="jnClaim" value="${esc(p.id)}" ${live.claim === p.id ? 'checked' : ''}> I'm <b>${esc(p.name)}</b>${(st.round?.scores?.[p.id] || []).some(x => x != null) ? ` <small>${(st.round.scores[p.id] || []).filter(x => x != null).length} holes scored, kept for you</small>` : ''}</label>`).join('')}
    <label class="claimopt ${!live.claim ? 'on' : ''}"><input type="radio" name="jnClaim" value="" ${!live.claim ? 'checked' : ''}> I'm someone new</label></fieldset>` : '';
  const head = `<section class="card"><h2>${host} Invited You to Play</h2>${whenLine || `<p class="hint" style="margin:2px 0 10px">${esc(course)}${started ? ' · in progress' : ''}.</p>`}${pick}`;
  const err = live.joinErr ? `<p class="warn">${esc(live.joinErr)}</p>` : '';
  const out = when ? '<button type="button" class="linkish" data-act="joinDecline" style="margin-top:10px">Can\'t Make It</button>' : '';
  // Signed in: one tap, from your profile
  if (cloud.user && !live.guestForm) return `${head}
    <div class="frow me"><span class="mono" aria-hidden="true">${esc((pf.name || '?')[0].toUpperCase())}</span><div class="fname">${esc(pf.name || 'You')}${pf.username ? `<small>@${esc(pf.username)}</small>` : ''}</div>
      <div class="fidx">${esc(showIdx(pf.index))}<small>index</small></div><div class="fmeta">${pf.venmo ? 'Venmo @' + esc(pf.venmo) : 'Add Venmo in Account for one-tap payouts'}</div></div>
    <button class="pri tall" data-act="joinAsMe" ${live.joining ? 'disabled' : ''}>${live.joining ? 'Adding…' : live.claim ? 'Take My Spot' : when ? `I'm in` : 'Join the Round'}</button>
    <div class="row" style="margin-top:6px">${out}<button class="linkish" data-act="joinGuestForm">Not You? Join as a Guest</button></div>${err}</section>`;
  return `${head}<p class="hint" style="margin:0 0 10px">Join as a guest:</p>
    <form id="joinForm" class="grid2">
      <label class="f">First name<input id="jnFirst" value="${esc(cloud.user ? pf.first || splitName(pf.name)[0] : live.jf || '')}" maxlength="30" autocomplete="given-name" required></label>
      <label class="f">Last name<input id="jnLast" value="${esc(cloud.user ? pf.last || splitName(pf.name)[1] : live.jl || '')}" maxlength="30" autocomplete="family-name" required></label>
      <label class="f">Handicap index<input id="jnIdx" inputmode="decimal" value="${esc(cloud.user && pf.index != null ? showIdx(pf.index) : '')}" placeholder="e.g. 14.2"></label>
      <label class="f">Venmo username<input id="jnVenmo" value="${esc(cloud.user ? pf.venmo || '' : '')}" placeholder="optional"></label>
      <label class="f" style="grid-column:1/-1">GHIN number<input id="jnGhin" inputmode="numeric" maxlength="10" value="${esc(cloud.user ? pf.ghin || '' : '')}" placeholder="optional, so the host can check your index"></label>
      <button class="pri" style="grid-column:1/-1" type="submit" ${live.joining ? 'disabled' : ''}>${live.joining ? 'Adding…' : live.claim ? 'Take My Spot' : when ? "I'm in" : 'Add Me to the Round'}</button>
    </form>${out}${err}
    <p class="hint" style="margin:6px 0 0">By joining you agree to the <a href="${appUrl()}#terms" target="_blank" rel="noopener">Terms</a> and <a href="${appUrl()}#privacy" target="_blank" rel="noopener">Privacy Policy</a>.</p>
    ${cloud.user ? '' : `<div class="orline"><span>or</span></div>
    <p class="hint" style="margin:0 0 8px">Use a free Strokes account: your handicap and Venmo fill in, the round shows up in your app, and you get the payout summary.</p>
    <div class="grid2"><button data-act="joinWithAccount" data-m="signin">Sign In</button><button class="pri" data-act="joinWithAccount" data-m="signup">Create an Account</button></div>`}</section>`;
}
// After "I'm in": vote on the host's shortlist of games
function voteCard(st, pid) {
  const opts = (st.round?.sched?.vote || []).filter(k => GAMES[k]); if (!opts.length || st.round?.started) return '';
  const mine = live.myVote ?? (st.votes || {})[pid] ?? [], saved = (st.votes || {})[pid], n = Object.keys(st.votes || {}).length;
  return `<section class="card"><h2>Vote on the Games</h2><p class="hint" style="margin:2px 0 10px">${esc(st.host || 'The host')} wants to know what everyone wants to play. Pick as many as you like (up to 6).</p>
    <div class="votepick">${opts.map(k => `<label class="chk ${mine.includes(k) ? 'on' : ''}"><input type="checkbox" data-myvote="${k}" ${mine.includes(k) ? 'checked' : ''}> <span><b>${esc(GAMES[k].name)}</b><small>${esc(gamePlayers(GAMES[k]))} · ${esc(GAMES[k].blurb.split('. ')[0])}.</small></span></label>`).join('')}</div>
    <div class="row" style="margin-top:10px"><button class="pri" data-act="saveVote" ${live.voting ? 'disabled' : ''}>${live.voting ? 'Saving…' : saved ? 'Update My Vote' : 'Save My Vote'}</button>
      <span class="hint end" style="margin:0">${saved ? 'Vote saved ✓ · ' : ''}${n} vote${n === 1 ? '' : 's'} in</span></div>${live.voteErr ? `<p class="warn">${esc(live.voteErr)}</p>` : ''}</section>`;
}
async function saveVote() {
  const pid = store.get('strokes-joined-' + live.code), st = live.data?.state || {};
  const picks = live.myVote ?? (st.votes || {})[pid] ?? [];
  live.voting = true; live.voteErr = ''; render();
  const { error } = await cloud.sb.rpc('round_vote', { code: live.code, pid, picks });
  live.voting = false;
  if (error) live.voteErr = error.message || 'Couldn\'t save your vote. Try again.'; else { (st.votes ||= {})[pid] = picks; live.myVote = null; ping(live.id); }
  render();
}
// "Add Strokes to your home screen" for people who just joined from a link
function getAppCard() {
  if (isInstalled()) return '';
  const how = installPrompt ? '<button class="pri" data-act="install">Add Strokes to Your Home Screen</button>'
    : isIOS() ? '<p class="hint" style="margin:4px 0 0">On iPhone: tap the <b>Share</b> button in Safari, then <b>Add to Home Screen</b>.</p>'
    : '<p class="hint" style="margin:4px 0 0">In your browser menu, choose <b>Install app</b> or <b>Add to Home screen</b>.</p>';
  return `<div class="getapp"><b>Get the app</b><p class="hint" style="margin:2px 0 6px">Strokes opens like an app from your home screen, scorecard and all.${cloud.user ? '' : ' Make a free account first so the round comes with you.'}</p>${how}
    ${cloud.user ? '' : '<button class="linkish" data-act="joinWithAccount" data-m="signup" style="margin-top:6px">Create a Free Account</button>'}</div>`;
}
// Join from your own profile (signed in)
async function joinAsMe() {
  const pf = prof(), name = pf.name || cloud.user?.user_metadata?.name || (cloud.user?.email || '').split('@')[0] || 'Player';
  live.joining = true; live.joinErr = ''; render();
  const { data, error } = await cloud.sb.rpc('round_add_player', { code: live.code, pname: name, pindex: pf.index ?? null, pvenmo: pf.venmo || '', pghin: pf.ghin || '', pclaim: live.claim || null });
  live.joining = false;
  if (error) { live.joinErr = error.message || 'Couldn\'t add you. Try again.'; return render(); }
  store.set('strokes-joined-' + live.code, data); store.set('strokes-out-' + live.code, null); ping(live.id); render();
}
async function joinDecline() {
  const name = fullName($('#jnFirst')?.value || '', $('#jnLast')?.value || '') || prof().name || '';
  if (!name) { live.joinErr = 'Add your name so they know who can\'t make it.'; return render(); }
  const { error } = await cloud.sb.rpc('round_decline', { code: live.code, pname: name });
  if (error) { live.joinErr = error.message || 'Couldn\'t send that. Try again.'; return render(); }
  store.set('strokes-out-' + live.code, '1'); ping(live.id); render();
}
async function joinPlay() {
  const first = cleanName($('#jnFirst').value), last = cleanName($('#jnLast').value), name = fullName(first, last), raw = $('#jnIdx').value.trim(), venmo = $('#jnVenmo').value.trim().replace(/^@/, ''), ghin = $('#jnGhin').value.replace(/\D/g, '');
  const index = raw === '' ? null : raw.startsWith('+') ? -parseFloat(raw.slice(1)) : parseFloat(raw);
  live.jf = first; live.jl = last;
  if (!first || !last) { live.joinErr = 'Add your first and last name so everyone knows who\'s who.'; return render(); }
  if (raw && !Number.isFinite(index)) { live.joinErr = 'Handicap index should be a number, like 14.2 (or +2.1).'; return render(); }
  live.joining = true; live.joinErr = ''; render();
  const { data, error } = await cloud.sb.rpc('round_add_player', { code: live.code, pname: name, pindex: index, pvenmo: venmo, pghin: ghin, pclaim: live.claim || null });
  live.joining = false;
  if (error) { live.joinErr = error.message || 'Couldn\'t add you. Try again.'; return render(); }
  store.set('strokes-joined-' + live.code, data); ping(live.id); render();
}
const ALIASES = { setup: 'round', play: 'round', games: 'discover' };   // old links still work
const route = () => { const h = location.hash.slice(1).split('/')[0], t = ALIASES[h] || h; return VIEWS[t] ? t : 'home'; };
const routeArg = () => decodeURIComponent(location.hash.slice(1).split('/')[1] || '');
const TAB_OF = { player: 'social', handicap: 'home', rounds: 'home', summary: 'round' };   // pages that live under another tab
function render() {
  if (!S) return;                     // nothing to draw until data has loaded
  if (location.hash === '#results') { roundMode = 'money'; history.replaceState(null, '', location.pathname + location.search + '#round'); }   // the old Pay tab
  const t = route();
  document.querySelectorAll('#tabs a').forEach(a => { const on = a.getAttribute('href') === '#' + (TAB_OF[t] || t); a.classList.toggle('on', on); on ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'); });
  const ab = $('#acctBtn');
  if (ab) { const u = cloud.user; ab.classList.toggle('in', !!u);
    ab.innerHTML = u ? esc((prof().name || u.email || u.phone || '?')[0].toUpperCase())
      : '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"/></svg>';
    ab.dataset.badge = 0;
    const stab = $('#socialTab'); if (stab) stab.dataset.badge = cloud.user ? unreadCount() : 0;
    ab.setAttribute('aria-label', u ? 'Account: ' + (u.email || u.phone || '') + (social.incoming.length ? `, ${social.incoming.length} friend request${social.incoming.length === 1 ? '' : 's'}` : '') : 'Account: sign in'); }
  $('#view').innerHTML = (t !== 'round' && t !== 'home' && t !== 'summary' && isStarted() && !inShared ? roundBar() : '') + VIEWS[t]();
  if (t === 'account') mountCaptcha();
  if (t === 'handicap') hookChart();
  rtMe(); rtRounds();
}
// Redraw for a background refresh (polling, live updates, sync) without wiping what someone is typing:
// fields they've changed keep their text, and the cursor stays where it was
function bgRender() {
  const view = $('#view'), act = document.activeElement;
  const kept = view ? [...view.querySelectorAll('input[id], textarea[id], select[id]')].filter(el =>
      /^(checkbox|radio)$/.test(el.type) ? el.checked !== el.defaultChecked
      : el.tagName === 'SELECT' ? [...el.options].some(o => o.selected !== o.defaultSelected)
      : el.value !== el.defaultValue)
    .map(el => ({ id: el.id, v: el.value, c: el.checked })) : [];
  const focus = act && view?.contains(act) && act.id ? { id: act.id, a: act.selectionStart, b: act.selectionEnd } : null;
  render();
  kept.forEach(k => { const el = document.getElementById(k.id); if (!el) return; if (/^(checkbox|radio)$/.test(el.type)) el.checked = k.c; else el.value = k.v; });
  if (focus) { const el = document.getElementById(focus.id); if (el) { el.focus(); try { if (focus.a != null) el.setSelectionRange(focus.a, focus.b); } catch (_) {} } }
}
// Re-render after the browser has moved focus, then put focus back where it was
function renderSoon() { setTimeout(() => { const id = document.activeElement?.id; render(); if (id) document.getElementById(id)?.focus(); }, 0); }
function commit() { if (inShared) return renderSoon();   // shared round: changes were already sent
  if (R().planId) stashPlan();
  S.sample = false; S.updatedAt = Date.now(); save(); renderSoon(); }

