// StreamHub service worker v2
// v1 was cache-first for navigations/HTML and cached '/' at install, so
// browsers/PWA kept serving the old home page forever. v2 is network-first
// for pages/data and only cache-first for immutable static assets.
const CACHE_NAME = 'streamhub-v2';
const STATIC_CACHE = 'streamhub-static-v2';
const PRECACHE_ASSETS = [
  '/manifest.json',
  '/offline.html',
  '/icons/icon-192.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(STATIC_CACHE).then((cache) => cache.addAll(PRECACHE_ASSETS))
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((cacheNames) => Promise.all(
        cacheNames
          .filter((name) => name !== CACHE_NAME && name !== STATIC_CACHE)
          .map((name) => caches.delete(name))
      ))
      .then(() => self.clients.claim())
  );
});

function isImmutableStatic(url) {
  return (
    url.pathname.startsWith('/_next/static/') ||
    url.pathname.startsWith('/icons/') ||
    /\.(?:png|jpg|jpeg|gif|svg|webp|ico|woff2?)$/.test(url.pathname)
  );
}

function isPageOrData(request, url) {
  return (
    request.mode === 'navigate' ||
    request.destination === 'document' ||
    url.pathname.startsWith('/_next/data/') ||
    url.searchParams.has('_rsc') ||
    (request.headers.get('accept') || '').includes('text/html') ||
    (request.headers.get('rsc') === '1')
  );
}

async function networkFirst(request, { cacheResponse = false } = {}) {
  try {
    const response = await fetch(request);
    if (cacheResponse && response.ok) {
      const clone = response.clone();
      const cache = await caches.open(CACHE_NAME);
      await cache.put(request, clone);
    }
    return response;
  } catch (error) {
    const cached = await caches.match(request);
    if (cached) return cached;
    if (request.mode === 'navigate') {
      const offline = await caches.match('/offline.html');
      if (offline) return offline;
    }
    throw error;
  }
}

async function cacheFirst(request) {
  const cached = await caches.match(request);
  if (cached) return cached;
  const response = await fetch(request);
  if (response.ok) {
    const clone = response.clone();
    const cache = await caches.open(STATIC_CACHE);
    await cache.put(request, clone);
  }
  return response;
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (!url.protocol.startsWith('http')) return;

  // Never intercept cross-origin embeds/media (vidsrc, TMDB images, etc.).
  if (url.origin !== self.location.origin) return;

  // API: network-first, do not serve stale data when network works.
  if (url.pathname.startsWith('/api/')) {
    event.respondWith(networkFirst(request));
    return;
  }

  // Pages / RSC / data: network-first, cache only as offline fallback.
  if (isPageOrData(request, url)) {
    event.respondWith(networkFirst(request, { cacheResponse: request.mode === 'navigate' }));
    return;
  }

  // Immutable hashed assets and images: cache-first.
  if (isImmutableStatic(url)) {
    event.respondWith(cacheFirst(request));
    return;
  }

  // Everything else same-origin: network-first.
  event.respondWith(networkFirst(request));
});
