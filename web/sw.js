// Offline play: the network first, so updates show at once; the saved copy when there isn't one.
const CACHE = 'undershine-7';
const FILES = ['./', 'index.html', 'style.css', 'undershine.wasm', 'manifest.webmanifest', 'fonts/outfit.woff2', 'fonts/unbounded.woff2', 'icons/icon-192.png', ...['lake', 'synthwave', 'inkfold', 'ringfall', 'everwild', 'glimmerwood'].map((f) => `img/${f}.jpg`), ...['main', 'themes', 'game', 'stage', 'render', 'shaders', 'ringfall', 'everwild', 'glimmer', 'gl', 'audio', 'ai-worker'].map((f) => `js/${f}.js`)];
self.addEventListener('install', (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith('undershine-') && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(fetch(e.request, { cache: 'no-cache' }).then((r) => { if (r.ok) { const copy = r.clone(); e.waitUntil(caches.open(CACHE).then((c) => c.put(e.request, copy))); } return r; }).catch(async () => (await caches.match(e.request)) || (e.request.mode === 'navigate' ? caches.match('index.html') : Response.error())));
});
