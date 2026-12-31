// Minimal service worker. Caches one thing: the emergency hotlines page, shown
// when a page load fails without a connection. Also gives PWAManager's
// update-check flow something to talk to.
const CACHE = 'offline-v1';
const OFFLINE_URL = '/offline-hotlines';

// Refetched once per worker start, so changed numbers reach installed devices
// without this file having to change.
let refreshed = false;

function cacheOfflinePage() {
  return caches.open(CACHE).then((cache) => cache.add(new Request(OFFLINE_URL, { cache: 'reload' })));
}

self.addEventListener('install', (event) => {
  event.waitUntil(cacheOfflinePage().then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('fetch', (event) => {
  if (event.request.mode !== 'navigate') return;
  event.respondWith(
    fetch(event.request).then(
      (response) => {
        if (!refreshed) {
          refreshed = true;
          event.waitUntil(cacheOfflinePage().catch(() => (refreshed = false)));
        }
        return response;
      },
      () => caches.match(OFFLINE_URL).then((cached) => cached || Response.error())
    )
  );
});

self.addEventListener('message', (event) => {
  if (event.data?.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});
