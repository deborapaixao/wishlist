// Service worker simples: guarda os arquivos do app pra abrir rápido.
// Sempre tenta a versão nova primeiro; sem internet, usa a guardada.
const CACHE = 'wishlist-v2';
const ARQUIVOS = ['./', 'index.html', 'styles.css', 'app.js', 'celebra.js', 'config.js', 'manifest.webmanifest',
  'img/logo.svg', 'img/aurora.jpg', 'img/sasha.jpg', 'img/sortida-1.svg', 'img/sortida-2.svg', 'img/sortida-3.svg', 'img/sortida-4.svg',
  'icons/icon-192.png', 'icons/icon-512.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ARQUIVOS)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  e.respondWith(
    fetch(e.request).then((r) => {
      const copia = r.clone();
      caches.open(CACHE).then((c) => c.put(e.request, copia));
      return r;
    }).catch(() => caches.match(e.request).then((r) => r || caches.match('index.html')))
  );
});
