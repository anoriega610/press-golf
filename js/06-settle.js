// Strokes · Settle up: fewest payments that zero everyone out
// Part of the app script, loaded in order by index.html (all files share one scope).
/* =========================================================
   6. SETTLE UP – fewest payments that zero everyone out
   ========================================================= */
function settle(totals) {
  const cred = [], debt = [], tx = [];
  for (const [id, v] of Object.entries(totals)) { const c = Math.round(v * 100); if (c > 0) cred.push([id, c]); else if (c < 0) debt.push([id, -c]); }
  cred.sort((a, b) => b[1] - a[1]); debt.sort((a, b) => b[1] - a[1]);
  while (cred.length && debt.length) {
    const amt = Math.min(cred[0][1], debt[0][1]);
    tx.push({ from: debt[0][0], to: cred[0][0], amt: amt / 100 });
    cred[0][1] -= amt; debt[0][1] -= amt;
    if (!cred[0][1]) cred.shift(); if (!debt[0][1]) debt.shift();
  }
  return tx;
}
// Venmo payment links: venmo.com/<user>?txn=pay|charge&amount=&note=
// On phones, try the Venmo app first (filled in), and fall back to the website if it doesn't open
const isPhone = () => /iphone|ipad|ipod|android/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
function openVenmo(user, txn, amt, note) {
  const web = venmoLink(user, txn, amt, note);
  if (!isPhone()) { window.open(web, '_blank', 'noopener'); return; }
  const app = `venmo://paycharge?txn=${txn}&recipients=${encodeURIComponent(user)}&amount=${(+amt).toFixed(2)}&note=${encodeURIComponent(note)}`;
  let left = false; const mark = () => { left = true; };
  document.addEventListener('visibilitychange', mark, { once: true });
  location.href = app;
  setTimeout(() => { document.removeEventListener('visibilitychange', mark); if (!left && document.visibilityState === 'visible') location.href = web; }, 1400);
}
// "Pay everyone": one payment per tap, in order
let payQ = null;   // { items: [{ user, name, amt, note }], i }
function payQueueCard() {
  if (!payQ) return '';
  if (payQ.i >= payQ.items.length) return `<section class="card row paybar"><div><b>That's everyone.</b><div class="hint" style="margin:0">Check Venmo to make sure each payment went through.</div></div><button class="end" data-act="payStop">Done</button></section>`;
  const it = payQ.items[payQ.i];
  return `<section class="card row paybar"><div style="flex:1 1 200px"><span class="hint" style="margin:0">Payment ${payQ.i + 1} of ${payQ.items.length}</span><div><b>Pay ${esc(it.name)} ${usd(it.amt)}</b></div></div>
    <div class="row end"><button class="ghost" data-act="paySkip">Skip</button><button class="venmo" data-act="payNext">Open Venmo</button></div></section>`;
}
const venmoLink = (user, txn, amt, note) =>
  `https://venmo.com/${encodeURIComponent(user)}?txn=${txn}&amount=${(+amt).toFixed(2)}&note=${encodeURIComponent(note)}`;

