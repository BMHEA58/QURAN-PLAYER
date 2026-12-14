'use strict';
/* مشغل القرآن الكريم — المرحلة 6: التنزيل والحفظ للاستماع دون إنترنت */

const Offline = (() => {
  const CACHE = 'quran-audio-v1';  // الملفات الصوتية المحفوظة (مفتاح كل ملف = رابطه الأصلي)
  const META_KEY = 'qp:saved';     // سجل خفيف: السورة والقارئ والحجم وتاريخ الحفظ
  let meta = {};
  let blobUrl = null;

  const readMeta = () => { try { return JSON.parse(localStorage.getItem(META_KEY)) || {}; } catch { return {}; } };
  const writeMeta = () => { try { localStorage.setItem(META_KEY, JSON.stringify(meta)); } catch { /* تجاهل */ } };
  const supported = typeof caches !== 'undefined'; // يتطلب HTTPS أو localhost

  // نزامن السجل مع ما هو موجود فعلاً في ذاكرة المتصفح (قد يحذفه المتصفح عند ضيق المساحة)
  const ready = (async () => {
    meta = readMeta();
    if (!supported) { meta = {}; return; }
    try {
      const cache = await caches.open(CACHE);
      const urls = new Set((await cache.keys()).map(r => r.url));
      Object.keys(meta).forEach(u => { if (!urls.has(u)) delete meta[u]; });
      writeMeta();
    } catch { meta = {}; }
  })();

  const has = url => url in meta;
  const list = () => Object.entries(meta).map(([url, m]) => ({ url, ...m })).sort((a, b) => b.t - a.t);
  const totalSize = () => Object.values(meta).reduce((a, m) => a + (m.size || 0), 0);

  /* ---------- جلب الملف مع تقدّم ---------- */
  async function fetchBlob(url, onProgress, signal) {
    const res = await fetch(url, { signal, mode: 'cors' });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const total = Number(res.headers.get('content-length')) || 0;
    if (!res.body) {
      const b = await res.blob();
      if (onProgress) onProgress(b.size, b.size);
      return b;
    }
    const reader = res.body.getReader();
    const chunks = [];
    let got = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      got += value.length;
      if (onProgress) onProgress(got, total);
    }
    if (total && got !== total) throw new Error('تنزيل ناقص');
    return new Blob(chunks, { type: 'audio/mpeg' });
  }

  /* ---------- الحفظ داخل التطبيق (Cache API) ---------- */
  async function put(url, blob, info) {
    const cache = await caches.open(CACHE);
    await cache.put(url, new Response(blob, { headers: { 'Content-Type': 'audio/mpeg' } }));
    meta[url] = { ...info, size: blob.size, t: Date.now() };
    writeMeta();
    try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); } catch { /* تجاهل */ }
  }

  async function save(url, info, onProgress, signal) {
    const blob = await fetchBlob(url, onProgress, signal);
    await put(url, blob, info);
    return blob;
  }

  async function blob(url) {
    const res = await (await caches.open(CACHE)).match(url);
    if (!res) { delete meta[url]; writeMeta(); throw new Error('غير محفوظة'); }
    return res.blob();
  }

  // رابط مؤقت لتشغيل الملف المحفوظ في عنصر <audio> (يدعم التقديم والتأخير)
  async function objectUrl(url) {
    const b = await blob(url);
    if (blobUrl) URL.revokeObjectURL(blobUrl);
    return (blobUrl = URL.createObjectURL(b));
  }

  async function remove(url) {
    await (await caches.open(CACHE)).delete(url);
    delete meta[url];
    writeMeta();
  }
  async function clear() {
    await caches.delete(CACHE);
    meta = {};
    writeMeta();
  }
  async function estimate() {
    try { const e = await navigator.storage.estimate(); return { used: e.usage || 0, quota: e.quota || 0 }; } catch { return null; }
  }

  /* ---------- مجلد على الجهاز (File System Access API: كروم وإيدج على الكمبيوتر) ---------- */
  const folderSupported = typeof showDirectoryPicker === 'function' && typeof indexedDB !== 'undefined';

  const idb = () => new Promise((ok, fail) => {
    const r = indexedDB.open('qp-db', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('kv');
    r.onsuccess = () => ok(r.result);
    r.onerror = () => fail(r.error);
  });
  const kv = async (mode, fn) => {
    const db = await idb();
    return new Promise((ok, fail) => {
      const tx = db.transaction('kv', mode);
      const q = fn(tx.objectStore('kv'));
      tx.oncomplete = () => ok(q.result);
      tx.onerror = () => fail(tx.error);
    });
  };

  async function pickFolder() {
    const h = await showDirectoryPicker({ mode: 'readwrite' });
    await kv('readwrite', s => s.put(h, 'folder'));
    return h;
  }
  async function folderName() {
    if (!folderSupported) return null;
    try { const h = await kv('readonly', s => s.get('folder')); return h ? h.name : null; } catch { return null; }
  }
  // المجلد المختار سابقاً إن كانت صلاحية الكتابة متاحة (ask=true يطلبها: يجب أن يكون من ضغطة المستخدم)
  async function folder(ask) {
    if (!folderSupported) return null;
    const h = await kv('readonly', s => s.get('folder'));
    if (!h) return null;
    let p = await h.queryPermission({ mode: 'readwrite' });
    if (p !== 'granted' && ask) p = await h.requestPermission({ mode: 'readwrite' });
    return p === 'granted' ? h : null;
  }
  async function forgetFolder() { await kv('readwrite', s => s.delete('folder')); }
  async function writeFile(handle, name, b) {
    const w = await (await handle.getFileHandle(name, { create: true })).createWritable();
    await w.write(b);
    await w.close();
  }

  return {
    supported, ready, has, list, totalSize, fetchBlob, save, blob, objectUrl, remove, clear, estimate,
    folderSupported, pickFolder, folderName, folder, forgetFolder, writeFile,
    // مخزن عام صغير في IndexedDB (للجلسة وغيرها)
    kvGet: key => kv('readonly', s => s.get(key)),
    kvSet: (key, value) => kv('readwrite', s => s.put(value, key))
  };
})();
