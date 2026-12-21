/* إدارة يلا نذاكر — service worker بسيط: بيخلي الصفحة قابلة للتثبيت
   وبتفتح من غير نت (نسخة محفوظة من صفحة الإدارة). */
const CACHE = 'yn-admin-v11';
const SHELL = ['./', './index.html', './manifest.webmanifest'];

self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    const c = await caches.open(CACHE);
    await Promise.allSettled(SHELL.map((u) => c.add(new Request(u, { cache: 'reload' }))));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => k.indexOf('yn-admin-') === 0 && k !== CACHE).map((k) => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  let url; try { url = new URL(req.url); } catch (err) { return; }
  if (url.origin !== self.location.origin) return;
  if (req.mode === 'navigate') {
    e.respondWith((async () => {
      try {
        const res = await fetch(new Request(req.url, { cache: 'reload', credentials: 'same-origin' }));
        if (res && res.ok) {
          const c = await caches.open(CACHE);
          c.put(new Request('./index.html'), res.clone()).catch(() => {});
          return res;
        }
        throw new Error('bad');
      } catch (err) {
        const c = await caches.open(CACHE);
        return (await c.match('./index.html')) || (await c.match('./')) || Response.error();
      }
    })());
  }
});
