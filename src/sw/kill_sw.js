// The kill-switch worker (ours). With PWA_KILL_SWITCH=1 the build plugin writes
// this file, unchanged, as dist/sw.js, and the page no longer registers a worker.
// A phone that holds the normal worker finds this one on its next online open:
//   install:  skipWaiting, so it does not wait behind the old worker (which keeps
//             the page open); the normal worker has no skipWaiting on purpose.
//   activate: delete every puzzles-* cache, take over the open pages, unregister
//             itself, then reload each window so it comes back with no worker.
// Nothing here caches or answers a request, so every request goes to the network.

const PREFIX = 'puzzles-';

self.addEventListener('install', (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys()) {
        if (key.startsWith(PREFIX)) await caches.delete(key);
      }
      await self.clients.claim();
      const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      await self.registration.unregister();
      for (const client of windows) await client.navigate(client.url).catch(() => {});
    })(),
  );
});
