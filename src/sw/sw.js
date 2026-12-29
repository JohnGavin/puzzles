// The service worker (ours, no Workbox). tools/vite_pwa_plugin.mjs fills in the
// file list and the hash at build time and writes the result to dist/sw.js.
//
// install:  fetch every listed file past the HTTP cache into one cache named
//           puzzles-<hash>; any failure fails the install, so a half-stored
//           version never activates.
// activate: delete every other puzzles-* cache, then take over open pages.
// fetch:    same-origin GET only; the cache first, the network if it is missing.
//
// There is no skipWaiting: a new version takes over only after every window of
// the app is closed, so a game is never swapped under the player's hands.
// Kill switch: PWA_KILL_SWITCH=1 ships src/sw/kill_sw.js instead (see README).

const HASH = '__HASH__';
const FILES = /* __FILES__ */ [];

const PREFIX = 'puzzles-';
const CACHE = PREFIX + HASH;
const SCOPE = self.registration.scope; // absolute, ends with "/"
const INDEX = new URL('index.html', SCOPE).href;
const ENTRY_PATHS = [new URL(SCOPE).pathname, new URL(INDEX).pathname];

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      try {
        const urls = FILES.map((f) => new URL(f, SCOPE).href);
        const responses = await Promise.all(
          urls.map(async (url) => {
            const res = await fetch(new Request(url, { cache: 'reload' }));
            if (!res.ok) throw new Error(`${url}: ${res.status}`);
            return res;
          }),
        );
        const cache = await caches.open(CACHE);
        await Promise.all(urls.map((url, i) => cache.put(url, responses[i])));
      } catch (err) {
        await caches.delete(CACHE);
        throw err;
      }
    })(),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys()) {
        if (key.startsWith(PREFIX) && key !== CACHE) await caches.delete(key);
      }
      await self.clients.claim();
    })(),
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  // The page itself (the scope root or index.html, query ignored) comes from this
  // worker's own cache. Any other navigation, such as a link to an icon, is
  // answered like a plain request, so it is not swallowed by the page.
  const entry = request.mode === 'navigate' && ENTRY_PATHS.includes(url.pathname);
  event.respondWith(
    (async () => {
      const hit = await caches.match(entry ? INDEX : request, { cacheName: CACHE });
      return hit ?? fetch(request);
    })(),
  );
});
