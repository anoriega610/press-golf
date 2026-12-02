// Strokes · Round context: everything a game needs to score itself
// Part of the app script, loaded in order by index.html (all files share one scope).
/* =========================================================
   4. ROUND CONTEXT – everything a game needs to score itself
   ========================================================= */
let S;                                                      // the app state
const R = () => S.round;
const P = id => S.players.find(p => p.id === id);
const gross = (pid, h) => { const a = R().scores[pid]; return a && a[h] != null ? a[h] : null; };
function makeCtx() {
  const r = R(), ids = r.playing.filter(P).filter(i => !(r.silent || []).includes(i));
  const ph = {}; ids.forEach(i => ph[i] = playingHcp(i));
  const low = ids.length ? Math.min(...ids.map(i => ph[i])) : 0;
  const hcp = {}; ids.forEach(i => hcp[i] = r.offLow ? ph[i] - low : ph[i]);
  return {
    r, ids, ph, hcp, gross,
    name: id => (r.alias || {})[id] || P(id)?.name || '?',
    done: h => ids.length > 0 && ids.every(i => gross(i, h) != null),
    net: (i, h) => gross(i, h) - strokesOn(hcp[i], r.si[h]),
  };
}
const zero = ids => Object.fromEntries(ids.map(i => [i, 0]));
const lowest = vals => Math.min(...vals);

