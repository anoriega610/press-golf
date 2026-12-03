// Service worker: lets Strokes open and keep scoring with weak or no signal on the course.
// Bump VERSION whenever these files change so phones pick up the new copies.
const VERSION = 'strokes-v68';
const SHELL = [
  '/', '/index.html', '/courses.json', '/config.js', '/manifest.webmanifest',
  '/css/app.css',
  '/js/01-helpers.js',
  '/js/02-data.js',
  '/js/03-handicap.js',
  '/js/04-context.js',
  '/js/05-games.js',
  '/js/06-settle.js',
  '/js/07-setup.js',
  '/js/08-round.js',
  '/js/09-home.js',
  '/js/10-pages.js',
  '/js/11-render.js',
  '/js/12-events.js',
  '/js/13-saving.js',
  '/js/14-accounts.js',
  '/js/15-social.js',
  '/js/16-realtime.js',
  '/js/17-install.js',
  '/js/18-boot.js',
  '/vendor/supabase-2.119.0.js',
  '/icons/icon-192.png', '/icons/icon-512.png', '/icons/apple-touch-icon.png', '/icons/favicon-32.png', '/icons/icon.svg',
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

// Phone notifications (sent by /api/push)
self.addEventListener('push', e => {
  let m = {}; try { m = e.data ? e.data.json() : {}; } catch (_) { m = { body: e.data && e.data.text() }; }
  e.waitUntil(self.registration.showNotification(m.title || 'Strokes', {
    body: m.body || '', icon: '/icons/icon-192.png', badge: '/icons/icon-192.png', data: { url: m.url || '/#home' },
  }));
});
// Tapping a notification opens Strokes (or brings it forward) on the right screen
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const url = new URL(e.notification.data?.url || '/#home', self.location.origin).href;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
    const open = list.find(c => new URL(c.url).origin === self.location.origin);
    if (open) { open.navigate(url).catch(() => {}); return open.focus(); }
    return self.clients.openWindow(url);
  }));
});
