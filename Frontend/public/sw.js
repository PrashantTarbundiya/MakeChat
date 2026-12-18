const CACHE_VERSION = 'makechat-v1';
const SHELL_CACHE = `${CACHE_VERSION}-shell`;
const ASSET_CACHE = `${CACHE_VERSION}-assets`;

const PRECACHE_URLS = [
  '/',
  '/offline.html',
  '/manifest.webmanifest',
  '/pwa-192.png',
  '/pwa-512.png',
  '/makechat.png',
  '/apple-touch-icon.png',
];

const BYPASS_PREFIXES = ['/api/', '/auth/', '/__makechat_ready'];
const BYPASS_EXACT = new Set(['/connection.html', '/ads.txt', '/robots.txt', '/sitemap.xml']);

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(SHELL_CACHE)
      .then((cache) => cache.addAll(PRECACHE_URLS))
      .catch(() => null),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => !key.startsWith(CACHE_VERSION))
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('message', (event) => {
  if (event.data?.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (BYPASS_EXACT.has(url.pathname) || BYPASS_PREFIXES.some((p) => url.pathname.startsWith(p))) {
    return;
  }

  // SPA navigation: network-first so new deployments arrive right away, with offline shell fallback.
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response && response.ok && response.type === 'basic') {
            const copy = response.clone();
            caches.open(SHELL_CACHE).then((cache) => cache.put('/index.html', copy)).catch(() => null);
          }
          return response;
        })
        .catch(async () => {
          const shell = (await caches.match('/index.html')) || (await caches.match('/'));
          if (shell) return shell;
          return (await caches.match('/offline.html')) || Response.error();
        }),
    );
    return;
  }

  // Hashed Vite assets under /assets/ are immutable and safe to serve cache-first.
  if (url.pathname.startsWith('/assets/')) {
    event.respondWith(
      caches.match(request).then((cached) => {
        if (cached) return cached;
        return fetch(request).then((response) => {
          if (response && response.ok && response.type === 'basic') {
            const copy = response.clone();
            caches.open(ASSET_CACHE).then((cache) => cache.put(request, copy)).catch(() => null);
          }
          return response;
        });
      }),
    );
    return;
  }

  // Static public assets (icons, manifest): stale-while-revalidate.
  if (/\.(?:png|svg|ico|webp|webmanifest)$/i.test(url.pathname)) {
    event.respondWith(
      caches.match(request).then((cached) => {
        const fetched = fetch(request)
          .then((response) => {
            if (response && response.ok && response.type === 'basic') {
              const copy = response.clone();
              caches.open(SHELL_CACHE).then((cache) => cache.put(request, copy)).catch(() => null);
            }
            return response;
          })
          .catch(() => cached);
        return cached || fetched;
      }),
    );
  }
});
