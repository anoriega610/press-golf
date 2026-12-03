// Strokes · Events: one listener per event type, routed by data-* attributes
// Part of the app script, loaded in order by index.html (all files share one scope).
/* =========================================================
   9. EVENTS – one listener per event type, routed by data-* attributes
   ========================================================= */
document.addEventListener('change', e => sharedWrap(e, onChange));
// The sign-in email box remembers what's typed, so no redraw can empty it
document.addEventListener('input', e => { if (e.target.id === 'acEmail') cloud.email = e.target.value; if (e.target.id === 'acFirst') cloud.first = e.target.value; if (e.target.id === 'acLast') cloud.last = e.target.value; });
function onChange(e) {
  const el = e.target, d = el.dataset, r = R(), v = el.type === 'checkbox' ? el.checked : el.value;
  if (d.grname) return groupAction('rename', { g: d.grname }, el);
  if (d.sched) { const sc = r.sched || (r.sched = {});
    sc[d.sched] = d.sched === 'gap' ? Math.max(5, Math.min(20, +el.value || 10)) : el.value.trim();
    const at = sc.date && sc.time ? new Date(`${sc.date}T${sc.time}`) : null; sc.at = at && !isNaN(at) ? at.toISOString() : null;
    if (r.liveId) publishLive();
    // Save without redrawing, so the date and time pickers stay open; just update the summary and the Next button
    if (r.planId) stashPlan(); S.updatedAt = Date.now(); save();
    const sum = $('#whenSum'); if (sum) sum.innerHTML = whenSummary(sc);
    if (setupStep === 'when') { const nx = $('.stepnav .pri'), ok = !!(sc.date && sc.time); if (nx) nx.disabled = !ok; const h = $('.stepnav + .hint'); if (h) h.hidden = ok; }
    return; }
  else if (d.cupr && d.cf === 'course') { S.cup.rounds[+d.cupr].courseId = el.value || null; }
  else if (d.cupr) { const cr = S.cup.rounds[+d.cupr];
    if (d.cf === 'fmt') { cr.fmt = el.value; cr.size = CUP_FORMATS[el.value].size; cr.allow = CUP_FORMATS[el.value].allow; cr.matches = []; }
    else if (d.cf === 'size') { cr.size = +el.value; cr.matches = []; }
    else if (d.cf === 'allow') cr.allow = el.value === '' ? null : Math.max(0, Math.min(100, +el.value));
    else cr[d.cf] = Math.max(0, +el.value || 0); }
  else if (d.f) r[d.f] = ['rating', 'slope', 'allowance'].includes(d.f) ? (+v || 0) : v;
  else if (d.arr) r[d.arr][+d.i] = Math.max(+el.min, Math.min(+el.max, Math.round(+v) || +el.min));
  else if (d.cupf) { const v2 = el.value.trim().slice(0, 30); if (d.cupf === 'name') S.cup.name = v2 || 'Ryder Cup'; else S.cup.names[d.cupf === 'n1' ? 0 : 1] = v2 || (d.cupf === 'n1' ? 'Team 1' : 'Team 2'); }

  else if (d.cupm) { const m = S.cup.rounds[+d.r].matches[+d.cupm]; m[d.side][+d.slot] = el.value; }
  else if (d.friendplay) { if (v) { addFriendToGame(d.friendplay); inviteFriends([d.friendplay]); } }
  else if (d.play) { r.playing = S.players.map(p => p.id).filter(id => id === d.play ? v : r.playing.includes(id)); if (v) placeNew(d.play); else if (r.event === 'cup' && S.cup) delete S.cup.side[d.play]; }
  else if (d.p) { const p = P(d.p);
    if (d.k === 'index') { const n = parseFloat(String(v).replace('+', '')); p.index = isNaN(n) ? 0 : Math.min(54, String(v).trim().startsWith('+') ? -Math.abs(n) : n); }
    else if (d.k === 'venmo') p.venmo = String(v).replace(/^@/, '').replace(/\s/g, '');
    else p.name = String(v).trim() || 'Player'; }
  else if (d.g) { const g = r.games.find(x => x.id === d.g);
    if (d.k === 'stake') g.stake = Math.max(0, +v || 0); else g.opts[d.k.slice(4)] = v; }
  else if (d.me) { S.meId = v; applyProfileToMe(); }
  else if (d.share) S.shareRounds = !!v;
  else if (d.findable) { setFindable(!!v); return; }
  else if (d.voteopt) { const sc = R().sched; if (!sc) return; const set = new Set(sc.vote || []); v ? set.add(d.voteopt) : set.delete(d.voteopt); sc.vote = Object.keys(GAMES).filter(k => set.has(k)); }
  else if (d.myvote) { const st = live.data?.state || {}, pid = store.get('strokes-joined-' + live.code), cur = new Set(live.myVote ?? (st.votes || {})[pid] ?? []); v ? cur.add(d.myvote) : cur.delete(d.myvote); live.myVote = [...cur].slice(0, 6); return bgRender(); }
  else if (el.name === 'jnClaim') { live.claim = el.value || null; return bgRender(); }
  else if (d.editor) { const r = R(), set = new Set(r.editors || []); v ? set.add(d.editor) : set.delete(d.editor); r.editors = [...set]; }
  else if (el.name === 'lgFormat') { lg.form = readLeagueForm(); return render(); }
  else if (d.course) { if (v) applyCourse(r, findCourse(v)); else { const was = r.courseId; r.courseId = null; r.noCourse = false; if (was) r.courseName = ''; } }   // picking a course fills everything in
  else if (d.teeidx) r.teeIdx = +v;
  else if (d.ptee) { if (v === '') delete r.ptee[d.ptee]; else r.ptee[d.ptee] = +v; }
  else if (d.tee) { const t = r.tees[+d.tee];
    if (d.k === 'name') t.name = String(v).trim() || 'Tee';
    else if (d.k === 'yards') t.yards = Math.round(+v) || null;
    else t[d.k] = d.k === 'slope' ? Math.max(55, Math.min(155, Math.round(+v) || 113)) : (+v || 0); }
  else return;
  commit();
}
document.addEventListener('click', e => sharedWrap(e, onClick));
function onClick(e) {
  const b = e.target.closest('[data-act]'); if (!b) return;
  const r = R(), d = b.dataset;
  if (d.act === 'searchCourse') return runSearch($('#cq').value);   // async actions handle their own saving
  if (d.act === 'pickRemote') return pickRemote(d.id);
  if (['reset', 'signOut'].includes(d.act)) return authAction(d.act);
  if (d.act === 'deleteAccount') return deleteAccount();
  if (d.act === 'mode') { cloud.email = ($('#acEmail')?.value || cloud.email).trim(); cloud.mode = d.mode; cloud.msg = ''; return render(); }
  if (d.act === 'syncNow') return syncDown();
  if (d.act === 'linkOpen') { cloud.link = cloud.link === d.k ? '' : d.k; cloud.linkCodeSent = false; cloud.linkMsg = ''; return render(); }
  if (d.act === 'typoUse' || d.act === 'typoKeep') {
    const [pw, pw2] = cloud.pwHold || ['', '']; cloud.pwHold = null;   // the passwords typed before the question
    if (d.act === 'typoUse') cloud.email = cloud.typoFix; else cloud.typoOk = cloud.email;
    cloud.typoFix = null; cloud.msg = ''; render();
    const e1 = $('#acEmail'); if (e1) e1.value = cloud.email; if ($('#acPass')) $('#acPass').value = pw; if ($('#acPass2')) $('#acPass2').value = pw2;
    return authAction(cloud.mode === 'signup' ? 'signUp' : 'signIn'); }
  if (d.act === 'resendConfirm') return resendConfirm();
  if (d.act === 'wrongEmail') { cloud.mode = 'signup'; cloud.pendingEmail = null; cloud.email = ''; cloud.msg = ''; render(); $('#acEmail')?.focus(); return; }
  if (d.act === 'authMethod') { cloud.method = d.m; cloud.msg = ''; return render(); }
  if (d.act === 'phoneRestart') return phoneAction('restart');
  if (d.act === 'phoneResend') { cloud.codeSent = false; return phoneAction('send'); }
  if (d.act === 'frRequest') return socialAction('request', d.id);
  if (d.act === 'discShow') { disc.show = d.v; window.scrollTo(0, 0); return render(); }
  if (d.act === 'discSave') return discoverSave(d.id);
  if (d.act === 'playCourse') { const c = findCourse(d.id); if (!c || isStarted()) return; applyCourse(R(), c); S.updatedAt = Date.now(); save(); location.hash = '#round'; return; }
  if (d.act === 'homeBoard') { homeBoard = d.v; return render(); }
  if (d.act === 'openMoney') { roundMode = 'money'; location.hash = '#round'; return render(); }
  if (d.act === 'markPaid') { const e = (S.rounds || []).find(x => x.id === d.e); if (e) markPaid(e, d.k, d.v === '1'); return; }
  if (d.act === 'sumPaid') return summaryPaid(d.k, d.v === '1');
  if (d.act === 'fav') { toggleFav(d.kind, d.id); return bgRender(); }
  if (d.act === 'lgFix') { lg.fix = d.s; return render(); }
  if (d.act === 'lgFixCancel') { lg.fix = null; return render(); }
  if (d.act === 'lgCreate') { lg.creating = true; lg.msg = ''; lg.form = null; return render(); }
  if (d.act === 'lgCreateCancel') { lg.creating = false; lg.form = null; return render(); }
  if (d.act === 'lgEdit') { lg.editing = true; lg.form = null; return render(); }
  if (d.act === 'lgEditCancel') { lg.editing = false; lg.form = null; return render(); }
  if (d.act === 'lgAccept') return leagueAction('accept', d);
  if (d.act === 'lgLeave') return leagueAction('leave', d);
  if (d.act === 'lgInvite') return leagueAction('invite', { l: d.l, f: $('#lgAddPick')?.value });
  if (d.act === 'lgNewLink') return leagueAction('newLink', d);
  if (d.act === 'lgShare') { const L = (social.leagues || []).find(x => x.id === d.l); if (L) shareLeague(b, L); return; }
  if (d.act === 'lgUnscore') { confirmBox({ title: `Remove ${d.n}'s score?`, body: esc('It comes off the league leaderboard. The round itself stays in their history.'), ok: 'Remove Score' }).then(ok => ok && leagueAction('unscore', d)); return; }
  if (d.act === 'lgRemove') { confirmBox({ title: `Remove ${d.n} from the league?`, body: esc('Their scores come off the leaderboard. You can invite them back later.'), ok: 'Remove' }).then(ok => ok && leagueAction('remove', d)); return; }
  if (d.act === 'lgLeaveConfirm') { confirmBox({ title: `Leave ${d.n}?`, body: esc('Your scores come off the leaderboard. You can rejoin with the league link.'), ok: 'Leave League' }).then(ok => ok && leagueAction('leave', d)); return; }
  if (d.act === 'lgDelete') { confirmBox({ title: `Delete ${d.n}?`, body: esc('This removes the league, its leaderboard and every league score for all members. Rounds stay in everyone\'s history.'), ok: 'Delete League' }).then(ok => ok && leagueAction('delete', d)); return; }
  if (d.act === 'gjump') { e.preventDefault(); $('#gk-' + d.k.replace(/ /g, ''))?.scrollIntoView({ behavior: 'smooth', block: 'start' }); return; }
  if (d.act === 'hideSuggest') { S.hideSuggest = [...new Set([...(S.hideSuggest || []), d.id])].slice(-200); S.updatedAt = Date.now(); save(); return render(); }
  if (d.act === 'react') return feedAction('react', d.id, d.k);
  if (d.act === 'delComment') return feedAction('delComment', d.id);
  if (d.act === 'seasonAll') { seasonAll = !seasonAll; return render(); }
  if (d.act === 'resetLinks') return resetRoundLinks();
  if (d.act === 'grNewLink') { confirmBox({ title: 'Reset the group link?', ok: 'Reset link', danger: false, body: '<p>The link you shared for this group stops working. Members stay in the group.</p>' })
      .then(async okd => { if (!okd) return; const { error } = await cloud.sb.rpc('group_new_link', { gid: d.g }); social.groupMsg = error ? error.message : 'New link ready. The old one no longer works.'; await loadGroups(cloud.user.id); render(); }); return; }
  if (d.act === 'rdYear') { roundsYear = d.y; return render(); }
  if (d.act === 'rdOpen') { roundsOpen = roundsOpen === d.id ? null : d.id; return render(); }
  if (d.act === 'rdDelRound') return confirmDeleteRound(d.id);
  if (d.act === 'rdDelScore') { const h = S.history.find(x => x.id === d.id); if (!h) return;
    confirmBox({ title: 'Delete this score?', ok: 'Delete score', body: `<p><b>${esc(h.course)}</b> · ${esc(h.date)} · ${h.score}</p><ul><li>It's removed from your handicap scores and your handicap recalculates</li></ul><p class="hint" style="margin:0">This can't be undone.</p>` })
      .then(okd => { if (!okd) return; S.history = S.history.filter(x => x.id !== d.id); S.updatedAt = Date.now(); save(); render(); });
    return; }
  if (d.act === 'delRound') return confirmDeleteRound(d.id);
  if (d.act === 'delPost') {
    if (!b.dataset.armed) { b.dataset.armed = 1; b.textContent = 'Tap again'; setTimeout(() => { if (b.isConnected) { delete b.dataset.armed; b.textContent = 'Delete'; } }, 3000); return; }
    return feedAction('delPost', d.id); }
  if (d.act === 'joinRound') return feedAction('join', d.id);
  if (d.act === 'declineRound') return feedAction('decline', d.id);
  if (d.act === 'watchLive') return openLive(d.id);
  if (d.act === 'liveMode') { live.mode = d.m; return render(); }
  if (d.act === 'venmo') return openVenmo(d.u, d.t, d.a, d.n);
  if (d.act === 'openSummary') return openSummary(d.id);
  if (d.act === 'showLastSummary') { summary.kind = 'local'; return; }
  if (d.act === 'payAll') {
    let items = [];
    if (d.src === 'summary' && route() === 'summary') {
      const sm = summary.kind === 'live' ? summarize(summary.data.state) : summarize(S.lastSummary.state);
      const mine = summary.kind === 'live' ? sm.players.find(p => p.friendId === cloud.user?.id)?.id : S.meId, date = summary.kind === 'live' ? summary.data.date : S.lastSummary.date;
      items = sm.tx.filter(t => t.from.id === mine && t.to.venmo).map(t => ({ user: t.to.venmo, name: t.to.name, amt: t.amt, note: `Strokes · ${sm.course} · ${date}` }));
    } else {
      const c = makeCtx(), tx = settle(runAll(c).totals);
      items = tx.filter(t => t.from === S.meId && P(t.to).venmo).map(t => ({ user: P(t.to).venmo, name: P(t.to).name, amt: t.amt, note: `Strokes · ${R().courseName} · ${today()}` }));
    }
    payQ = { items, i: 0 }; window.scrollTo(0, 0); return render();
  }
  if (d.act === 'payNext' && payQ) { const it = payQ.items[payQ.i]; payQ.i++; render(); return openVenmo(it.user, 'pay', it.amt, it.note); }
  if (d.act === 'paySkip' && payQ) { payQ.i++; return render(); }
  if (d.act === 'payStop') { payQ = null; return render(); }
  if (d.act === 'checkGhin') return checkGhin(d.g);
  if (d.act === 'joinDecline') return joinDecline();
  if (d.act === 'joinAsMe') return joinAsMe();
  if (d.act === 'saveVote') return saveVote();
  if (d.act === 'pushOn') return pushOn();
  if (d.act === 'pushOff') return pushOff();
  if (d.act === 'joinGuestForm') { live.guestForm = true; return render(); }
  if (d.act === 'joinWithAccount') { store.set('strokes-joinplay', live.code); cloud.mode = d.m === 'signin' ? 'signin' : 'signup'; cloud.msg = ''; location.hash = '#account'; return; }
  if (d.act === 'joinUndoOut') { store.set('strokes-out-' + live.code, null); return render(); }
  if (d.act === 'shareInvite') return shareInvite(b);
  if (d.act === 'shareLink') return shareRoundLink(b, d.k);
  if (d.act === 'joinByCode') return joinByCode(live.code);
  if (d.act === 'joinAfterSignup') { store.set('strokes-join', live.code); cloud.mode = 'signup'; cloud.msg = ''; location.hash = '#account'; return; }
  if (d.act === 'liveSummary') { summary.kind = 'live'; summary.id = live.data.id; summary.err = ''; summary.data = { date: (live.data.updated_at || '').slice(0, 10), state: live.data.state }; location.hash = '#summary'; return; }
  if (d.act === 'shareSummary') {
    const sm = summary.kind === 'live' ? summarize(summary.data.state) : summarize(S.lastSummary.state);
    const text = summaryText(sm, summary.kind === 'live' ? summary.data.date : S.lastSummary.date);
    if (navigator.share) { navigator.share({ title: 'Strokes round summary', text }).catch(() => {}); return; }
    navigator.clipboard?.writeText(text).then(() => b.textContent = 'Copied. Paste it in your group chat', () => b.textContent = "Couldn't copy here");
    return; }
  if (d.act === 'grNew') { social.groupNew = !social.groupNew; social.groupMsg = ''; render(); $('#grName')?.focus(); return; }
  if (d.act === 'grOpen') { social.groupOpen = social.groupOpen === d.g ? null : d.g; social.groupMsg = ''; return render(); }
  if (d.act === 'grInvite') { b.disabled = true; return groupAction('invite', d); }
  if (d.act === 'grAccept') { social.groupOpen = d.g; return groupAction('accept', d); }
  if (d.act === 'grLeave') return groupAction('leave', d);
  if (d.act === 'grRemove') return groupAction('remove', d);
  if (d.act === 'grDelete') { const g = social.groups.find(x => x.id === d.g);
    confirmBox({ title: `Delete ${g?.name || 'this group'}?`, ok: 'Delete group', body: '<p>The group is removed for everyone in it, and its link stops working. Nobody loses their account, friends or rounds.</p><p class="hint" style="margin:0">This can\'t be undone.</p>' })
      .then(okd => { if (okd) groupAction('delete', d); }); return; }
  if (d.act === 'grShare') return shareGroup(b, social.groups.find(g => g.id === d.g));
  if (d.act === 'grToRound') { if (isStarted()) editing = true; addGroupToGame(d.g); inviteFriends(social.groups.find(g => g.id === d.g)?.members.filter(m => m.status === 'joined' && social.friends.some(f => f.id === m.id)).map(m => m.id) || []);
    setupStep = R().sched && !planSetup() ? setupStep : 'players'; commit(); location.hash = '#round'; return; }
  if (d.act === 'grAddPlay') { addGroupToGame(d.g); return commit(); }
  if (d.act === 'roundNoticeOk') { roundNotice = ''; return render(); }
  if (d.act === 'frToRound') { addFriendToGame(d.id); inviteFriends([d.id]); if (isStarted()) editing = true; setupStep = 'players'; commit(); location.hash = '#round'; return; }
  if (d.act === 'frAccept') return socialAction('accept', d.fid);
  if (d.act === 'frRemove') return socialAction('remove', d.fid);
  if (d.act === 'frUnfriend') {
    if (!b.dataset.armed) { b.dataset.armed = 1; b.textContent = 'Tap again'; setTimeout(() => { if (b.isConnected) { delete b.dataset.armed; b.textContent = 'Remove'; } }, 3000); return; }
    return socialAction('remove', d.fid); }
  if (d.act === 'install') { installPrompt?.prompt(); installPrompt?.userChoice.finally(() => { installPrompt = null; render(); }); return; }
  switch (d.act) {
    case 'addPlayer': { const id = uid(); S.players.push({ id, name: '', index: 18, venmo: '' }); r.playing.push(id); r.scores[id] = HOLES.map(() => null); placeNew(id); pEdit = id; render(); setTimeout(() => $('#pn-' + id)?.focus(), 30); return; }
    case 'catchUpOpen': catchUpOpen = d.p; render(); return;
    case 'catchUpClose': catchUpOpen = null; render(); return;
    case 'catchUpSave': case 'catchUpPar': { const a = r.scores[d.p] ||= HOLES.map(() => null);
      document.querySelectorAll('.catchup [data-cu]').forEach(inp => { const h = +inp.dataset.cu, v = parseInt(inp.value, 10);
        if (d.act === 'catchUpPar') a[h] = r.pars[h]; else if (v >= 1 && v <= 15) a[h] = v; });
      catchUpOpen = null; break; }
    case 'pEdit': pEdit = pEdit === d.id ? null : d.id; render(); return;
    case 'delPlayer': S.players = S.players.filter(p => p.id !== d.id); r.playing = r.playing.filter(i => i !== d.id); delete r.scores[d.id];
      if (r.team) delete r.team[d.id]; if (r.group) delete r.group[d.id]; if (S.cup) delete S.cup.side[d.id]; r.games.forEach(g => { if (g.who) g.who = g.who.filter(i => i !== d.id); }); break;
    case 'addGame': { if (r.games.some(x => x.type === (d.t || $('#addType')?.value))) return;   // each game once
      const g = newGame(d.t || $('#addType')?.value); const w = defaultWho(g.type); if (w.length) g.who = w; r.games.push(g); break; }
    case 'newPlan': newPlan(); location.hash = '#round'; window.scrollTo(0, 0); break;
    case 'useVote': { const have = new Set(r.games.map(g => g.type)); voteTally(r).filter(([k]) => !have.has(k)).slice(0, 3).forEach(([k]) => r.games.push(newGame(k))); fixGames(); break; }
    case 'newDraft': newDraft(); location.hash = '#round'; window.scrollTo(0, 0); break;
    case 'playAgain': playAgain(); location.hash = '#round'; window.scrollTo(0, 0); break;
    case 'playContinue': r.drafting = true; window.scrollTo(0, 0); break;
    case 'playCancel': if (r.sched) { stashPlan(); S.round = cleanRound(); S.liveSync = null; setupStep = 'players'; } else r.drafting = false; window.scrollTo(0, 0); break;   // a scheduled round stays saved
    case 'planOpen': if (!openPlan(d.id)) return; R().sched.view = 'invite'; setupStep = 'when'; location.hash = '#round'; window.scrollTo(0, 0); break;
    case 'planSetup': if (!openPlan(d.id)) return; { const rr = R(); rr.sched.view = 'setup';
      if (P(S.meId) && !rr.playing.includes(S.meId)) { rr.playing.unshift(S.meId); rr.scores[S.meId] = HOLES.map(() => null); }
      setupStep = 'players'; } fixGames(); location.hash = '#round'; window.scrollTo(0, 0); break;
    case 'planStart': if (!openPlan(d.id)) return; S.plans = plans().filter(x => x.id !== d.id); R().planId = null; R().started = true; editing = false; roundMode = 'enter'; R().hole = 0;
      inviteFriends(friendIdsInRound()); location.hash = '#round'; window.scrollTo(0, 0); break;
    case 'planShare': if (!openPlan(d.id)) return; commit(); return shareRoundLink(b, 'join');
    case 'planCancel':
      if (!b.dataset.armed) { b.dataset.armed = 1; b.textContent = 'Tap again to cancel'; setTimeout(() => { if (b.isConnected) { delete b.dataset.armed; b.textContent = 'Cancel round'; } }, 3000); return; }
      cancelPlan(d.id); return;
    case 'planDone': if (planSetup()) R().sched.ready = true; stashPlan(); S.round = cleanRound(); S.liveSync = null; setupStep = 'players'; location.hash = '#home'; break;
    case 'planCal': return planCalendar(b);
    case 'step':
      setupStep = d.s;
      if (d.s === 'teams' && r.teamMode === 'teams' && !r.teamsManual) autoTeams();
      if (d.s === 'cup' && S.cup && !S.cup.sidesManual) { S.cup.side = balanceTeams(cupPlayers(), 2); S.cup.rounds.forEach(x => { if (!x.result) x.matches = []; }); }
      if (d.s === 'pairings' && isMulti() && r.event !== 'cup' && makeCtx().ids.some(i => !(r.group || {})[i])) shuffleGroups();
      window.scrollTo(0, 0); break;
    case 'cupSide': S.cup.side[d.p] = +d.v; S.cup.sidesManual = true; S.cup.rounds.forEach(x => { if (!x.result) x.matches = []; }); break;
    case 'cupAutoSides': { S.cup.side = balanceTeams(cupPlayers(), 2); S.cup.sidesManual = false; S.cup.rounds.forEach(x => { if (!x.result) x.matches = []; }); break; }
    case 'cupAddRound': { const f = ['fourball', 'foursomes', 'singles', 'scramble', 'modstable'][S.cup.rounds.length % 5], last = S.cup.rounds[S.cup.rounds.length - 1];
      if (S.cup.rounds.length < 8) S.cup.rounds.push({ id: uid(), fmt: f, size: CUP_FORMATS[f].size, win: 1, halve: 0.5, allow: CUP_FORMATS[f].allow, matches: [], result: null, courseId: last?.courseId || R().courseId || null });
      if (S.cup.status === 'done') S.cup.status = 'live'; relabelCup(); break; }
    case 'cupDelRound': { const k = +d.r, cr = S.cup.rounds[k];
      if (!cr || cr.result || cupLive(k) || S.cup.rounds.length < 2) return;
      confirmBox({ title: `Cut round ${k + 1}?`, body: esc(`${CUP_FORMATS[cr.fmt].name}${findCourse(cr.courseId) ? ' at ' + findCourse(cr.courseId).name : ''} comes off the schedule, along with its pairings. Played rounds don't change.`), ok: 'Cut Round' })
        .then(ok => { if (!ok) return; S.cup.rounds.splice(k, 1); if (R().cup && R().cup.idx > k) R().cup.idx--; relabelCup(); if (cupNext() < 0 && S.cup.rounds.every(x => x.result)) S.cup.status = 'done'; commit(); });
      return; }
    case 'editCup': editing = true; setupStep = 'cup'; window.scrollTo(0, 0); render(); return;
    case 'cupEdit': if (isStarted() && r.cup) editing = true; else r.event = 'cup'; setupStep = 'cup'; location.hash = '#round'; window.scrollTo(0, 0); break;
    case 'cupRounds': { const n = +d.v, cur = S.cup.rounds; const keep = cur.filter((x, k) => k < n || x.result);
      while (keep.length < n) { const f = ['fourball', 'foursomes', 'singles', 'scramble', 'modstable'][keep.length % 5]; keep.push({ id: uid(), fmt: f, size: CUP_FORMATS[f].size, win: 1, halve: 0.5, allow: CUP_FORMATS[f].allow, matches: [], result: null }); }
      S.cup.rounds = keep; break; }
    case 'cupAddMatch': { const cr = S.cup.rounds[+d.r], n = cr.size || 1; cr.matches.push({ a: Array(n).fill(''), b: Array(n).fill('') }); break; }
    case 'cupDelMatch': S.cup.rounds[+d.r].matches.splice(+d.v, 1); break;
    case 'cupAutoPair': cupAutoPair(cupNext()); break;
    case 'cupStart': if (!startCupRound()) return; editing = false; window.scrollTo(0, 0); break;
    case 'cupNew': r.playing = S.players.map(p => p.id).filter(i => r.playing.includes(i) || (S.cup && S.cup.side[i])); S.cup = newCup(); r.event = 'cup'; setupStep = 'players'; location.hash = '#round'; break;
    case 'cupGo': if (!isStarted()) { r.event = 'cup'; setupStep = 'pairings'; } location.hash = '#round'; break;
    case 'pickHow': {   // Foursome, Multi-group, a league round or the Ryder Cup
      if (b.disabled) return;
      if (d.v === 'cup') { r.event = 'cup'; r.leagueId = null;
        if (!S.cup || S.cup.status === 'done') S.cup = newCup(); else { r.playing = cupPlayers(); r.playing.forEach(i => r.scores[i] ||= HOLES.map(() => null)); }
        setupStep = S.cup.rounds.some(x => x.result) ? 'pairings' : 'cup'; window.scrollTo(0, 0); break; }
      const n = makeCtx().ids.length;
      r.event = 'single'; r.leagueId = d.v === 'league' ? d.league : null;
      r.format = d.v === 'multi' || (d.v === 'league' && n > 5) ? 'multi' : 'four';
      if (r.format === 'multi') { r.groupN ||= 2; r.group ||= {}; if (!makeCtx().ids.some(i => r.group[i])) autoGroups(); }
      fixGames(); setupStep = 'course'; window.scrollTo(0, 0); break; }
    case 'pickEvent':
      if (d.e === 'cup') { r.event = 'cup';
        if (!S.cup || S.cup.status === 'done') S.cup = newCup(); else { r.playing = cupPlayers(); r.playing.forEach(i => r.scores[i] ||= HOLES.map(() => null)); }
        setupStep = S.cup.rounds.some(x => x.result) ? 'pairings' : 'cup'; }
      else { r.event = 'single'; r.leagueId = d.league || null; setupStep = 'course'; }
      if (d.e === 'cup') r.leagueId = null;
      window.scrollTo(0, 0); break;
    case 'shuffleGroups': shuffleGroups(); fixGames(); break;
    case 'setTee': if (d.p === '*') { r.teeIdx = +d.i; r.ptee = {}; } else r.ptee[d.p] = +d.i; break;
    case 'cupShuffle': cupPairAll(false); break;
    case 'pickFormat':
      if (b.disabled) return;
      r.format = d.f === 'multi' ? 'multi' : 'four';
      if (r.format === 'multi') { r.groupN ||= 2; r.group ||= {}; if (!makeCtx().ids.some(i => r.group[i])) autoGroups(); }
      fixGames(); setupStep = r.sched ? 'course' : 'event'; window.scrollTo(0, 0); break;
    case 'teamMode': r.teamMode = d.v; if (d.v === 'teams') { r.teamN ||= 2; r.team ||= {}; const ids = makeCtx().ids; if (ids.some(i => !r.team[i])) autoTeams(); } break;
    case 'teamN': r.teamN = +d.v; r.team ||= {}; makeCtx().ids.forEach((i, k) => { if (!r.team[i] || r.team[i] > r.teamN) r.team[i] = (k % r.teamN) + 1; }); break;
    case 'groupN': r.groupN = +d.v; r.group ||= {}; makeCtx().ids.forEach((i, k) => { if (!r.group[i] || r.group[i] > r.groupN) r.group[i] = (k % r.groupN) + 1; }); fixGames(); break;
    case 'setTeamP': (r.team ||= {})[d.p] = +d.v; r.teamsManual = true; break;
    case 'setGroup': (r.group ||= {})[d.p] = +d.v; fixGames(); break;
    case 'autoTeams': autoTeams(); fixGames(); break;
    case 'autoGroups': autoGroups(); fixGames(); break;
    case 'gameWho': { const g = r.games.find(x => x.id === d.g), all = makeCtx().ids;
      let w = (g.who || []).length ? g.who.filter(i => all.includes(i)) : [...all];
      w = w.includes(d.p) ? w.filter(i => i !== d.p) : all.filter(i => w.includes(i) || i === d.p);
      g.who = w.length === all.length ? [] : w; break; }
    case 'gameWhoAll': r.games.find(x => x.id === d.g).who = []; break;
    case 'gameWhoGroup': { const g = r.games.find(x => x.id === d.g), all = makeCtx().ids; g.who = all.filter(i => groupOf(i) === +d.v); if (g.who.length === all.length) g.who = []; break; }
    case 'grp': viewGroup = d.v === 'all' ? 'all' : +d.v; render(); return;
    case 'bbb': { const k = `b:${d.g}:${r.hole}:${d.k}`; r.picks ||= {}; if (r.picks[k] === d.pick) delete r.picks[k]; else r.picks[k] = d.pick; break; }
    case 'setTeam': {   // put this player on the team; if that team now has 3, the other player moves over
      const g = r.games.find(x => x.id === d.g), c = makeCtx(), [A, B] = teamsFor(c, g), want = +d.t;
      const teams = {}; A.forEach(i => teams[i] = 1); B.forEach(i => teams[i] = 2);
      if (teams[d.p] === want) return;
      teams[d.p] = want;
      const full = c.ids.filter(i => teams[i] === want && i !== d.p);
      if (full.length > 1) teams[full[full.length - 1]] = want === 1 ? 2 : 1;
      g.opts.teams = teams; delete g.opts.partner; break; }
    case 'addFriend': { const v = $('#friendPick')?.value; if (!v) return; addFriendToGame(v); inviteFriends([v]); break; }
    case 'delGame': r.games = r.games.filter(g => g.id !== d.id); break;
    case 'addTee': r.tees.push({ name: 'New tee', rating: 70, slope: 120, yards: null, holes: null }); break;
    case 'delTee': { const i = +d.i; r.tees.splice(i, 1);
      if (r.teeIdx >= r.tees.length) r.teeIdx = 0;
      for (const k in r.ptee) { if (r.ptee[k] === i) delete r.ptee[k]; else if (r.ptee[k] > i) r.ptee[k]--; } break; }
    case 'pickFavCourse': { const fc = findCourse(d.id); if (fc) applyCourse(r, fc); break; }
    case 'favThisCourse': {   // a course typed in by hand: keep a copy in My courses, then star it
      const mine = S.myCourses ||= [], id = 'my-' + uid();
      S.myCourses = [{ id, name: r.courseName || 'My course', city: 'My courses', par: [...r.pars], si: [...r.si], tees: JSON.parse(JSON.stringify(r.tees)) }, ...mine]; r.courseId = id;
      S.favCourses = [id, ...(S.favCourses || [])].slice(0, 50); break; }
    case 'saveCourse': {   // store a copy of the current course in My courses
      const mine = S.myCourses ||= [];
      const id = mine.some(c => c.id === r.courseId) ? r.courseId : 'my-' + uid();
      const course = { id, name: r.courseName, city: 'My courses', par: [...r.pars], si: [...r.si], tees: JSON.parse(JSON.stringify(r.tees)) };
      S.myCourses = [course, ...mine.filter(c => c.id !== id)]; r.courseId = id;
      b.textContent = 'Saved ✓'; break; }
    case 'forgetCourse': S.myCourses = (S.myCourses || []).filter(c => c.id !== r.courseId); r.courseId = null; break;
    case 'newRound':
      if (!b.dataset.armed) { b.dataset.armed = 1; b.textContent = 'Tap again to clear'; setTimeout(() => { if (b.isConnected) { delete b.dataset.armed; b.textContent = 'Clear scores'; } }, 3000); return; }
      archiveRound(); r.scores = {}; r.wolf = {}; r.picks = {}; r.hole = 0; r.started = false; setupStep = 'players'; location.hash = '#round'; break;
    case 'finishRound':
      if (R().liveId && cloud.user && !b.dataset.pulled) { b.dataset.pulled = 1; b.textContent = 'Getting the last scores…'; pullHostRound().finally(() => { finishRoundNow(); commit(); }); return; }
      finishRoundNow(); break;
    case 'startRound':
      if (r.planId) { S.plans = plans().filter(x => x.id !== r.planId); r.planId = null; }   // a scheduled round becomes today's round
      r.started = true; editing = false; roundMode = 'enter'; if (!anyScores()) r.hole = 0; window.scrollTo(0, 0); inviteFriends(friendIdsInRound()); break;
    case 'editSetup': editing = true; setupStep = 'players'; window.scrollTo(0, 0); render(); return;
    case 'backToScoring': editing = false; window.scrollTo(0, 0); render(); return;
    case 'rmode': roundMode = d.m; render(); return;
    case 'discardRound':
      if (!b.dataset.armed) { b.dataset.armed = 1; b.textContent = 'Tap again to discard'; setTimeout(() => { if (b.isConnected) { delete b.dataset.armed; b.textContent = 'Discard round'; } }, 3000); return; }
      closeLive('cancelled'); if (r.cup) endCupRound(false); else setupStep = 'players';
      if (r.rid) S.history = S.history.filter(h => h.rid !== r.rid);   // a discarded round takes its posted score with it
      r.scores = {}; r.wolf = {}; r.picks = {}; r.hole = 0; r.started = false; r.rid = null; editing = false; if (!r.cup) { freshAfterRound(); r.noCourse = true; r.drafting = false; } window.scrollTo(0, 0); break;
    case 'go': {
      if (d.fill) { const c = makeCtx(), vg = curGroup(c), vis = isMulti() && vg !== 'all' ? c.ids.filter(i => groupOf(i) === vg) : c.ids;   // keep par for anyone not changed
        vis.forEach(i => { const a = r.scores[i] ||= HOLES.map(() => null); if (a[r.hole] == null) a[r.hole] = r.pars[r.hole]; }); }
      if (+d.h > 17) { roundMode = 'money'; window.scrollTo(0, 0); break; }   // after 18: the money
      r.hole = Math.max(0, Math.min(17, +d.h)); break; }
    case 'sc': { const a = r.scores[d.p] ||= HOLES.map(() => null), cur = a[r.hole];
      const n = (cur ?? r.pars[r.hole]) + +d.d;   // starts from par
      a[r.hole] = Math.max(1, Math.min(15, n)); break; }
    case 'scPar': { const a = r.scores[d.p] ||= HOLES.map(() => null); if (a[r.hole] == null) a[r.hole] = r.pars[r.hole]; break; }
    case 'wolf': { if (!d.g) { r.wolf[r.hole] = r.wolf[r.hole] === d.pick ? undefined : d.pick; break; }
      const k = `w:${d.g}:${r.hole}`, cur = wolfPick({ id: d.g }, r.hole); r.picks ||= {};
      if (cur === d.pick) { delete r.picks[k]; if (r.wolf?.[r.hole]) delete r.wolf[r.hole]; } else r.picks[k] = d.pick; break; }
    case 'postRound': { const me = P(S.meId), tee = teeOf(me.id), ch = courseHcp(me.index, tee, r.pars);
      const adj = sum(HOLES.map(h => Math.min(gross(me.id, h), r.pars[h] + 2 + Math.max(0, strokesOn(ch, r.si[h])))));
      r.rid ||= uid(); S.history = S.history.filter(h => h.rid !== r.rid);   // posting again replaces the earlier score from this round
      S.history.push({ id: uid(), rid: r.rid, date: today(), course: `${r.courseName} · ${tee.name}`, rating: tee.rating, slope: tee.slope, score: adj });
      location.hash = '#handicap'; break; }
    case 'applyIdx': { const c = calcIndex([...S.history].sort((a, b) => a.date < b.date ? -1 : 1)); prof().index = c.index; prof().updatedAt = Date.now(); applyProfileToMe(); if (cloud.user) pushProfile(); location.hash = '#account'; break; }
    case 'delHist': S.history = S.history.filter(x => x.id !== d.id); break;
    case 'sampleHist': [88,84,91,86,82,89,85,83,87,80,84,81].forEach((s, i) => {
      const dt = new Date(); dt.setDate(dt.getDate() - (12 - i) * 9);
      S.history.push({ id: uid(), date: dt.toISOString().slice(0, 10), course: 'Sample round', rating: 71.2, slope: 128, score: s }); }); break;
    case 'copy': {
      const c = makeCtx(), { results, totals } = runAll(c);
      const txt = [`⛳ Strokes · ${r.courseName}, ${today()}`, ...results.filter(x => !x.bad).map(x => `${GAMES[x.g.type].name}: ${x.line}`), '',
        ...settle(totals).map(t => `${P(t.from).name} → ${P(t.to).name}: ${usd(t.amt)}`)].join('\n');
      navigator.clipboard?.writeText(txt).then(() => b.textContent = 'Copied ✓', () => b.textContent = "Couldn't copy here");
      return; }
    default: return;
  }
  commit();
}
document.addEventListener('submit', e => {
  if (e.target.id === 'joinForm') { e.preventDefault(); return joinPlay(); }
  if (e.target.id === 'authForm') { e.preventDefault(); return authAction(cloud.mode === 'signup' ? 'signUp' : 'signIn'); }
  if (e.target.id === 'newPassForm') { e.preventDefault(); return authAction('newPass'); }
  if (e.target.id === 'profileForm') { e.preventDefault(); return saveProfileForm(); }
  if (e.target.id === 'phoneForm') { e.preventDefault(); return phoneAction('send'); }
  if (e.target.id === 'lkPhoneForm') { e.preventDefault(); return linkAction('phoneSend'); }
  if (e.target.id === 'lkCodeForm') { e.preventDefault(); return linkAction('phoneVerify'); }
  if (e.target.id === 'lkEmailForm') { e.preventDefault(); return linkAction('email'); }
  if (e.target.id === 'lkPassForm') { e.preventDefault(); return linkAction('password'); }
  if (e.target.id === 'codeForm') { e.preventDefault(); return phoneAction('verify'); }
  if (e.target.id === 'findForm') { e.preventDefault(); return socialAction('find'); }
  if (e.target.id === 'discForm') { e.preventDefault(); return discoverSearch(); }
  if (e.target.id === 'lgFixForm') { e.preventDefault(); return leagueAction('fix', { s: e.target.dataset.s }); }
  if (e.target.id === 'leagueForm') { e.preventDefault(); return leagueAction('save', { id: e.target.dataset.id || null }); }
  if (e.target.id === 'groupForm') { e.preventDefault(); return groupAction('create'); }
  if (e.target.classList.contains('cform')) { e.preventDefault(); return feedAction('comment', e.target.dataset.post); }
  if (e.target.id !== 'histForm') return;
  e.preventDefault();
  const f = new FormData(e.target);
  S.history.push({ id: uid(), date: f.get('date'), course: String(f.get('course')).trim(), rating: +f.get('rating'), slope: +f.get('slope'), score: +f.get('score') });
  commit();
});
let lastRoute = '';
// Visiting #sentry-test sends one deliberate error, to check error reports reach Sentry
function sentryTest() { if (location.hash === '#sentry-test') { location.hash = '#home'; setTimeout(() => { throw new Error('Strokes test error: Sentry is connected'); }, 1500); } }
window.addEventListener('hashchange', sentryTest); window.addEventListener('load', sentryTest);
window.addEventListener('hashchange', () => { const t = route(); if (t !== lastRoute) window.scrollTo(0, 0); lastRoute = t; render(); if (t === 'leagues') refreshLeagues(); });
document.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.id === 'cq') { e.preventDefault(); runSearch(e.target.value); } });

