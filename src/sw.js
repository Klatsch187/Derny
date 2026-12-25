// Keeps a complete copy of one build. A new build is fetched in the background and
// takes over once the page says so (see updates.ts), never in the middle of a ride.
const CACHE = 'derny-__VERSION__';
const FILES = __FILES__;

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('derny-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('message', (e) => {
  if (e.data === 'update') self.skipWaiting();
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  e.respondWith(
    caches
      .open(CACHE)
      .then((c) => c.match(e.request.mode === 'navigate' ? './' : e.request, { ignoreSearch: true, ignoreVary: true }))
      .then((hit) => hit ?? fetch(e.request)),
  );
});
