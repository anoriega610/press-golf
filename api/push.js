// POST /api/push  →  sends phone notifications that are due
//
// The database calls this every minute when something is due (see supabase/push.sql):
// a new notification, or a tee time 24 or 12 hours away. Anyone can call it; it only ever
// sends what the database says is due, and each message goes out once.
//
// Needs two settings in Vercel → Project → Settings → Environment Variables:
//   VAPID_PRIVATE_KEY          signs the messages so phones trust they came from Strokes
//   SUPABASE_SERVICE_ROLE_KEY  lets this route read the queue (Supabase → Project Settings → API keys)
// Both are secrets: they live only in Vercel, never in the code.

import webpush from 'web-push';

export const VAPID_PUBLIC = 'BIM1GBTJ07sWZoflX8N3T1usGWAguh-uHRGDqBbBaUl2UPL_sAIpOQMbyKjZ5hTgBUn6mYZJ5V60BDkS5BDa368';
const SB_URL = process.env.SUPABASE_URL || 'https://cgwsoifadfktyenjmyhy.supabase.co';
const SERVICE = process.env.SUPABASE_SERVICE_ROLE_KEY, PRIVATE = process.env.VAPID_PRIVATE_KEY;

const rpc = (fn, body) => fetch(`${SB_URL}/rest/v1/rpc/${fn}`, {
  method: 'POST',
  // new-style secret keys (sb_secret_…) go in apikey only; older service_role keys are JWTs and also go in Authorization
  headers: { apikey: SERVICE, ...(SERVICE.startsWith('eyJ') ? { Authorization: `Bearer ${SERVICE}` } : {}), 'Content-Type': 'application/json' },
  body: JSON.stringify(body || {}),
});

export default async function handler(req, res) {
  if (!SERVICE || !PRIVATE) return res.status(501).json({ configured: false, error: 'Phone notifications are not set up yet.' });
  webpush.setVapidDetails(process.env.VAPID_SUBJECT || 'https://strokes-golf-games.vercel.app', VAPID_PUBLIC, PRIVATE);
  const r = await rpc('push_claim');
  if (!r.ok) return res.status(502).json({ error: 'Could not read the queue: ' + (await r.text()).slice(0, 200) });
  const due = await r.json();
  let sent = 0, dropped = 0;
  await Promise.all(due.map(async m => {
    try {
      await webpush.sendNotification({ endpoint: m.endpoint, keys: { p256dh: m.p256dh, auth: m.auth } },
        JSON.stringify({ title: m.title, body: m.body, url: m.url }), { TTL: 3600 });
      sent++;
    } catch (e) {
      // 404/410: the phone turned alerts off or the app was removed, so forget it
      if (e.statusCode === 404 || e.statusCode === 410) { dropped++; await rpc('push_drop', { ep: m.endpoint }); }
      else console.error('push failed', e.statusCode, e.body);
    }
  }));
  res.status(200).json({ due: due.length, sent, dropped });
}
