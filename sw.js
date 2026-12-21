/* NusaNet service worker
   - index.html, sw.js, manifest: NETWORK-FIRST -> kalau file di hosting ditimpa, pemain langsung dapat yang baru.
   - Jaringan lambat (>4 dtk) / offline: pakai salinan tersimpan, lalu diperbarui di latar belakang.
   - Ikon & file lain: stale-while-revalidate.
   Naikkan VERSION hanya jika ingin membuang seluruh cache lama. */
const VERSION = '1.0.0';
const CACHE = 'nusanet-' + VERSION;
const PRECACHE = ['./', 'index.html', 'manifest.webmanifest', 'privacy.html',
  'icon-192.png', 'icon-512.png', 'icon-512-maskable.png', 'apple-touch-icon.png'];
const NET_TIMEOUT = 4000;

self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    const c = await caches.open(CACHE);
    await Promise.allSettled(PRECACHE.map((u) => c.add(new Request(u, { cache: 'reload' }))));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => k.startsWith('nusanet-') && k !== CACHE).map((k) => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener('message', (e) => { if (e.data === 'SKIP_WAITING') self.skipWaiting(); });

function isCore(req, url) {
  return req.mode === 'navigate' || /\.(html|webmanifest|js|json)$/.test(url.pathname) || url.pathname.endsWith('/');
}

async function networkFirst(e, req) {
  const cache = await caches.open(CACHE);
  const key = req.mode === 'navigate' ? 'index.html' : req;
  const net = fetch(req.mode === 'navigate' ? new Request('index.html', { cache: 'no-store' }) : new Request(req, { cache: 'no-store' }))
    .then((res) => { if (res && res.ok) cache.put(key, res.clone()); return res; });
  const cached = await cache.match(key);
  if (!cached) return net.catch(() => Response.error());
  e.waitUntil(net.catch(() => {}));
  const timeout = new Promise((r) => setTimeout(() => r(cached), NET_TIMEOUT));
  return Promise.race([net.catch(() => cached), timeout]);
}

async function staleWhileRevalidate(e, req) {
  const cache = await caches.open(CACHE);
  const cached = await cache.match(req);
  const net = fetch(req).then((res) => { if (res && res.ok) cache.put(req, res.clone()); return res; }).catch(() => null);
  if (cached) { e.waitUntil(net); return cached; }
  return (await net) || Response.error();
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;
  if (url.pathname.includes('/.well-known/')) return;
  e.respondWith(isCore(req, url) ? networkFirst(e, req) : staleWhileRevalidate(e, req));
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
    for (const c of list) if ('focus' in c) return c.focus();
    return self.clients.openWindow('./');
  }));
});
