'use strict';
/* مشغل القرآن الكريم — البحث في آيات القرآن
   نحمّل نص القرآن (بدون تشكيل) من AlQuran Cloud مرة واحدة ونحفظه على الجهاز، ثم نبحث فيه محلياً:
   بحث فوري يعمل دون إنترنت، ويتسامح مع الهمزات والتاء المربوطة والألف المقصورة. */

const AyahSearch = (() => {
  const SOURCE = 'https://api.alquran.cloud/v1/quran/quran-simple-clean';
  const KEY = 'ayah-index-v1';
  const MIN_AYAHS = 6200; // القرآن 6236 آية؛ أقل من ذلك = بيانات ناقصة
  let index = null, loading = null;

  const MARKS = /[\u064B-\u065F\u0670\u0640\u06D6-\u06ED]/g;
  const FOLD = { 'أ': 'ا', 'إ': 'ا', 'آ': 'ا', 'ٱ': 'ا', 'ى': 'ي', 'ة': 'ه', 'ؤ': 'و', 'ئ': 'ي' };
  // توحيد حرف بحرف (يحفظ المواضع) ليُظلَّل الناتج في النص الأصلي
  const fold = s => s.replace(/[أإآٱىةؤئ]/g, c => FOLD[c]);

  /* ---------- حفظ الفهرس في IndexedDB ---------- */
  const idb = () => new Promise((ok, fail) => {
    const r = indexedDB.open('qp-db', 1);
    r.onupgradeneeded = () => { if (!r.result.objectStoreNames.contains('kv')) r.result.createObjectStore('kv'); };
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

  async function build() {
    let rows = null;
    try {
      const saved = await kv('readonly', s => s.get(KEY));
      if (saved && Array.isArray(saved.a) && saved.a.length >= MIN_AYAHS) rows = saved.a;
    } catch { /* لا تخزين متاح: نجلب من الشبكة */ }

    if (!rows) {
      const res = await fetch(SOURCE, { signal: AbortSignal.timeout ? AbortSignal.timeout(60000) : undefined });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const json = await res.json();
      const surahs = json && json.data && json.data.surahs;
      if (!Array.isArray(surahs)) throw new Error('بيانات غير صالحة');
      rows = [];
      for (const s of surahs) {
        for (const a of s.ayahs || []) {
          let text = String(a.text).trim();
          // الـ API يضع البسملة داخل الآية الأولى لكل سورة (عدا الفاتحة)
          if (a.numberInSurah === 1 && s.number !== 1 && typeof QuranData !== 'undefined') text = QuranData.stripBasmala(text);
          rows.push([s.number, a.numberInSurah, text.replace(MARKS, '')]);
        }
      }
      if (rows.length < MIN_AYAHS) throw new Error('فهرس ناقص');
      try { await kv('readwrite', s => s.put({ v: 1, t: Date.now(), a: rows }, KEY)); } catch { /* تجاهل */ }
    }
    index = rows.map(([s, n, text]) => ({ s, n, text, folded: fold(text) }));
    return index;
  }

  const load = () => {
    if (index) return Promise.resolve(index);
    if (!loading) loading = build().catch(err => { loading = null; throw err; });
    return loading;
  };

  /* ---------- البحث ---------- */
  function ranges(folded, words) {
    const out = [];
    for (const w of words) {
      let i = folded.indexOf(w);
      while (i !== -1) { out.push([i, i + w.length]); i = folded.indexOf(w, i + w.length); }
    }
    out.sort((a, b) => a[0] - b[0]);
    const merged = [];
    for (const r of out) {
      const last = merged[merged.length - 1];
      if (last && r[0] <= last[1]) last[1] = Math.max(last[1], r[1]);
      else merged.push([r[0], r[1]]);
    }
    return merged;
  }

  // النتائج: أولاً الآيات التي تحوي العبارة متصلة، ثم التي تحوي كل الكلمات متفرقة؛ كلٌّ بترتيب المصحف
  function search(query, limit = 100) {
    if (!index) throw new Error('الفهرس غير جاهز');
    const words = fold(String(query).replace(MARKS, '')).split(/\s+/).filter(Boolean);
    if (words.join('').length < 2) return { total: 0, items: [], words: [] };
    const phrase = words.join(' ');
    const exact = [], all = [];
    for (const it of index) {
      if (it.folded.includes(phrase)) exact.push(it);
      else if (words.every(w => it.folded.includes(w))) all.push(it);
    }
    const hits = exact.concat(all);
    return {
      total: hits.length,
      items: hits.slice(0, limit).map(it => ({ s: it.s, n: it.n, text: it.text, ranges: ranges(it.folded, words) })),
      words
    };
  }

  return { load, search, isReady: () => !!index };
})();
