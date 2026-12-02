// Strokes · World Handicap System math
// Part of the app script, loaded in order by index.html (all files share one scope).
/* =========================================================
   3. HANDICAP MATH – World Handicap System formulas
   ========================================================= */
// Course handicap = Index × Slope/113 + (Course rating − Par), using the tee that player is playing
const courseHcp = (index, tee, pars) => Math.round(index * tee.slope / 113 + (tee.rating - sum(pars)));
const teeOf = pid => R().tees[R().ptee[pid] ?? R().teeIdx] || R().tees[0];
const playingHcp = pid => Math.round(courseHcp(P(pid).index, teeOf(pid), R().pars) * R().allowance / 100);
// How many strokes a player gets on a hole, given their handicap and the hole's stroke index (1 = hardest)
function strokesOn(hcp, si) {
  if (hcp >= 0) return Math.floor(hcp / 18) + (si <= hcp % 18 ? 1 : 0);
  const plus = -hcp;                                       // plus handicaps give strokes back on the easiest holes
  return -(Math.floor(plus / 18) + (si > 18 - plus % 18 ? 1 : 0));
}
// Score differential = (113 / Slope) × (Adjusted gross − Course rating)
const differential = r => Math.round((113 / r.slope) * (r.score - r.rating) * 10) / 10;
// How many of your lowest differentials count, and any adjustment, by number of rounds (WHS table)
const WHS = {3:[1,-2],4:[1,-1],5:[1,0],6:[2,-1],7:[2,0],8:[2,0],9:[3,0],10:[3,0],11:[3,0],12:[4,0],13:[4,0],14:[4,0],15:[5,0],16:[5,0],17:[6,0],18:[6,0],19:[7,0],20:[8,0]};
function calcIndex(rounds) {
  const recent = rounds.slice(-20), n = recent.length;
  if (n < 3) return { index: null, used: [], n };
  const [k, adj] = WHS[n];
  const best = recent.map(r => ({ id: r.id, d: differential(r) })).sort((a, b) => a.d - b.d).slice(0, k);
  const index = Math.min(54, Math.round((sum(best.map(b => b.d)) / k + adj) * 10) / 10);
  return { index, used: best.map(b => b.id), n, k };
}

