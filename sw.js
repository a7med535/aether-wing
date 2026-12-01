const cacheName = 'aether-wing-cache-1';
const gameFiles = [
  '/aether-wing/',
  '/aether-wing/index.html',
  '/aether-wing/style.css',
  '/aether-wing/game.js',
  '/aether-wing/manifest.json'
];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(cacheName).then((cache) => cache.addAll(gameFiles))
  );
  self.skipWaiting();
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((list) =>
      Promise.all(list.filter((name) => name !== cacheName).map((name) => caches.delete(name)))
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  const reqUrl = new URL(e.request.url);
  if (reqUrl.origin !== self.location.origin) return;

  e.respondWith(
    caches.match(e.request).then((cached) => {
      if (cached) return cached;
      return fetch(e.request)
        .then((res) => {
          if (!res || res.status !== 200 || res.type !== 'basic') return res;
          const copy = res.clone();
          caches.open(cacheName).then((cache) => cache.put(e.request, copy));
          return res;
        })
        .catch(() => caches.match('/aether-wing/index.html'));
    })
  );
});