// GET /api/course?id=<OpenGolfAPI id>  →  one course in Strokes' shape
// Add &raw=1 to see the original OpenGolfAPI record (handy for debugging).
import { OGA, normalize } from './_lib.js';

export default async function handler(req, res) {
  const id = String(req.query.id || '');
  if (!/^[0-9a-f-]{36}$/i.test(id)) return res.status(400).json({ error: 'Bad course id.' });
  try {
    const r = await fetch(`${OGA}/courses/${id}`, { headers: { accept: 'application/json' } });
    if (r.status === 404) return res.status(404).json({ error: 'Course not found.' });
    if (!r.ok) throw new Error('OpenGolfAPI answered ' + r.status);
    const raw = await r.json();
    res.setHeader('Cache-Control', 's-maxage=86400, stale-while-revalidate=604800');
    res.status(200).json(req.query.raw ? raw : normalize(raw));
  } catch (e) {
    console.error(e);
    res.status(502).json({ error: 'Could not load that course right now.' });
  }
}
