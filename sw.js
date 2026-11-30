// Service worker: lets Strokes open and keep scoring with weak or no signal on the course.
// Bump VERSION whenever these files change so phones pick up the new copies.
const VERSION = 'strokes-v23';
const SHELL = [
  '/', '/index.html', '/courses.json', '/config.js', '/manifest.webmanifest',
  '/vendor/supabase-2.119.0.js',
  '/icons/icon-192.png', '/icons/icon-512.png', '/icons/apple-touch-icon.png', '/icons/favicon-32.png',
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k !== VERSION).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== 'GET') return;                         // never touch sign-ins or saves
  if (url.origin !== location.origin) {
    // Google Fonts: use the saved copy, refresh it in the background
    if (/fonts\.(googleapis|gstatic)\.com$/.test(url.hostname)) e.respondWith(staleWhileRevalidate(req));
    return;                                                 // everything else (Supabase, Venmo) goes straight to the network
  }
  if (url.pathname.startsWith('/api/')) return;             // live course search always uses the network
  // The app itself: try the network first so updates show up, fall back to the saved copy offline
  e.respondWith(fetch(req).then(res => {
    if (res.ok) { const copy = res.clone(); caches.open(VERSION).then(c => c.put(req, copy)); }
    return res;
  }).catch(() => caches.match(req).then(hit => hit || caches.match('/index.html'))));
});

function staleWhileRevalidate(req) {
  return caches.open(VERSION).then(c => c.match(req).then(hit => {
    const net = fetch(req).then(res => { if (res.ok) c.put(req, res.clone()); return res; }).catch(() => hit);
    return hit || net;
  }));
}
