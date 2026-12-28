// C1 Path service worker. No external requests: everything comes from this origin.
// App files: stale-while-revalidate (open instantly offline; updates arrive on the next load).
// data/*: network first, so new batches appear, with the cached copy as the offline fallback.
const VERSION = 'c1path-v4'; // bump to purge files that were deleted from the app
const SHELL = [
  './', 'index.html', 'manifest.webmanifest', 'css/style.css',
  'fonts/newsreader-latin-wght-normal.woff2', 'fonts/newsreader-latin-wght-italic.woff2', 'fonts/instrument-sans-latin-wght-normal.woff2',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png', 'icons/apple-touch-icon.png',
  'js/app.js', 'js/backup.js', 'js/collocation.js', 'js/config.js', 'js/cuecards.js', 'js/cueflow.js', 'js/dayclock.js', 'js/engine.js', 'js/exam.js',
  'js/exercises.js', 'js/flows.js', 'js/importer.js', 'js/matcher.js', 'js/path.js', 'js/planner.js', 'js/rules.js',
  'js/scheduler.js', 'js/screens.js', 'js/sessionflow.js', 'js/spot.js', 'js/state.js', 'js/stats.js', 'js/store.js',
  'js/streak.js', 'js/sync.js', 'js/ui.js', 'js/validate.js',
];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(VERSION);
    await cache.addAll(SHELL.map((u) => new Request(u, { cache: 'reload' })));
    try { // content is cached too, but a failure here must not block the install
      const res = await fetch('data/manifest.json', { cache: 'no-store' });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      await cache.put('data/manifest.json', res.clone());
      const manifest = await res.json();
      await Promise.all((manifest.files || []).map(async (f) => {
        try { const r = await fetch(`data/${f}`, { cache: 'no-store' }); if (r.ok) await cache.put(`data/${f}`, r); } catch { /* later */ }
      }));
    } catch { /* offline install: the shell alone is enough to start */ }
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const k of await caches.keys()) if (k !== VERSION) await caches.delete(k);
    await self.clients.claim();
  })());
});

async function networkFirst(request) {
  const cache = await caches.open(VERSION);
  try {
    const res = await fetch(request);
    if (!res.ok) throw new Error('HTTP ' + res.status);
    await cache.put(request, res.clone());
    return res;
  } catch {
    const hit = await cache.match(request, { ignoreSearch: true });
    if (hit) return hit;
    throw new Error('offline and not cached');
  }
}

async function staleWhileRevalidate(request) {
  const cache = await caches.open(VERSION);
  const hit = await cache.match(request, { ignoreSearch: true });
  const update = fetch(request).then((res) => { if (res.ok) cache.put(request, res.clone()); return res; }).catch(() => null);
  if (hit) return hit;
  const res = await update;
  if (res) return res;
  if (request.mode === 'navigate') return (await cache.match('index.html')) || Response.error();
  return Response.error();
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  event.respondWith(url.pathname.includes('/data/') ? networkFirst(req) : staleWhileRevalidate(req));
});
