/* يلا نذاكر — service worker
   التطبيق يفتح ويشتغل من غير نت بعد أول تحميل.
   صور الدروس تتكاش أول مرة، وفيديوهات الدروس تتكاش أول ما تتفرج عليها
   (مش بننزّل الـ 328 ميجا كلهم مرة واحدة).
   غرفة المذاكرة (Jitsi) وفيديوهات يوتيوب لازم نت. */

const SHELL_CACHE = 'yn-shell-v13';   /* index.html + manifest */
const ASSET_CACHE = 'yn-assets';     /* صور الدروس (أسماء ثابتة بالمحتوى) */
const VIDEO_CACHE = 'yn-videos';     /* فيديوهات اتفرج عليها المستخدم */
const SHELL_URLS = ['./', './index.html', './manifest.webmanifest'];
const NAV_TIMEOUT_MS = 4000;
const PRECACHE_CONCURRENCY = 6;
const VIDEO_MAX_BYTES = 12 * 1024 * 1024;   /* أكبر درس عندنا ~5 ميجا */
const videoNoCache = new Set();             /* عناوين فشل تكاشها (مساحة/حجم) */

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const shell = await caches.open(SHELL_CACHE);
    await Promise.allSettled(SHELL_URLS.map((u) => shell.add(new Request(u, { cache: 'reload' }))));

    /* قائمة الصور تتقري من index.html الحالي، فالنسخة الجديدة من التطبيق
       مش محتاجة أي تعديل هنا. */
    try {
      const res = await fetch('./index.html', { cache: 'reload' });
      const html = await res.text();
      const found = html.match(/assets\/[A-Za-z0-9._@-]+/g) || [];
      const urls = [...new Set(found)].map((u) => './' + u);
      await precacheAssets(urls);
    } catch (e) { /* التطبيق نفسه اتحفظ فوق؛ الصور هتتكاش وقت الاستخدام */ }

    await self.skipWaiting();
  })());
});

async function precacheAssets(urls) {
  const cache = await caches.open(ASSET_CACHE);
  const queue = urls.slice();
  const worker = async () => {
    while (queue.length) {
      const u = queue.shift();
      try {
        if (await cache.match(u)) continue;
        const res = await fetch(new Request(u, { cache: 'reload' }));
        if (res && res.ok) await cache.put(u, res);
      } catch (e) { /* صورة واحدة فشلت ما توقفش التنزيل */ }
    }
  };
  await Promise.all(Array.from({ length: PRECACHE_CONCURRENCY }, worker));
}

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.map((n) => {
      if (n.indexOf('yn-shell-') === 0 && n !== SHELL_CACHE) return caches.delete(n);
      return null;
    }));
    await self.clients.claim();
  })());
});

self.addEventListener('message', (event) => {
  if (event.data === 'skip-waiting') self.skipWaiting();
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  let url;
  try { url = new URL(req.url); } catch (e) { return; }

  /* مواقع تانية (يوتيوب، Jitsi، خطوط) — سايبينها للشبكة */
  if (url.origin !== self.location.origin) return;

  if (/\/videos\//.test(url.pathname)) {
    event.respondWith(videoResponse(req));
    return;
  }

  if (req.mode === 'navigate') {
    /* صفحة التطبيق بس هي اللي بتتاخد من الكاش؛ أي ملف تاني (زي الـ APK)
       بيروح للشبكة على طول */
    if (!/\/$|\/index\.html$/.test(url.pathname)) return;
    event.respondWith(navigationResponse(req));
    return;
  }
  if (/\/assets\//.test(url.pathname)) {
    event.respondWith(assetResponse(req));
    return;
  }
  event.respondWith(staleWhileRevalidate(req));
});

/* صفحة التطبيق: الشبكة الأول (فالنسخة الجديدة تظهر فورًا)، والكاش لو مفيش نت */
async function navigationResponse(req) {
  const cache = await caches.open(SHELL_CACHE);
  try {
    const res = await withTimeout(fetch(req), NAV_TIMEOUT_MS);
    if (res && res.ok) {
      const ct = res.headers.get('content-type') || '';
      if (ct.indexOf('text/html') === 0) {
        cache.put(new Request('./index.html'), res.clone()).catch(() => {});
      }
      return res;
    }
    throw new Error('bad status ' + (res && res.status));
  } catch (e) {
    const hit = (await cache.match('./index.html')) || (await cache.match('./'));
    if (hit) return hit;
    throw e;
  }
}

/* الصور: الكاش الأول — أسماء الملفات فيها بصمة المحتوى فمفيش خطر نسخة قديمة */
async function assetResponse(req) {
  const cache = await caches.open(ASSET_CACHE);
  const hit = await cache.match(req, { ignoreSearch: true });
  if (hit) return hit;
  const res = await fetch(req);
  if (res && res.ok) cache.put(req, res.clone()).catch(() => {});
  return res;
}

async function staleWhileRevalidate(req) {
  const cache = await caches.open(SHELL_CACHE);
  const hit = await cache.match(req, { ignoreSearch: true });
  const network = fetch(req).then((res) => {
    if (res && res.ok) cache.put(req, res.clone()).catch(() => {});
    return res;
  });
  return hit || network;
}

/* ---------- فيديوهات الدروس ----------
   أول تشغيل: بيتحمّل من الشبكة ويتكاش وهو شغّال.
   بعد كده: بيتشغّل من الكاش من غير نت (بندعم طلبات Range عشان التقديم/الرجوع).
   لو التكاش فشل (مساحة) الفيديو بيكمّل من الشبكة عادي، ولو مفيش نت
   الطلب بيفشل فالتطبيق بيوري سطر "الفيديو محتاج نت" بتاعه. */
async function videoResponse(req) {
  const url = req.url.split('#')[0];
  const cache = await caches.open(VIDEO_CACHE);

  let cached = null;
  try { cached = await cache.match(url, { ignoreSearch: true }); } catch (e) { cached = null; }
  if (cached) return rangeFromCached(req, cached);

  if (videoNoCache.has(url)) return fetch(req);

  let res;
  try {
    res = await fetch(new Request(url, { cache: 'no-store' }));
  } catch (e) {
    /* مفيش نت ومفيش نسخة محفوظة: نسيبه يفشل عشان التطبيق يوري سطره */
    throw e;
  }
  if (!res || !res.ok || res.status !== 200) return res;

  const len = Number(res.headers.get('content-length') || 0);
  if (len && len > VIDEO_MAX_BYTES) { videoNoCache.add(url); return res; }

  /* مساحة كفاية؟ لو لأ، نكمّل من الشبكة بس */
  let room = true;
  try {
    if (navigator.storage && navigator.storage.estimate) {
      const est = await navigator.storage.estimate();
      const free = (est.quota || 0) - (est.usage || 0);
      if (len && free < len * 2) room = false;
    }
  } catch (e) { room = true; }

  if (room) {
    const copy = res.clone();
    cache.put(new Request(url), copy).then(async () => {
      /* تأكيد إن الملف اتخزن كامل (لو المستخدم قفل الفيديو في النص) */
      try {
        const stored = await cache.match(url);
        if (len && stored) {
          const blob = await stored.blob();
          if (blob.size !== len) await cache.delete(url);
        }
      } catch (e) {}
    }).catch(() => { videoNoCache.add(url); });
  }
  return res;
}

async function rangeFromCached(req, cached) {
  const range = req.headers.get('range');
  const type = cached.headers.get('content-type') || 'video/mp4';
  if (!range) {
    const headers = { 'content-type': type, 'accept-ranges': 'bytes' };
    const len = cached.headers.get('content-length');
    if (len) headers['content-length'] = len;
    return new Response(cached.body, { status: 200, headers: headers });
  }
  const m = /^bytes=(\d*)-(\d*)$/.exec(range.trim());
  if (!m) return cached;
  const blob = await cached.blob();
  const size = blob.size;
  let start, end;
  if (m[1] === '') {
    const n = parseInt(m[2], 10) || 0;
    if (!n) return cached;
    start = Math.max(0, size - n);
    end = size - 1;
  } else {
    start = parseInt(m[1], 10) || 0;
    end = m[2] ? Math.min(parseInt(m[2], 10), size - 1) : size - 1;
  }
  if (start >= size || start > end) {
    return new Response(null, { status: 416, headers: { 'content-range': 'bytes */' + size } });
  }
  const slice = blob.slice(start, end + 1, type);
  return new Response(slice, {
    status: 206,
    statusText: 'Partial Content',
    headers: {
      'content-type': type,
      'content-range': 'bytes ' + start + '-' + end + '/' + size,
      'content-length': String(end - start + 1),
      'accept-ranges': 'bytes'
    }
  });
}

function withTimeout(promise, ms) {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('timeout')), ms);
    promise.then(
      (v) => { clearTimeout(t); resolve(v); },
      (e) => { clearTimeout(t); reject(e); }
    );
  });
}
