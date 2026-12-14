'use strict';
/* طبقة جلب محتوى المنصة (MP3Quran) — بلا أي اعتماد على الصفحة.
   - تجرّب الواجهة v4 أولاً، ثم تعود إلى v3 الموثّقة لنفس المحتوى إن فشلت أو جاءت فارغة.
   - مهلة لكل طلب، وإعادة محاولة واحدة للأعطال المؤقتة (الشبكة/5xx/429)، وإلغاء الطلبات القديمة.
   - تخزين مؤقت (ذاكرة + localStorage) لست ساعات، مع استخدام النسخة القديمة عند تعذّر التحديث.
   - تحليل متسامح لأشكال الاستجابة (مصفوفة، data، كائن مفاتيحه معرّفات...) بدل افتراض شكل واحد. */

const PlatformApi = (() => {
  const V4 = 'https://api.mp3quran.net/v4';
  const V3 = 'https://www.mp3quran.net/api/v3';
  const TTL = 6 * 3600e3;
  const TIMEOUT = 12000;
  const STORE = 'qp:pf:';
  const memory = new Map();

  // v3 تسمّي الإنجليزية eng؛ v4 تقبل رمز اللغة نفسه
  const v3Lang = l => (l === 'en' ? 'eng' : l);
  const enc = encodeURIComponent;
  const encPath = v => String(v).split('/').map(enc).join('/'); // رموز التلاوات قد تحوي «/»: نرمّز كل مقطع على حدة

  /* ---------- أدوات صغيرة ---------- */
  const isHttp = v => typeof v === 'string' && /^https?:\/\//i.test(v.trim());
  const toHttps = v => v.trim().replace(/^http:\/\//i, 'https://'); // الصفحة https: الوسائط http تُحجب
  const text = v => {
    if (typeof v === 'string') return v.trim();
    if (typeof v === 'number') return String(v);
    if (v && typeof v === 'object') return text(v.name || v.title || v.label || v.ar || v.en);
    return '';
  };
  const nameOf = o => text(o.name) || text(o.title) || text(o.label) || text(o.reciter_name) ||
    text(o.sura_name) || text(o.surah_name) || text(o.surah) || '';
  const idOf = o => (o.id !== undefined ? o.id : o.code !== undefined ? o.code : o.slug);
  const pad3 = n => String(n).padStart(3, '0');
  const abortError = () => Object.assign(new Error('aborted'), { name: 'AbortError' });

  // أول رابط صوتي صالح في الكائن (حقول متعددة بحسب الإصدار)
  function pickUrl(o) {
    const c = [o.stream_url, o.url, o.audio_url, o.link, o.file, o.src,
      o.files && o.files.original && o.files.original.url,
      o.files && o.files.mp3 && o.files.mp3.url,
      o.audio && (o.audio.url || o.audio)];
    const hit = c.find(isHttp);
    return hit ? toHttps(hit) : '';
  }

  /* ---------- إيجاد "أفضل مجموعة" داخل أي استجابة ---------- */
  function collections(node, depth = 0, out = []) {
    if (!node || typeof node !== 'object' || depth > 5) return out;
    if (Array.isArray(node)) {
      if (node.length && node.every(x => x && typeof x === 'object')) out.push(node);
      node.slice(0, 3).forEach(x => collections(x, depth + 1, out));
      return out;
    }
    const vals = Object.values(node);
    if (vals.length > 1 && vals.every(x => x && typeof x === 'object' && !Array.isArray(x))) out.push(vals);
    vals.forEach(v => collections(v, depth + 1, out));
    return out;
  }
  function rowsOf(payload, pred) {
    let best = [];
    for (const c of collections(payload)) {
      const hit = c.filter(pred);
      if (hit.length > best.length) best = hit;
    }
    return best;
  }

  /* ---------- المحلِّلات: تحوّل أي شكل إلى صفوف موحّدة ---------- */
  const normStations = p => rowsOf(p, o => pickUrl(o) && nameOf(o)).map(o => ({
    id: idOf(o), name: nameOf(o), url: pickUrl(o), note: text(o.description || o.country)
  }));

  const normSeries = via => p => rowsOf(p, o => idOf(o) !== undefined && nameOf(o) && !pickUrl(o)).map(o => ({
    id: idOf(o), name: nameOf(o), note: text(o.description || o.reciter), via
  }));

  const normItems = p => rowsOf(p, o => pickUrl(o)).map((o, i) => {
    const num = [o.surah, o.number, o.sura_id, o.surah_id].find(v => typeof v === 'number' || (typeof v === 'string' && /^\d+$/.test(v)));
    return {
      id: idOf(o) !== undefined ? idOf(o) : i, num: num !== undefined ? Number(num) : null,
      title: nameOf(o), url: pickUrl(o), sub: text(o.reciter || o.description)
    };
  });

  const recKey = r => `${r.via}:${r.code}`;
  const riwayahs = x => (Array.isArray(x.riwayahs) ? x.riwayahs : []).map(v => text(v)).filter(Boolean).join('، ');
  // اسم يجمع القارئ واسم التلاوة دون تكرار: «القارئ — التلاوة»
  const labelOf = (reciter, x) => {
    const a = text(reciter), b = text(x.name) || text(x.title);
    return a && b && !b.includes(a) ? `${a} — ${b}` : (b || a || text(idOf(x)));
  };

  function normLibraryV4(p) {
    const reciters = rowsOf(p, o => Array.isArray(o.recitations) && o.recitations.length);
    const rows = [];
    for (const r of reciters) {
      for (const x of r.recitations) {
        if (!x || typeof x !== 'object') continue;
        const code = idOf(x);
        if (code === undefined) continue;
        rows.push({ via: 'v4', code, name: labelOf(r.name, x), sub: riwayahs(x) || text(x.riwayah || x.riwaya || x.rewaya || x.moshaf), style: text(x.style) });
      }
    }
    return rows.map(r => ({ ...r, key: recKey(r) }));
  }
  // استجابة مباشرة لقائمة التلاوات (بلا تغليف بالقرّاء)
  function normRecitationsV4(p) {
    return rowsOf(p, o => idOf(o) !== undefined && (nameOf(o) || o.reciter)).map(x => {
      const r = { via: 'v4', code: idOf(x), name: labelOf(x.reciter, x), sub: riwayahs(x) || text(x.riwayah || x.riwaya || x.rewaya || x.moshaf), style: text(x.style) };
      return { ...r, key: recKey(r) };
    });
  }
  function normLibraryV3(p) {
    const reciters = rowsOf(p, o => Array.isArray(o.moshaf) && o.moshaf.length);
    const rows = [];
    for (const r of reciters) {
      for (const m of r.moshaf) {
        if (!m || !isHttp(m.server) || !m.surah_list) continue;
        const code = `${r.id}-${m.id}`;
        const server = toHttps(m.server).replace(/\/*$/, '/');
        rows.push({ via: 'v3', code, key: `v3:${code}`, name: text(r.name), sub: text(m.name), server, list: String(m.surah_list) });
      }
    }
    return rows;
  }
  const normSuwarV3 = p => {
    const map = {};
    rowsOf(p, o => o.id !== undefined && text(o.name)).forEach(o => { map[o.id] = text(o.name); });
    return map;
  };

  /* ---------- الشبكة: مهلة + إعادة محاولة + إلغاء ---------- */
  const sleep = ms => new Promise(r => setTimeout(r, ms));

  async function fetchJSON(url, { signal, timeout = TIMEOUT, retries = 1 } = {}) {
    let lastErr;
    for (let attempt = 0; attempt <= retries; attempt++) {
      if (signal && signal.aborted) throw abortError();
      const ctrl = new AbortController();
      const onAbort = () => ctrl.abort();
      if (signal) signal.addEventListener('abort', onAbort, { once: true });
      const timer = setTimeout(() => ctrl.abort(), timeout);
      try {
        const res = await fetch(url, { signal: ctrl.signal, headers: { Accept: 'application/json' } });
        if (!res.ok) throw Object.assign(new Error('HTTP ' + res.status), { status: res.status });
        return await res.json();
      } catch (err) {
        if (signal && signal.aborted) throw abortError(); // أُلغي عمداً (تبديل قسم)
        lastErr = err;
        const temporary = !err.status || err.status >= 500 || err.status === 429;
        if (!temporary || attempt === retries) throw lastErr;
        await sleep(500 * (attempt + 1));
      } finally {
        clearTimeout(timer);
        if (signal) signal.removeEventListener('abort', onAbort);
      }
    }
    throw lastErr;
  }

  // يجرّب المسارات بالترتيب: أول نتيجة غير فارغة تفوز. إن نجحت كلها فارغة نعيد []، وإن فشلت كلها نرمي الخطأ
  async function firstOk(candidates, signal) {
    let lastErr = null, anyOk = false;
    for (const c of candidates) {
      try {
        const rows = c.parse(await fetchJSON(c.url, { signal }));
        anyOk = true;
        if (rows.length) return rows;
      } catch (err) {
        if (err.name === 'AbortError') throw err;
        lastErr = err;
      }
    }
    if (anyOk) return [];
    throw lastErr || new Error('no data');
  }

  /* ---------- التخزين المؤقت ---------- */
  function readCache(key) {
    const m = memory.get(key);
    if (m) return m;
    try {
      const c = JSON.parse(localStorage.getItem(STORE + key));
      if (c && c.t && c.d !== undefined) { memory.set(key, c); return c; }
    } catch { /* تجاهل */ }
    return null;
  }
  function writeCache(key, d) {
    const c = { t: Date.now(), d };
    memory.set(key, c);
    try { localStorage.setItem(STORE + key, JSON.stringify(c)); } catch { /* ممتلئ: تكفي الذاكرة */ }
  }
  // يعيد { data, stale }: بيانات طازجة، أو نسخة قديمة (stale) إن تعذّر التحديث
  async function cached(key, loader, { signal, force = false } = {}) {
    const c = readCache(key);
    if (c && !force && Date.now() - c.t < TTL) return { data: c.d, stale: false };
    try {
      const d = await loader(signal);
      if (d && (!Array.isArray(d) || d.length)) writeCache(key, d); // لا نخزّن النتيجة الفارغة
      return { data: d, stale: false };
    } catch (err) {
      if (err.name === 'AbortError') throw err;
      if (c) return { data: c.d, stale: true };
      throw err;
    }
  }

  /* ---------- الواجهة العامة ---------- */
  const radios = (lang, o) => cached(`radios:${lang}`, signal => firstOk([
    { url: `${V4}/radios?all=true&locale=${enc(lang)}`, parse: normStations },
    { url: `${V3}/radios?language=${enc(v3Lang(lang))}`, parse: normStations }
  ], signal), o);

  const series = (lang, o) => cached(`series:${lang}`, signal => firstOk([
    { url: `${V4}/tafsirs?all=true&language=${enc(lang)}&kind=quran`, parse: normSeries('v4') },
    { url: `${V3}/tafasir?language=${enc(v3Lang(lang))}`, parse: normSeries('v3') }
  ], signal), o);

  // معرّفات v4 وv3 مختلفة: نستعمل مسار الإصدار الذي جاءت منه السلسلة فقط
  const items = (s, lang, o) => cached(`items:${s.via || 'v4'}:${s.id}:${lang}`, signal => firstOk([
    s.via === 'v3'
      ? { url: `${V3}/tafsir?tafsir=${enc(s.id)}&language=${enc(v3Lang(lang))}`, parse: normItems }
      : { url: `${V4}/tafsirs/${enc(s.id)}/items?all=true&language=${enc(lang)}`, parse: normItems }
  ], signal), o);

  const library = (lang, o) => cached(`library:${lang}`, signal => firstOk([
    { url: `${V4}/reciters?all=true&include=recitations&locale=${enc(lang)}`, parse: normLibraryV4 },
    { url: `${V4}/recitations?all=true&locale=${enc(lang)}`, parse: normRecitationsV4 },
    { url: `${V3}/reciters?language=${enc(v3Lang(lang))}`, parse: normLibraryV3 }
  ], signal), o);

  const suwarNames = (lang, o) => cached(`suwar:${lang}`, async signal =>
    normSuwarV3(await fetchJSON(`${V3}/suwar?language=${enc(v3Lang(lang))}`, { signal })), o);

  // سور تلاوة: v4 من واجهتها، وv3 تُبنى الروابط من خادم المصحف + قائمة السور (أسماء السور اختيارية)
  async function surahs(rec, lang, o = {}) {
    if (rec.via === 'v3') {
      let names = {};
      try { names = (await suwarNames(lang, o)).data || {}; } catch (err) { if (err.name === 'AbortError') throw err; }
      const rows = String(rec.list).split(',').map(Number).filter(n => n > 0 && n <= 114)
        .map(n => ({ id: n, num: n, title: names[n] || '', url: `${rec.server}${pad3(n)}.mp3`, sub: '' }));
      return { data: rows, stale: false };
    }
    return cached(`surahs:${rec.key}:${lang}`, signal => firstOk([
      { url: `${V4}/recitations/${encPath(rec.code)}/surahs?all=true&locale=${enc(lang)}`, parse: normItems }
    ], signal), o);
  }

  return {
    radios, series, items, library, surahs,
    fetchJSON, firstOk, cached, rowsOf, pickUrl, v3Lang,
    parsers: { normStations, normSeries, normItems, normLibraryV4, normRecitationsV4, normLibraryV3, normSuwarV3 },
    _memory: memory, TTL, TIMEOUT
  };
})();
