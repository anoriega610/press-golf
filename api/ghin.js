// GET /api/ghin?ghin=1234567  →  { index: 12.4, updated: '2026-11-28' }
//
// Pulls a golfer's official Handicap Index from GHIN through the USGA's
// Golfer Product Access (GPA) program. It stays switched off until Strokes is
// approved and the USGA sends API credentials. Then:
//   1. In Vercel → Project → Settings → Environment Variables, add
//        GHIN_API_URL   (the base address from the USGA's API docs)
//        GHIN_API_KEY   (the credential they issue)
//   2. Fill in fetchIndex() below to match their docs (address, headers, field names).
//   3. Redeploy. Every app open then refreshes each person's index on its own.
//
// Never put the key in index.html or config.js: it must only live in Vercel.
// Do not point this at ghin.com pages. Automated access to GHIN outside the
// GPA program is against GHIN's terms of service.

const URL_ = process.env.GHIN_API_URL, KEY = process.env.GHIN_API_KEY;

async function fetchIndex(ghin) {
  // TODO when approved: replace with the request the USGA's GPA documentation describes.
  // It must return { index: number|null, updated: 'YYYY-MM-DD'|null }.
  // Plus handicaps should come back as negative numbers (+2.1 → -2.1), which is how Strokes stores them.
  void ghin;
  throw Object.assign(new Error('The GHIN connection is configured but fetchIndex() is not filled in yet.'), { status: 501 });
}

export default async function handler(req, res) {
  const ghin = String(req.query.ghin || '').replace(/\D/g, '');
  if (!URL_ || !KEY) return res.status(501).json({ configured: false, error: 'GHIN connection not set up yet.' });
  if (ghin.length < 5 || ghin.length > 10) return res.status(400).json({ error: 'That doesn\'t look like a GHIN number.' });
  try {
    const out = await fetchIndex(ghin);
    // GHIN revises indexes once a day: cache each golfer for an hour so app opens stay fast and gentle on the API
    res.setHeader('Cache-Control', 's-maxage=3600, stale-while-revalidate=21600');
    res.status(200).json({ configured: true, index: out.index ?? null, updated: out.updated ?? null });
  } catch (e) {
    console.error(e);
    res.status(e.status || 502).json({ configured: true, error: e.status === 501 ? e.message : 'GHIN is unavailable right now.' });
  }
}
