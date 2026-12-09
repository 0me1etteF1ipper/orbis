/**
 * Borderline Curious service worker: lets the installed app (and the website) work offline.
 *
 * Network first for Borderline Curious's own files (revalidated with the server, so a new version on GitHub Pages shows up as
 * soon as you're online, never a mix of old and new files);
 * every response is also saved in the cache, which is used when there's no connection. Google Fonts are served
 * from the cache first and refreshed in the background. js/core/install.js registers this file and fetches all
 * screens, quiz modes, data and flags once, so everything works offline after the first visit.
 * Bump CACHE when the caching strategy changes (old caches are deleted on activate).
 */
const CACHE = 'orbis-v1';
const SHELL = ['./', './index.html', './manifest.webmanifest'];

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(SHELL)).catch(() => {}));
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) if (key !== CACHE) await caches.delete(key);
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin === self.location.origin) event.respondWith(networkFirst(req));
  else if (url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com') event.respondWith(cacheFirst(req));
});

async function networkFirst(req) {
  const cache = await caches.open(CACHE);
  try {
    // 'no-cache' = ask the server (a cheap 304 when unchanged) instead of trusting the browser's 10-minute HTTP cache.
    // A navigation request can't be re-issued with options, so the page itself is fetched by URL.
    let res = await (req.mode === 'navigate' ? fetch(req.url, { cache: 'no-cache', credentials: 'same-origin' }) : fetch(req, { cache: 'no-cache' }));
    if (req.mode === 'navigate' && res.redirected) res = await fetch(req); // let the browser follow page redirects itself
    if (res.ok && res.type === 'basic') cache.put(req, res.clone()).catch(() => {});
    return res;
  } catch (err) {
    const hit = await cache.match(req, { ignoreSearch: req.mode === 'navigate' });
    if (hit) return hit;
    if (req.mode === 'navigate') {
      const shell = (await cache.match('./index.html')) || (await cache.match('./'));
      if (shell) return shell;
    }
    throw err;
  }
}

async function cacheFirst(req) {
  const cache = await caches.open(CACHE);
  const hit = await cache.match(req);
  const refresh = fetch(req)
    .then((res) => {
      if (res.ok) cache.put(req, res.clone()).catch(() => {});
      return res;
    })
    .catch(() => hit || Response.error());
  return hit || refresh;
}
