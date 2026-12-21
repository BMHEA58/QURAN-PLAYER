'use strict';
/* منصة المسلم — المرحلة 5: Service Worker
   - الصفحة والملفات الأساسية: من الذاكرة فوراً ثم تحديث في الخلفية
   - بيانات النص والقرّاء (APIs): الشبكة أولاً، وإن تأخرت أو انقطعت فالنسخة المحفوظة
   - الخطوط: من الذاكرة مع تحديث خلفي
   - الصوت: لا يعترضه هذا الملف (يُدار في المرحلة 6 عبر التنزيل الصريح) */

const VERSION = 'V2.12.31';
const SHELL = `qp-shell-${VERSION}`;
const API = 'quran-api-v1';
const FONTS = 'qp-fonts-v1';
const IMAGES = 'qp-images-v1';
const KEEP = [SHELL, API, FONTS, IMAGES, 'quran-audio-v1'];
const NET_TIMEOUT = 4000; // بعدها نستخدم النسخة المحفوظة إن وُجدت (اتصال بطيء)

const SHELL_FILES = [
  './', 'index.html', 'quran.html', 'live.html', 'tafsir.html', 'stories.html', 'lessons.html', 'library.html', 'favorites.html', 'theme.css', 'style.css', 'fonts/IBMPlexSansArabic-Regular.woff2', 'fonts/IBMPlexSansArabic-Medium.woff2', 'fonts/IBMPlexSansArabic-Bold.woff2', 'platform.css', 'player-core.js', 'activity.js', 'favorites.js', 'platform-api.js', 'platform.js', 'session.js', 'app-core.js', 'app-data.js', 'app-player.js', 'app-text.js', 'app-search.js', 'app-offline.js', 'app-ui.js', 'app-boot.js', 'i18n.js', 'storage.js', 'combobox.js', 'quran-data.js', 'search.js', 'images.js', 'manifest.json', 'offline.html',
  'icons/icon-32.png', 'icons/icon-72.png', 'icons/icon-96.png', 'icons/icon-128.png',
  'icons/icon-144.png', 'icons/icon-152.png', 'icons/icon-192.png', 'icons/icon-384.png',
  'icons/icon-512.png', 'icons/maskable-192.png', 'icons/maskable-512.png', 'icons/apple-touch-icon.png'
];

self.addEventListener('install', event => {
  // cache: 'reload' = نجلب النسخة الحالية من الخادم لا من ذاكرة المتصفح (لئلا تُحفظ ملفات قديمة بجوار صفحة جديدة)
  event.waitUntil(caches.open(SHELL)
    .then(c => c.addAll(SHELL_FILES.map(f => new Request(f, { cache: 'reload' }))))
    .then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const name of await caches.keys()) if (!KEEP.includes(name)) await caches.delete(name);
    await self.clients.claim();
  })());
});

const timeoutWith = (value, ms) => new Promise(resolve => setTimeout(() => resolve(value), ms));

async function networkFirst(event, cacheName) {
  const req = event.request;
  const cache = await caches.open(cacheName);
  const cached = await cache.match(req);
  const net = fetch(req).then(res => {
    if (res.ok) { cache.put(req, res.clone()); return res; }
    return cached || res;
  });
  if (!cached) return net;
  event.waitUntil(net.catch(() => {}));
  return Promise.race([net.catch(() => cached), timeoutWith(cached, NET_TIMEOUT)]);
}

async function staleWhileRevalidate(event, cacheName, ignoreSearch) {
  const req = event.request;
  const cache = await caches.open(cacheName);
  const cached = await cache.match(req, { ignoreSearch });
  // ملفات الموقع: نتحقق من الخادم مباشرة عند التحديث الخلفي (no-cache) فلا تعلق نسخة قديمة من ذاكرة HTTP
  const net = fetch(ignoreSearch ? new Request(req.url, { cache: 'no-cache' }) : req)
    .then(res => { if (res.ok) cache.put(req, res.clone()); return res; });
  if (cached) { event.waitUntil(net.catch(() => {})); return cached; }
  return net;
}

async function trim(cacheName, max) { // نحدّ عدد الصور المحفوظة
  const cache = await caches.open(cacheName);
  const keys = await cache.keys();
  for (const k of keys.slice(0, Math.max(0, keys.length - max))) await cache.delete(k);
}

async function navigate(event) {
  const req = event.request;
  const cache = await caches.open(SHELL);
  const cached = await cache.match(req, { ignoreSearch: true });
  const net = fetch(new Request(req, { cache: 'no-cache' }))
    .then(res => { if (res.ok) cache.put(req, res.clone()); return res; });
  if (cached) { event.waitUntil(net.catch(() => {})); return cached; }
  try { return await net; } catch {
    return (await cache.match('index.html')) || (await cache.match('offline.html')) || Response.error();
  }
}

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  if (req.mode === 'navigate') return event.respondWith(navigate(event));
  if (url.origin === self.location.origin) return event.respondWith(staleWhileRevalidate(event, SHELL, true));
  // api.mp3quran.net = الإصدار v4 (مساره /v4/ لا /api/)؛ www.mp3quran.net/api/v3 = الإصدار v3 الاحتياطي
  if (url.hostname === 'api.alquran.cloud' || url.hostname === 'api.mp3quran.net' ||
      (url.hostname === 'ar.wikipedia.org' && url.pathname === '/w/api.php') ||
      (url.hostname.endsWith('mp3quran.net') && url.pathname.startsWith('/api/'))) {
    return event.respondWith(networkFirst(event, API));
  }
  if (url.hostname === 'cdn.jsdelivr.net') { // خط ورش (مجمع الملك فهد) ونص ورش
    if (url.pathname.startsWith('/gh/thetruetruth/quran-data-kfgqpc')) return event.respondWith(staleWhileRevalidate(event, FONTS, false));
    if (url.pathname.startsWith('/gh/fawazahmed0/quran-api')) return event.respondWith(staleWhileRevalidate(event, API, false));
  }
  if (url.hostname === 'upload.wikimedia.org') { // صور القرّاء
    event.waitUntil(trim(IMAGES, 80));
    return event.respondWith(staleWhileRevalidate(event, IMAGES, false));
  }
  if (url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com') {
    return event.respondWith(staleWhileRevalidate(event, FONTS, false));
  }
  // ملفات الصوت وغيرها: دون اعتراض (يتولاها المتصفح مباشرة ويدعم التقديم والتأخير)
});
