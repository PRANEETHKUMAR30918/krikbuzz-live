// Krikbuzz Live Service Worker — offline scorecard shell & stale-while-revalidate caching.
const CACHE_NAME = 'krikbuzz-live-v3';
const APP_SHELL = ['/', '/index.html', '/manifest.json', '/icon.svg'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_SHELL)).catch(() => {})
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))
      )
    )
  );
  self.clients.claim();
});

self.addEventListener('push', (event) => {
  let payload = {};
  try {
    payload = event.data ? event.data.json() : {};
  } catch {
    payload = { body: event.data?.text?.() || 'A wicket has fallen.' };
  }
  const title = typeof payload.title === 'string' ? payload.title : 'Krikbuzz Live';
  const options = {
    body: typeof payload.body === 'string' ? payload.body : 'A new match event is available.',
    icon: '/icon.svg',
    badge: '/icon.svg',
    tag: typeof payload.tag === 'string' ? payload.tag : 'krikbuzz-match-event',
    data: { url: typeof payload.url === 'string' ? payload.url : '/' },
    renotify: false,
  };
  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const target = new URL(event.notification.data?.url || '/', self.location.origin);
  if (target.origin !== self.location.origin) return;
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
      const existing = clients.find((client) => new URL(client.url).origin === self.location.origin);
      if (existing) {
        existing.navigate(target.href);
        return existing.focus();
      }
      return self.clients.openWindow(target.href);
    })
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.pathname.startsWith('/ws')) return;

  // Cache only public scorecard endpoints. Never cache authenticated or
  // user-specific match APIs such as /chat or /predictions/me.
  const isPublicMatchRead =
    url.pathname === '/api/matches' ||
    /^\/api\/matches\/[^/]+$/.test(url.pathname) ||
    /^\/api\/matches\/[^/]+\/balls$/.test(url.pathname) ||
    /^\/api\/matches\/[^/]+\/analytics$/.test(url.pathname);

  if (isPublicMatchRead) {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
          }
          return response;
        })
        .catch(() => caches.match(request))
    );
    return;
  }

  // Do not cache other API responses (especially authenticated user data).
  if (url.pathname.startsWith('/api/')) return;

  // App shell: network-first with cache fallback
  event.respondWith(
    fetch(request)
      .then((response) => {
        if (response.ok && url.origin === self.location.origin) {
          const copy = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
        }
        return response;
      })
      .catch(() => caches.match(request).then((r) => r || caches.match('/index.html')))
  );
});
