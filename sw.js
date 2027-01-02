/* LeafSocial Service Worker v3 — Instant-Open App Shell, Low-Bandwidth SWR & Web Push */
const CACHE_NAME = 'leafsocial-shell-v3';
const STATIC_ASSETS = [
  '/offline.html',
  '/manifest.webmanifest',
  '/assets/vendor/supabase.min.js',
  '/assets/icons/icon-192.png',
  '/assets/icons/icon-512.png',
  '/assets/icons/apple-touch-icon.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(STATIC_ASSETS).catch(() => {}))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  let url;
  try { url = new URL(req.url); } catch (_) { return; }

  // Never intercept cross-origin API/DB calls, /api/ routes, or binary /downloads/
  if (url.origin !== self.location.origin || url.pathname.startsWith('/api/') || url.pathname.startsWith('/downloads/')) return;

  // Cache-first forever for self-hosted SDK, brand icons & preset artworks (0 bytes on repeat visits)
  if (
    url.pathname.startsWith('/assets/vendor/') ||
    url.pathname.startsWith('/assets/icons/') ||
    url.pathname.startsWith('/assets/avatars/') ||
    url.pathname.startsWith('/assets/covers/') ||
    url.pathname === '/manifest.webmanifest' ||
    url.pathname === '/offline.html'
  ) {
    event.respondWith(
      caches.match(req).then((cached) => {
        if (cached) return cached;
        return fetch(req).then((res) => {
          if (res && res.ok && res.type === 'basic') {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((c) => c.put(req, copy)).catch(() => {});
          }
          return res;
        }).catch(() => cached || Response.error());
      })
    );
    return;
  }

  // Stale-while-revalidate for HTML pages: opens INSTANTLY from cache even on 2G/3G or dropped signal,
  // while quietly refreshing the latest version in the background when connectivity allows.
  if (req.mode === 'navigate' || url.pathname.endsWith('.html') || url.pathname === '/') {
    event.respondWith(
      caches.open(CACHE_NAME).then(async (cache) => {
        const cached = (await cache.match(req)) || (url.pathname === '/' ? await cache.match('/index.html') : null);
        const networkPromise = fetch(req).then((res) => {
          if (res && res.ok && res.type === 'basic') {
            cache.put(req, res.clone()).catch(() => {});
            if (url.pathname === '/') cache.put('/index.html', res.clone()).catch(() => {});
          }
          return res;
        }).catch(() => null);

        if (cached) {
          event.waitUntil(networkPromise);
          return cached;
        }
        const net = await networkPromise;
        if (net) return net;
        return (await cache.match('/index.html')) || (await cache.match('/offline.html')) || Response.error();
      })
    );
  }
});

self.addEventListener('push', (event) => {
  let payload = { title: 'LeafSocial', body: 'You have a new notification.', url: '/' };
  if (event.data) {
    try {
      const parsed = event.data.json();
      payload = {
        title: parsed.title || 'LeafSocial',
        body: parsed.body || 'You have a new update.',
        url: parsed.url || '/',
        tag: parsed.tag || 'leafsocial-push'
      };
    } catch (_) {
      payload.body = event.data.text() || payload.body;
    }
  }
  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      icon: '/assets/icons/icon-192.png',
      badge: '/assets/icons/icon-192.png',
      tag: payload.tag || 'leafsocial-push',
      data: { url: payload.url || '/' },
      vibrate: [100, 50, 100]
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl = (event.notification.data && event.notification.data.url) || '/';
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
      for (const client of clients) {
        if ('focus' in client && client.url.startsWith(self.location.origin)) {
          if ('navigate' in client) client.navigate(targetUrl).catch(() => {});
          return client.focus();
        }
      }
      if (self.clients.openWindow) return self.clients.openWindow(targetUrl);
    })
  );
});
