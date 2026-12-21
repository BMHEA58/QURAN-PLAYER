'use strict';
/* مقسّم من app.js الأصلي (انظر README — بنية الملفات). الترتيب مهم: app-core أولاً، app-boot أخيراً. */

/* ---------- أدوات مساعدة ---------- */

let toastTimer;

function toast(msg) {
  el.toast.textContent = msg;
  el.toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (el.toast.hidden = true), 5000);
}

function fmt(t) {
  if (!isFinite(t)) return '0:00';
  const h = Math.floor(t / 3600), m = Math.floor(t % 3600 / 60), s = Math.floor(t % 60);
  const ss = String(s).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
}

function readCache(key) {
  try {
    const c = JSON.parse(localStorage.getItem('qp:' + key));
    if (c && Date.now() - c.t < CACHE_TTL) return c.d;
  } catch { /* تجاهل */ }
  return null;
}

function writeCache(key, d) {
  try { localStorage.setItem('qp:' + key, JSON.stringify({ t: Date.now(), d })); } catch { /* التخزين ممتلئ */ }
}

async function fetchJSON(path) {
  const res = await fetch(API + path, {
    signal: AbortSignal.timeout ? AbortSignal.timeout(15000) : undefined
  });
  if (!res.ok) throw new Error('HTTP ' + res.status);
  return res.json();
}

/* ---------- جلب البيانات (MP3Quran) ---------- */

// رواية المصحف من اسمه في MP3Quran: ورش أو حفص أو أخرى (قالون، الدوري...). بلا ذكر رواية نعدّه حفصاً

function riwayaOf(name) {
  if (/ورش|warsh/i.test(name)) return 'warsh';
  if (/حفص|hafs/i.test(name)) return 'hafs';
  if (/قالون|البزي|قنبل|الدوري|السوسي|شعبة|خلاد|خلف|ابن ذكوان|هشام|رويس|روح|ابن وردان|ابن جماز|إسحاق|اسحاق|إدريس|الكسائي|أبو عمرو|ابن كثير|حمزة|يعقوب|ابن عامر|أبي جعفر|qalon|qaloon|qalun|bizi|bazzi|qunbol|qunbul|dori|dorai|doori|duri|susi|soosi|shu.?ba|khalaf|khallad|khalad|dhakwan|hisham|ruways|rawh|wardan|jammaz|ishaq|idris|kisa|abu amr|ibn katheer|ibn kathir|hamzah|ya.?qub|ibn amir|ja.?far/i.test(name)) return 'other';
  return 'hafs';
}

// مفتاح التخزين المحلي لقوائم الأسماء: العربية بالمفتاح القديم، وغيرها بلاحقة اللغة

const nameCacheKey = (base, api) => (api === 'ar' ? base : `${base}:${api}`);

async function loadReciters(api = 'ar') {
  const key = nameCacheKey('reciters2', api);
  const cached = readCache(key);
  if (cached) return cached;
  const data = await fetchJSON(`/reciters?language=${api}`);
  const list = [];
  for (const r of data.reciters) {
    for (const m of r.moshaf) {
      if (!m.server || !m.surah_list) continue;
      let server = m.server.replace(/^http:/, 'https:');
      if (!server.endsWith('/')) server += '/';
      list.push({
        name: r.moshaf.length > 1 ? `${r.name} — ${m.name}` : r.name,
        server,
        list: m.surah_list,
        rw: riwayaOf(m.name || '')
      });
    }
  }
  list.sort((a, b) => a.name.localeCompare(b.name, I18n.localeOf(api)));
  writeCache(key, list); // نحفظ النسخة المختصرة فقط
  return list;
}

async function loadSuwar(api = 'ar') {
  const key = nameCacheKey('suwar', api);
  const cached = readCache(key);
  if (cached) return cached;
  const data = await fetchJSON(`/suwar?language=${api}`);
  const list = data.suwar.map(s => ({ id: s.id, name: s.name.trim(), makki: s.makkia === 1 }));
  writeCache(key, list);
  return list;
}

/* ---------- أسماء القرّاء والسور بلغة الواجهة ---------- */

// إن تعذّر جلب الأسماء بلغة الواجهة نعود للعربية (المحفوظة غالباً) بدل أن يتعطل التطبيق

async function loadNames(api) {
  try {
    const [reciters, suwar] = await Promise.all([loadReciters(api), loadSuwar(api)]);
    return { reciters, suwar };
  } catch (err) {
    if (api === 'ar') throw err;
    console.warn('تعذّر جلب الأسماء بلغة الواجهة؛ تُعرض بالعربية', err);
    const [reciters, suwar] = await Promise.all([loadReciters('ar'), loadSuwar('ar')]);
    return { reciters, suwar };
  }
}

// نطبّق القوائم الجديدة مع الإبقاء على القارئ والسورة المختارين (يُعرَّفان بالخادم ورقم السورة لا بالاسم)

function applyNames({ reciters, suwar }) {
  const server = state.reciter && state.reciter.server;
  state.reciters = reciters;
  state.suwar = new Map(suwar.map(s => [s.id, s]));
  fillReciters();
  if (server) {
    const i = reciters.findIndex(r => r.server === server);
    if (i >= 0) { state.reciter = reciters[i]; reciterBox.setValue(i); }
  }
  fillSurahs();
  if (state.surah) el.surah.value = state.surah;
}

/* ---------- القوائم ---------- */

function fillReciters() {
  reciterBox.setItems(state.reciters.map((r, i) => ({ value: i, label: r.name })));
  reciterBox.setPlaceholder(_('ابحث عن قارئ أو اختره من القائمة'));
}

function fillSurahs() {
  el.surah.replaceChildren(new Option(_('اختر السورة'), ''));
  state.avail.forEach(n => {
    const s = state.suwar.get(n);
    if (s) el.surah.append(new Option(`${n}. ${s.name}`, n));
  });
  el.surah.disabled = !state.reciter;
}

const warmed = new Set();

function warmUp(server) { // فتح الاتصال (DNS + TLS) بخادم الصوت قبل الضغط على التشغيل
  try {
    const origin = new URL(server).origin;
    if (warmed.has(origin)) return;
    warmed.add(origin);
    const l = document.createElement('link');
    l.rel = 'preconnect';
    l.href = origin;
    document.head.append(l);
  } catch { /* تجاهل */ }
}

function selectReciter(i) {
  state.reciter = state.reciters[i];
  warmUp(state.reciter.server);
  showAvatar(state.reciter);
  state.avail = new Set(state.reciter.list.split(',').map(Number));
  reciterBox.setValue(i);
  fillSurahs();
  saveSession();
  refreshFavBtn();
}

/* ---------- صورة القارئ (ويكيبيديا العربية) ---------- */

let avatarToken = 0, avatarFor = null;

function setAvatar(name, pic, tok) {
  const letter = document.createElement('span');
  letter.textContent = name ? [...name][0] : _('ق');
  el.avatar.replaceChildren(letter);
  el.credit.hidden = true;
  if (!pic) {
    const fallback = new Image();
    fallback.alt = '';
    fallback.addEventListener('load', () => {
      if (tok === avatarToken && el.avatar.contains(fallback)) el.avatar.replaceChildren(fallback);
    });
    fallback.addEventListener('error', () => {
      if (tok === avatarToken && el.avatar.contains(fallback)) el.avatar.replaceChildren(letter);
    });
    fallback.src = 'icons/icon-96.png';
    el.avatar.replaceChildren(fallback);
    return;
  }
  const img = new Image();
  img.crossOrigin = 'anonymous'; // لتُحفظ الصورة في ذاكرة التطبيق وتظهر دون إنترنت
  img.referrerPolicy = 'no-referrer';
  img.alt = '';
  img.addEventListener('load', () => { // نُبقي الحرف حتى تكتمل الصورة، وإن فشلت يبقى الحرف
    if (tok !== avatarToken) return;
    el.avatar.replaceChildren(img);
    el.creditLink.href = pic.page;
    el.credit.hidden = false;
  });
  img.src = pic.src;
}

async function showAvatar(r) {
  if (avatarFor === r.server) return;
  avatarFor = r.server;
  const tok = ++avatarToken;
  const name = r.name.split(' — ')[0]; // الاسم بلا الرواية
  setAvatar(name, null, tok);
  const pic = await ReciterImage.get(name).catch(() => null);
  if (tok === avatarToken) setAvatar(name, pic, tok);
}
