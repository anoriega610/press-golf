// Strokes · Small tools used everywhere
// Part of the app script, loaded in order by index.html (all files share one scope).
/* =========================================================
   1. HELPERS – small tools used everywhere
   ========================================================= */
const $ = s => document.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const uid = () => Math.random().toString(36).slice(2, 9);
const sum = a => a.reduce((x, y) => x + (+y || 0), 0);
const HOLES = [...Array(18).keys()];                       // [0..17]
const usd = n => '$' + (Number.isInteger(+n) ? +n : (+n).toFixed(2));
const fmt = n => { const a = Math.round(Math.abs(n) * 100) / 100; const s = Number.isInteger(a) ? a : a.toFixed(2);
  return (n > 0.004 ? '+$' : n < -0.004 ? '−$' : '$') + s; };
const cls = n => n > 0.004 ? 'pos' : n < -0.004 ? 'neg' : '';
const showIdx = i => i == null ? '–' : i < 0 ? '+' + Math.abs(i).toFixed(1) : (+i).toFixed(1);
const today = () => new Date().toISOString().slice(0, 10);

