// Terranex pilot service worker.
// Pages are network-first so a fresh build always wins; only a failed network
// falls back to the cached copy or the offline page. Every same-origin page the
// owner opens is cached on that visit, which is what makes the farm screens
// (/farm and its tabs) open with no network after the first load. Static assets are
// cache-first with a background refresh. A new build activates immediately and
// drops every cache from an older version.
const VERSION = 'terranex-farm-v3';
const RUNTIME_LIMIT = 60;
const SHELL_CACHE = `${VERSION}-shell`;
const RUNTIME_CACHE = `${VERSION}-runtime`;
const SHELL_URLS = ['/offline', '/icons/icon-192.png', '/icons/icon-512.png'];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(SHELL_CACHE);
    await cache.addAll(SHELL_URLS);
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(
      keys.filter((key) => !key.startsWith(VERSION)).map((key) => caches.delete(key)),
    );
    await self.clients.claim();
  })());
});

// Keeps the runtime cache from growing forever: the newest entries win.
async function trim(cache) {
  const keys = await cache.keys();
  if (keys.length <= RUNTIME_LIMIT) return;
  await Promise.all(keys.slice(0, keys.length - RUNTIME_LIMIT).map((key) => cache.delete(key)));
}

async function networkFirst(request) {
  const cache = await caches.open(RUNTIME_CACHE);
  try {
    const fresh = await fetch(request);
    if (fresh && fresh.ok) {
      await cache.put(request, fresh.clone());
      await trim(cache);
    }
    return fresh;
  } catch (error) {
    const cached = await cache.match(request);
    if (cached) return cached;
    const offline = await caches.match('/offline');
    if (offline) return offline;
    throw error;
  }
}

async function cacheFirst(request) {
  const cache = await caches.open(RUNTIME_CACHE);
  const cached = await cache.match(request);
  const refresh = fetch(request)
    .then(async (response) => {
      if (response && response.ok) {
        await cache.put(request, response.clone());
        await trim(cache);
      }
      return response;
    })
    .catch(() => null);
  if (cached) return cached;
  const fresh = await refresh;
  return fresh || Response.error();
}

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  const accepts = request.headers.get('accept') || '';
  const isPage = request.mode === 'navigate' || accepts.includes('text/html');
  event.respondWith(isPage ? networkFirst(request) : cacheFirst(request));
});
