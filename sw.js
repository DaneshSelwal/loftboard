/* Loftboard offline support. Fresh files are used when online; the saved copy is used when not.
   Every script in index.html must also be listed here. */
const NAME = 'loftboard-6';
const FILES = [
  './',
  'index.html',
  'icon.svg',
  'manifest.webmanifest',
  'css/app.css',
  'js/core.js',
  'js/shapes.js',
  'js/store.js',
  'js/db.js',
  'js/render.js',
  'js/input.js',
  'js/connect.js',
  'js/arrange.js',
  'js/icons.js',
  'js/files.js',
  'js/explain.js',
  'js/present.js',
  'js/layout.js',
  'js/diagram.js',
  'js/library.js',
  'js/search.js',
  'js/boards.js',
  'js/formats.js',
  'js/access.js',
  'js/comments.js',
  'js/live.js',
  'js/relay-address.js',
  'js/room.js',
  'js/github.js',
  'js/saving.js',
  'js/navigate.js',
  'js/ui.js',
  'js/sample.js',
  'js/main.js',
];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(NAME).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'no-cache' })))).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((all) => Promise.all(all.filter((k) => k.startsWith('loftboard-') && k !== NAME).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || e.request.headers.has('authorization') || new URL(e.request.url).origin !== location.origin) return;
  // Always ask the server if a file changed, so an update never mixes old and new files.
  e.respondWith(fetch(e.request, { cache: 'no-cache' }).then((r) => {
    if (r.ok) { const copy = r.clone(); caches.open(NAME).then((c) => c.put(e.request, copy)); }
    return r;
  }).catch(() => caches.match(e.request, { ignoreSearch: true }).then((r) => r || (e.request.mode === 'navigate' ? caches.match('index.html') : Response.error()))));
});
