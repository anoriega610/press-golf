// GET /api/ics?c=CODE  →  a calendar invite (.ics) for a scheduled round
//
// Works with Apple Calendar, Google Calendar and Outlook. The event has the tee time,
// course, who's playing, a link back to the round, and alerts 24 hours and 12 hours before
// ("Your round starts soon, open Strokes to start it").
// CODE is any of the round's link codes (invite or follow). The round is read through the
// same public round_by_code function the app uses, with the app's public key.

const SB_URL = process.env.SUPABASE_URL || 'https://cgwsoifadfktyenjmyhy.supabase.co';
const SB_KEY = process.env.SUPABASE_ANON_KEY || 'sb_publishable_7j8TCGLJGXCdV2CMzB8zqg_iS48NLyj';

// RFC 5545 text: escape \ ; , and newlines; fold long lines at 74 characters
const esc = t => String(t ?? '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
const fold = line => { const out = []; let s = line; while (s.length > 74) { out.push(s.slice(0, 74)); s = ' ' + s.slice(74); } out.push(s); return out.join('\r\n'); };
const utc = d => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');

export default async function handler(req, res) {
  const code = String(req.query.c || '').replace(/[^A-Za-z0-9]/g, '');
  if (code.length < 10) return res.status(400).send('Missing round code');
  try {
    const r = await fetch(`${SB_URL}/rest/v1/rpc/round_by_code`, {
      method: 'POST', headers: { apikey: SB_KEY, Authorization: `Bearer ${SB_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ code }) });
    const rows = await r.json();
    const row = Array.isArray(rows) ? rows[0] : null;
    const st = row?.state || {}, rd = st.round || {}, sc = rd.sched || {};
    if (!row || !sc.at) return res.status(404).send('This round has no tee time');
    const start = new Date(sc.at), end = new Date(start.getTime() + 4.5 * 3600e3);
    const origin = `https://${req.headers['x-forwarded-host'] || req.headers.host}/`;
    const link = req.query.host ? `${origin}#round` : `${origin}?${row.role === 'join' ? 'join' : 'watch'}=${code}`;
    const course = rd.courseName || row.course || 'Golf';
    const players = (st.players || []).filter(p => (rd.playing || []).includes(p.id)).map(p => p.name);
    const groups = Math.max(1, rd.format === 'multi' ? (rd.groupN || 2) : 1), gap = +sc.gap || 10;
    const tee = d => d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: sc.tz || 'America/Los_Angeles' });
    const tees = groups > 1 ? Array.from({ length: groups }, (_, k) => `Group ${k + 1}: ${tee(new Date(start.getTime() + k * gap * 60e3))}`).join('\n') : `Tee time: ${tee(start)}`;
    const desc = [`${st.host || 'Your friend'}'s round on Strokes`, tees, players.length ? `Playing: ${players.join(', ')}` : '', sc.notes || '', `Open the round: ${link}`].filter(Boolean).join('\n\n');
    const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Strokes//Golf rounds//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
      'BEGIN:VEVENT', `UID:${row.id}@strokes`, `DTSTAMP:${utc(new Date())}`, `DTSTART:${utc(start)}`, `DTEND:${utc(end)}`,
      `SUMMARY:${esc('Golf at ' + course)}`, `LOCATION:${esc(course)}`, `DESCRIPTION:${esc(desc)}`, `URL:${esc(link)}`,
      'BEGIN:VALARM', 'TRIGGER:-PT24H', 'ACTION:DISPLAY', `DESCRIPTION:${esc(`Golf tomorrow at ${course}.`)}`, 'END:VALARM',
      'BEGIN:VALARM', 'TRIGGER:-PT12H', 'ACTION:DISPLAY', `DESCRIPTION:${esc(`Your round at ${course} is in 12 hours.`)}`, 'END:VALARM',
      'END:VEVENT', 'END:VCALENDAR'];
    res.setHeader('Content-Type', 'text/calendar; charset=utf-8');
    res.setHeader('Content-Disposition', `inline; filename="strokes-round.ics"`);
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).send(lines.map(fold).join('\r\n') + '\r\n');
  } catch (e) { console.error(e); res.status(502).send('Could not load the round'); }
}
