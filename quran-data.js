'use strict';
/* مشغل القرآن الكريم — النص القرآني (AlQuran Cloud) وتوقيت الآيات (MP3Quran) */

const QuranData = (() => {
  const API = 'https://api.alquran.cloud/v1';
  const MP3 = 'https://mp3quran.net/api/v3';
  const KEEP = 6;          // عدد السور المحفوظة في المتصفح لكل نوع: لا إعادة جلب بعد تحديث الصفحة
  const TTL = 7 * 864e5;
  const surahCache = new Map();       // رقم السورة ← وعد بـ { count, basmala, ayahs[], weights[] }
  const translationCache = new Map(); // رقم السورة ← وعد بمصفوفة الترجمة
  const timingCache = new Map();      // "قراءة_سورة" ← توقيت الآيات
  let readsMap = null, readsFailed = 0;

  /* ---------- البسملة ---------- */
  // الـ API يضع البسملة داخل الآية الأولى لكل سورة (عدا الفاتحة). نطابق حروفها فقط
  // متجاهلين التشكيل والمسافات والرموز الخفية، ثم نحذفها لتُعرض سطراً مستقلاً بلا رقم.
  const SKEL = 'بسماللهالرحمنالرحيم';
  const IGNORE = /[\s\u200B-\u200F\u202A-\u202E\u2060\uFEFF\u0640\u064B-\u065F\u0670\u06D6-\u06ED]/;
  const LETTER = { '\u0671': '\u0627', '\u06CC': '\u064A', '\u0649': '\u064A' };

  function stripBasmala(text) {
    const clean = text.trim();
    let k = 0, i = 0;
    for (; i < clean.length && k < SKEL.length; i++) {
      const c = clean[i];
      if (IGNORE.test(c)) continue;
      if ((LETTER[c] || c) !== SKEL[k]) return clean; // ليست بسملة
      k++;
    }
    if (k < SKEL.length) return clean;
    while (i < clean.length && IGNORE.test(clean[i]) && !/\s/.test(clean[i])) i++; // تشكيل آخر حرف
    return clean.slice(i).trim() || clean;
  }

  const letterCount = t => [...t].filter(c => !IGNORE.test(c)).length;

  /* ---------- التخزين المحلي ---------- */
  function recall(kind, n) {
    try { return JSON.parse(localStorage.getItem(`qp:${kind}:${n}`)) || null; } catch { return null; }
  }
  function persist(kind, n, data) {
    const key = `${kind}:${n}`;
    try {
      localStorage.setItem('qp:' + key, JSON.stringify(data));
      const idx = JSON.parse(localStorage.getItem('qp:idx') || '[]').filter(k => k !== key);
      idx.push(key);
      while (idx.length > KEEP * 3) localStorage.removeItem('qp:' + idx.shift());
      localStorage.setItem('qp:idx', JSON.stringify(idx));
    } catch { /* التخزين ممتلئ */ }
  }
  // حذف نصوص محفوظة بالصيغة القديمة (كانت تحتفظ بالبسملة داخل الآية الأولى)
  try {
    const idx = JSON.parse(localStorage.getItem('qp:idx') || '[]');
    idx.filter(k => k.startsWith('txt:')).forEach(k => localStorage.removeItem('qp:' + k));
    localStorage.setItem('qp:idx', JSON.stringify(idx.filter(k => !k.startsWith('txt:'))));
  } catch { /* تجاهل */ }

  const signal = () => (AbortSignal.timeout ? AbortSignal.timeout(15000) : undefined);

  function memo(cache, n, load) {
    if (!cache.has(n)) cache.set(n, load(n).catch(err => { cache.delete(n); throw err; }));
    return cache.get(n);
  }

  /* ---------- النص والترجمة (AlQuran Cloud) ---------- */
  async function fetchEdition(n, edition) {
    const res = await fetch(`${API}/surah/${n}/${edition}`, { signal: signal() });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const json = await res.json();
    if (json.code !== 200 || !json.data || !Array.isArray(json.data.ayahs)) throw new Error('بيانات غير صالحة');
    return json.data;
  }

  async function loadSurah(n) {
    let s = recall('txt2', n);
    if (!s || !Array.isArray(s.ayahs)) {
      const d = await fetchEdition(n, 'quran-uthmani');
      // الفاتحة: البسملة هي الآية الأولى فتبقى. التوبة: لا بسملة. بقية السور: بسملة مستقلة غير مرقمة.
      const ayahs = d.ayahs.map((a, i) => (i === 0 && n !== 1 ? stripBasmala(a.text) : a.text.trim()));
      s = { count: d.numberOfAyahs || ayahs.length, basmala: n !== 1 && n !== 9, ayahs, weights: ayahs.map(letterCount) };
      persist('txt2', n, s);
    }
    return s;
  }

  async function loadTranslation(n) {
    let t = recall('tr', n);
    if (!Array.isArray(t)) {
      t = (await fetchEdition(n, 'en.sahih')).ayahs.map(a => a.text.trim());
      persist('tr', n, t);
    }
    return t;
  }

  /* ---------- توقيت الآيات (MP3Quran) ---------- */
  const normServer = u => String(u || '').replace(/^http:/, 'https:').replace(/\/*$/, '/').toLowerCase();

  async function timingReads() {
    if (readsMap) return readsMap;
    try {
      const c = JSON.parse(localStorage.getItem('qp:tmreads'));
      if (c && Date.now() - c.t < TTL) return (readsMap = new Map(c.d));
    } catch { /* تجاهل */ }
    const res = await fetch(`${MP3}/ayat_timing/reads`, { signal: signal() });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const json = await res.json();
    const list = Array.isArray(json) ? json : (json.reads || json.data || []);
    const entries = list.filter(r => r && r.id && r.folder_url).map(r => [normServer(r.folder_url), r.id]);
    try { localStorage.setItem('qp:tmreads', JSON.stringify({ t: Date.now(), d: entries })); } catch { /* تجاهل */ }
    return (readsMap = new Map(entries));
  }

  // يعيد [[آية، بداية_ms، نهاية_ms], ...] (الآية 0 = البسملة/المقدمة) أو null إن لم يتوفر توقيت دقيق
  async function getTiming(server, n) {
    if (!readsMap && Date.now() - readsFailed < 60000) return null;
    let id;
    try { id = (await timingReads()).get(normServer(server)); } catch { readsFailed = Date.now(); return null; }
    if (!id) return null;
    const key = `${id}_${n}`;
    if (timingCache.has(key)) return timingCache.get(key);
    let t = recall('tm', key);
    if (!Array.isArray(t)) {
      try {
        const res = await fetch(`${MP3}/ayat_timing?surah=${n}&read=${id}`, { signal: signal() });
        if (!res.ok) return null;
        const raw = await res.json();
        if (!Array.isArray(raw)) return null;
        t = raw.map(a => [Number(a.ayah), Number(a.start_time), Number(a.end_time)])
          .filter(r => r.every(Number.isFinite))
          .sort((a, b) => a[1] - b[1]);
        if (!t.length) return null;
        persist('tm', key, t);
      } catch { return null; }
    }
    timingCache.set(key, t);
    return t;
  }

  return {
    getSurah: n => memo(surahCache, n, loadSurah),
    getTranslation: n => memo(translationCache, n, loadTranslation),
    getTiming, stripBasmala, letterCount
  };
})();
