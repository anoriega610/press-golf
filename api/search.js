// GET /api/search?q=pebble  →  { courses: [{ id, name, city, state, par, yards }] }
// Runs on Vercel's server, so the browser never has to talk to OpenGolfAPI directly.
import { OGA } from './_lib.js';

export default async function handler(req, res) {
  const q = String(req.query.q || '').trim().slice(0, 60);
  if (q.length < 2) return res.status(400).json({ error: 'Type at least 2 letters.' });
  try {
    const r = await fetch(`${OGA}/courses/search?q=${encodeURIComponent(q)}`, { headers: { accept: 'application/json' } });
    if (!r.ok) throw new Error('OpenGolfAPI answered ' + r.status);
    const data = await r.json();
    const courses = (data.courses || []).slice(0, 25).map(c => ({
      id: c.id, name: c.course_name, city: c.city, state: c.state, par: c.par_total, yards: c.total_yardage,
    }));
    // let Vercel cache each search for a day, so we're gentle on the free API
    res.setHeader('Cache-Control', 's-maxage=86400, stale-while-revalidate=604800');
    res.status(200).json({ courses });
  } catch (e) {
    console.error(e);
    res.status(502).json({ error: 'Course search is unavailable right now. Try again in a minute.' });
  }
}
