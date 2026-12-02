// Strokes · Start-up: load courses and saved data, then draw
// Part of the app script, loaded in order by index.html (all files share one scope).
// Every tab and page, by its #hash
Object.assign(VIEWS, { home: viewHome, round: viewRound, discover: viewDiscover, player: viewPlayer, leagues: viewLeagues, social: viewSocialTab, handicap: viewHandicap, account: viewAccount, rounds: viewRounds, privacy: viewPrivacy, terms: viewTerms,
  live: () => shared.role === 'join' && live.data ? joinCardHtml() + (live.data.state?.round?.started ? viewLive() : '') : viewLive(), summary: viewSummary });
loadCourses().then(() => {
  const demo = /[?&]demo=1\b/.test(location.search);
  S = loadLocal() || freshState(demo);
  // anyone still holding the untouched sample round (it's replaced on their first change) starts clean
  if (S.sample && !demo) S = freshState(false);
  // …including people who saved their profile while it was still showing (it then looked like their own round)
  if (!demo && isLeftoverSample(S)) { clearLeftoverSample(S); saveLocal(); }
  applyProfileToMe();
  if (R().format === 'cup') { R().event = 'cup'; R().format = S.cup && cupPlayers().length > 5 ? 'multi' : 'four'; }   // older saves
  if (R().event === 'cup' && S.cup) setupStep = S.cup.rounds.some(x => x.result) || S.cup.status === 'live' ? 'pairings' : 'cup';
  setTimeout(syncGhin, 1500);   // official index from GHIN (once the USGA connection is live)
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') syncGhin(); });
  readLinks();          // ?watch=CODE (follow a round) and ?ref=username (invite link)
  initCloud();          // signs you back in automatically if you were signed in before
  if (live.code) fetchLive();
  if (links.ref && cloud.sb) cloud.sb.rpc('referrer_name', { uname: links.ref }).then(({ data }) => { if (data) { links.refName = data; bgRender(); } });
  render();
  pill(localLabel());
  hideSplash();
});
// Loading screen: show it for at least ~0.9s so it doesn't flash, then fade it out
function hideSplash() {
  const el = $('#splash'); if (!el) return;
  setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 400); }, Math.max(0, 900 - performance.now()));
}
