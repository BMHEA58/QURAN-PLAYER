'use strict';
/* مشغل القرآن الكريم — المرحلة 2: القرّاء والتشغيل */

const API = 'https://www.mp3quran.net/api/v3';
const CACHE_TTL = 7 * 864e5; // أسبوع: قوائم القرّاء والسور تُجلب مرة واحدة فقط لتوفير البيانات
const $ = id => document.getElementById(id);

const el = {
  reciterList: $('reciterList'), reciter: $('reciterInput'), surah: $('surahSelect'), random: $('randomBtn'),
  play: $('playBtn'), seek: $('seekBar'), cur: $('tCur'), dur: $('tDur'),
  nowSurah: $('nowSurah'), nowReciter: $('nowReciter'),
  title: $('surahTitle'), info: $('surahInfo'), ayahs: $('ayahsContainer'), toast: $('toast'),
  prev: $('prevBtn'), next: $('nextBtn'), repeat: $('repeatBtn'),
  trans: $('translationToggle'), reader: $('reader'), install: $('installBtn'),
  riwaya: $('riwayaSelect'), searchBtn: $('searchBtn'), searchDialog: $('searchDialog'),
  download: $('downloadBtn'), offline: $('offlineBtn'), savedBtn: $('savedBtn'), saved: $('savedDialog'),
  avatar: $('avatar'), credit: $('avatarCredit'), creditLink: $('avatarLink'),
  dlDialog: $('dlDialog'), dlBox: $('dlBox'), dlBar: $('dlProgress'), dlText: $('dlText'), dlCancel: $('dlCancel'),
  player: document.querySelector('.player'), basmala: $('basmala')
};
const audio = new Audio();
audio.preload = 'none';
const state = { reciters: [], suwar: new Map(), reciter: null, avail: new Set(), surah: null };
const reciterBox = Combobox(el.reciter, el.reciterList, {
  onSelect: v => changeReciter(+v), emptyText: 'لا يوجد قارئ بهذا الاسم'
});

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
  if (/ورش/.test(name)) return 'warsh';
  if (/حفص/.test(name)) return 'hafs';
  if (/قالون|البزي|قنبل|الدوري|السوسي|شعبة|خلاد|خلف|ابن ذكوان|هشام|رويس|روح|ابن وردان|ابن جماز|إسحاق|اسحاق|إدريس|الكسائي|أبو عمرو|ابن كثير|حمزة|يعقوب|ابن عامر|أبي جعفر/.test(name)) return 'other';
  return 'hafs';
}

async function loadReciters() {
  const cached = readCache('reciters2');
  if (cached) return cached;
  const data = await fetchJSON('/reciters?language=ar');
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
  list.sort((a, b) => a.name.localeCompare(b.name, 'ar'));
  writeCache('reciters2', list); // نحفظ النسخة المختصرة فقط
  return list;
}

async function loadSuwar() {
  const cached = readCache('suwar');
  if (cached) return cached;
  const data = await fetchJSON('/suwar?language=ar');
  const list = data.suwar.map(s => ({ id: s.id, name: s.name.trim(), makki: s.makkia === 1 }));
  writeCache('suwar', list);
  return list;
}

/* ---------- القوائم ---------- */
function fillReciters() {
  reciterBox.setItems(state.reciters.map((r, i) => ({ value: i, label: r.name })));
  reciterBox.setPlaceholder('ابحث عن قارئ أو اخترته من القائمة');
}

function fillSurahs() {
  el.surah.replaceChildren(new Option('اختر السورة', ''));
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
}

/* ---------- التشغيل ---------- */
function setPlaying(p) {
  el.play.querySelector('use').setAttribute('href', p ? '#i-pause' : '#i-play');
  el.play.setAttribute('aria-label', p ? 'إيقاف مؤقت' : 'تشغيل');
}

function showNow(r, s) {
  el.nowReciter.textContent = r ? r.name : 'اختر قارئاً';
  el.nowSurah.textContent = s ? s.name : 'اختر سورة';
  if (!s) return;
  const n = s.id.toLocaleString('ar-EG');
  el.title.textContent = /^سورة/.test(s.name) ? s.name : `سورة ${s.name}`;
  el.info.textContent = `${s.makki ? 'مكية' : 'مدنية'}، ترتيبها ${n}`;
  if (renderedKey !== textKey(s.id)) renderText(s.id);
  prepareTimeline(s.id);
  document.title = `${s.name} — ${r.name}`;
  updateMediaSession(r, s);
}

let slowTimer, loadStart = 0;
function setLoading(on) {
  el.player.classList.toggle('loading', on);
  el.player.setAttribute('aria-busy', on);
  clearTimeout(slowTimer);
  if (on) {
    loadStart = loadStart || performance.now();
    slowTimer = setTimeout(() => toast('التحميل بطيء من خادم هذا القارئ. إن استمر البطء جرّب قارئاً آخر.'), 8000);
  } else if (loadStart) {
    console.info('[qp] زمن بدء الصوت:', Math.round(performance.now() - loadStart), 'ms');
    loadStart = 0;
  }
}

function startPlayback() {
  audio.preload = 'auto'; // بعد طلب المستخدم للتشغيل: نسمح بالتخزين المسبق الكامل
  audio.play().catch(onPlayError);
}

function onPlayError(err) {
  setLoading(false);
  if (err.name === 'AbortError') return; // تغيّر المصدر أثناء التحميل
  toast(err.name === 'NotAllowedError'
    ? 'اضغط زر التشغيل للبدء.'
    : 'تعذّر تشغيل الصوت. جرّب سورة أو قارئاً آخر.');
}

function load(id, autoplay, resume) {
  const s = state.suwar.get(id);
  if (!state.reciter || !s) return;
  state.surah = id;
  pendingAyah = null;
  el.surah.value = id;
  const url = audioUrl();
  audio.preload = 'none'; // لا تحميل قبل طلب التشغيل (ولا قبل قراءة النسخة المحفوظة إن وُجدت)
  audio.src = url;
  pendingSeek = resume ? resume.t : 0; // موضع الاستئناف بعد تحديث الصفحة
  resumeDur = resume ? resume.d : 0;
  el.cur.textContent = fmt(pendingSeek);
  el.dur.textContent = fmt(resumeDur);
  el.seek.value = resumeDur ? pendingSeek / resumeDur * 1000 : 0;
  showNow(state.reciter, s);
  refreshOfflineUi();
  saveSession();
  const tok = ++srcToken;
  if (Offline.has(url)) playSaved(url, autoplay, tok);
  else if (autoplay) startPlayback();
}

function stop() {
  audio.pause();
  audio.removeAttribute('src');
  audio.load();
  state.surah = null;
  srcToken++;
  timeline = null;
  tlToken++;
  setActive(-1);
  pendingSeek = resumeDur = 0;
  el.seek.value = 0;
  el.cur.textContent = el.dur.textContent = '0:00';
  showNow(state.reciter, null);
  refreshOfflineUi();
  saveSession();
}

function playRandom() {
  if (!state.reciters.length) return;
  selectReciter(Math.floor(Math.random() * state.reciters.length));
  const ids = [...state.avail];
  load(ids[Math.floor(Math.random() * ids.length)], true);
}

/* ---------- عرض النص القرآني والترجمة ---------- */
let textToken = 0, renderedKey = null;

/* ---------- رواية النص (حفص عن عاصم / ورش عن نافع) ---------- */
const RIWAYA_LABEL = { hafs: 'حفص عن عاصم', warsh: 'ورش عن نافع' };

// "تلقائي": رواية القارئ إن كانت ورش، وإلا حفص (نص الروايات الأخرى غير متوفر)
function effectiveRiwaya() {
  const pref = el.riwaya.value;
  if (pref === 'hafs' || pref === 'warsh') return pref;
  return state.reciter && state.reciter.rw === 'warsh' ? 'warsh' : 'hafs';
}
const textKey = id => `${id}:${effectiveRiwaya()}`;

function riwayaNote(rw) {
  const fallback = el.riwaya.value === 'auto' && state.reciter && state.reciter.rw === 'other';
  return `نص ${RIWAYA_LABEL[rw]}` + (fallback ? ' (رواية القارئ غير متوفرة نصاً)' : '');
}

// نص السورة بالرواية المطلوبة، وإن تعذّر نص ورش نعود إلى حفص
async function surahText(id) {
  const rw = effectiveRiwaya();
  try {
    return { rw, data: await QuranData.getSurah(id, rw) };
  } catch (err) {
    if (rw !== 'warsh') throw err;
    console.warn('تعذّر نص ورش', err);
    return { rw: 'hafs', data: await QuranData.getSurah(id, 'hafs'), fellBack: true };
  }
}

function note(msg, retry) {
  const p = document.createElement('p');
  p.className = 'note';
  p.textContent = msg;
  if (retry) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'btn';
    b.textContent = 'إعادة المحاولة';
    b.addEventListener('click', retry);
    p.append(document.createElement('br'), b);
  }
  return p;
}

function ayahCount(n) {
  const num = n.toLocaleString('ar-EG');
  return n === 1 ? 'آية واحدة' : n === 2 ? 'آيتان' : n <= 10 ? `${num} آيات` : `${num} آية`;
}

async function renderText(id) {
  const token = ++textToken;
  renderedKey = textKey(id);
  el.basmala.hidden = true;
  activeAyah = -2;
  el.ayahs.replaceChildren(note('جارٍ تحميل النص…'));
  $('reader').scrollTop = 0;
  try {
    const { rw, data: surah, fellBack } = await surahText(id);
    if (token !== textToken) return; // تغيّرت السورة أثناء التحميل
    if (document.body) document.body.dataset.riwaya = rw;
    if (fellBack) toast('تعذّر تحميل نص ورش، عُرض نص حفص.');
    const frag = document.createDocumentFragment();
    surah.ayahs.forEach((text, i) => {
      const p = document.createElement('p');
      p.className = 'ayah';
      const t = document.createElement('span');
      t.className = 'ayah-text';
      t.textContent = text;
      const no = document.createElement('span');
      no.className = 'ayah-no';
      no.textContent = (i + 1).toLocaleString('ar-EG');
      const tr = document.createElement('span');
      tr.className = 'trans';
      tr.lang = 'en';
      p.append(t, no, tr);
      frag.append(p);
    });
    el.ayahs.replaceChildren(frag);
    activeAyah = -2;
    syncHighlight();
    el.basmala.hidden = !surah.basmala;
    const s = state.suwar.get(id);
    el.info.textContent = `${s.makki ? 'مكية' : 'مدنية'}، ${ayahCount(surah.count || surah.ayahs.length)}، ${riwayaNote(rw)}`;
    if (el.trans.checked) showTranslation(id, token);
  } catch (err) {
    console.error(err);
    if (token !== textToken) return;
    renderedKey = null;
    el.ayahs.replaceChildren(note(
      navigator.onLine ? 'تعذّر تحميل نص السورة.' : 'لا يوجد اتصال بالإنترنت.',
      () => renderText(id)));
  }
}

async function showTranslation(id, token) {
  try {
    const tr = await QuranData.getTranslation(id);
    if (token !== textToken) return;
    const spans = el.ayahs.querySelectorAll('.trans');
    if (spans.length !== tr.length) { // الترجمة بترقيم حفص
      return toast('الترجمة الإنجليزية بترقيم حفص ولا تطابق عدد آيات هذه السورة في الرواية المعروضة.');
    }
    spans.forEach((span, i) => { span.textContent = tr[i]; });
  } catch (err) {
    console.error(err);
    toast('تعذّر تحميل الترجمة الإنجليزية.');
  }
}

/* ---------- تظليل الآية الجارية ---------- */
let timeline = null, tlToken = 0, activeAyah = -2, lastUserScroll = 0;
const reduceMotion = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

// تقدير تقريبي (للقرّاء الذين لا يتوفر لهم توقيت دقيق): توزيع مدة التلاوة على الآيات بحسب عدد حروفها
function estimateRows(surah, durMs) {
  const w = surah.weights.map(x => x + 6); // 6 = وقفة تقريبية بين الآيات
  const lead = surah.basmala ? 25 : 0;     // البسملة في بداية الملف
  const total = lead + w.reduce((a, b) => a + b, 0);
  const rows = [];
  let acc = 0;
  if (lead) { rows.push({ a: 0, s: 0, e: lead / total * durMs }); acc = lead; }
  w.forEach((x, i) => {
    rows.push({ a: i + 1, s: acc / total * durMs, e: (acc + x) / total * durMs });
    acc += x;
  });
  return rows;
}

function currentDuration() {
  return isFinite(audio.duration) && audio.duration ? audio.duration : resumeDur;
}

function currentAyah() {
  if (!timeline) return -1;
  const dur = currentDuration();
  if (timeline.kind === 'exact' && !timeline.countChecked) {
    timeline.countChecked = true; // عدد آيات التوقيت يخالف النص المعروض (اختلاف ترقيم الروايات): نعود للتقدير
    const shown = timeline.surah.ayahs ? timeline.surah.ayahs.length : null;
    if (shown !== null && Math.max(...timeline.rows.map(r => r.a)) !== shown) timeline.kind = 'est';
  }
  if (timeline.kind === 'exact' && dur && !timeline.checked) {
    timeline.checked = true; // توقيت لا يتناسب مع طول الملف الصوتي: نعود للتقدير
    const last = timeline.rows[timeline.rows.length - 1].e;
    if (last > dur * 1500 || last < dur * 500) timeline.kind = 'est';
  }
  let rows = timeline.rows;
  if (timeline.kind === 'est') {
    if (!dur) return -1;
    if (timeline.forDur !== dur) { timeline.est = estimateRows(timeline.surah, dur * 1000); timeline.forDur = dur; }
    rows = timeline.est;
  }
  const ms = (pendingSeek || audio.currentTime) * 1000;
  let found = -1;
  for (const r of rows) { if (r.s <= ms) found = r.a; else break; }
  return found;
}

function setActive(a) {
  if (a === activeAyah) return;
  activeAyah = a;
  const old = el.ayahs.querySelector('.ayah.active');
  if (old) old.classList.remove('active');
  el.basmala.classList.toggle('active', a === 0);
  let node = null;
  if (a === 0) node = el.basmala;
  else if (a > 0) {
    node = el.ayahs.children[a - 1];
    if (node && node.classList.contains('ayah')) node.classList.add('active');
    else node = null;
  }
  // لا نسحب الشاشة إذا كان المستخدم يتصفح النص بنفسه
  if (node && Date.now() - lastUserScroll > 4000) {
    node.scrollIntoView({ block: 'center', behavior: reduceMotion ? 'auto' : 'smooth' });
  }
}

function syncHighlight() { setActive(currentAyah()); }

async function prepareTimeline(id) {
  const token = ++tlToken;
  timeline = null;
  setActive(-1);
  const [surah, exact] = await Promise.all([
    surahText(id).then(r => r.data).catch(() => null),
    QuranData.getTiming(state.reciter.server, id)
  ]);
  if (token !== tlToken || !surah) return;
  timeline = { kind: exact ? 'exact' : 'est', rows: exact && exact.map(([a, s, e]) => ({ a, s, e })), surah };
  syncHighlight();
  applyPendingAyah();
}

/* ---------- التنقل والتحكم ---------- */
function step(dir, wrap) {
  if (!state.surah) return false;
  const ids = [...state.avail].sort((a, b) => a - b);
  let i = ids.indexOf(state.surah) + dir;
  if (i < 0 || i >= ids.length) {
    if (!wrap) return false;
    i = (i + ids.length) % ids.length;
  }
  load(ids[i], true);
  return true;
}
function prevAction() {
  if (!state.surah) return toast('اختر سورة أولاً.');
  if (audio.currentTime > 3) audio.currentTime = 0;
  else step(-1, true);
}
function nextAction() {
  if (!state.surah) return toast('اختر سورة أولاً.');
  step(1, true);
}
function setRepeat(on) { audio.loop = on; el.repeat.setAttribute('aria-pressed', on); }

/* ---------- حفظ الجلسة واستئنافها ---------- */
const SESSION_KEY = 'qp:session';
let pendingSeek = 0, resumeDur = 0, lastSave = 0, ready = false;

function saveSession() {
  if (!ready) return; // لا نكتب فوق الجلسة المحفوظة قبل اكتمال الاستعادة
  const d = isFinite(audio.duration) && audio.duration ? audio.duration : resumeDur;
  try {
    localStorage.setItem(SESSION_KEY, JSON.stringify({
      server: state.reciter ? state.reciter.server : null,
      surah: state.surah,
      t: state.surah ? (pendingSeek || audio.currentTime) : 0,
      d, repeat: audio.loop, trans: el.trans.checked, riwaya: el.riwaya.value
    }));
  } catch { /* تجاهل */ }
}
function readSession() {
  try { return JSON.parse(localStorage.getItem(SESSION_KEY)) || {}; } catch { return {}; }
}
function applyPrefs() {
  const s = readSession();
  setRepeat(!!s.repeat);
  el.trans.checked = !!s.trans;
  el.riwaya.value = ['auto', 'hafs', 'warsh'].includes(s.riwaya) ? s.riwaya : 'auto';
}
function restorePlayback() {
  const s = readSession();
  const i = state.reciters.findIndex(r => r.server === s.server);
  if (i < 0) return;
  selectReciter(i);
  if (s.surah && state.avail.has(s.surah)) {
    load(s.surah, false, { t: Number(s.t) || 0, d: Number(s.d) || 0 });
  }
}

/* ---------- أزرار الوسائط في نظام التشغيل ---------- */
function updateMediaSession(r, s) {
  if (!('mediaSession' in navigator)) return;
  navigator.mediaSession.metadata = new MediaMetadata({ title: s.name, artist: r.name, album: 'القرآن الكريم' });
}
function updatePosition() {
  if (!('mediaSession' in navigator) || !isFinite(audio.duration) || !audio.duration) return;
  try {
    navigator.mediaSession.setPositionState({
      duration: audio.duration, playbackRate: audio.playbackRate,
      position: Math.min(audio.currentTime, audio.duration)
    });
  } catch { /* تجاهل */ }
}
function initMediaSession() {
  if (!('mediaSession' in navigator)) return;
  const set = (a, f) => { try { navigator.mediaSession.setActionHandler(a, f); } catch { /* غير مدعوم */ } };
  set('play', startPlayback);
  set('pause', () => audio.pause());
  set('previoustrack', prevAction);
  set('nexttrack', nextAction);
  set('seekbackward', () => { audio.currentTime = Math.max(0, audio.currentTime - 10); });
  set('seekforward', () => { audio.currentTime = Math.min(audio.duration || 0, audio.currentTime + 10); });
  set('seekto', d => { audio.currentTime = d.seekTime; });
}

/* ---------- التنزيل والحفظ للاستماع دون إنترنت ---------- */
let dl = null, srcToken = 0; // dl = AbortController للتنزيل الجاري (تنزيل واحد في كل مرة)
const fmtMB = b => (b / 1048576).toLocaleString('ar-EG', { maximumFractionDigits: 1 }) + ' م.ب';
const audioUrl = () => `${state.reciter.server}${String(state.surah).padStart(3, '0')}.mp3`;

function currentInfo() {
  if (!state.surah) return null;
  return { url: audioUrl(), surah: state.suwar.get(state.surah).name, reciter: state.reciter.name };
}

function refreshOfflineUi() {
  const saved = !!state.surah && Offline.has(audioUrl());
  el.offline.setAttribute('aria-pressed', saved);
  el.offline.setAttribute('aria-label', saved ? 'حذف السورة من المحفوظات' : 'حفظ السورة للاستماع دون إنترنت');
  el.offline.title = saved ? 'محفوظة للاستماع دون إنترنت: اضغط للحذف' : 'حفظ للاستماع دون إنترنت';
}

// تشغيل النسخة المحفوظة بدل الشبكة
async function playSaved(url, autoplay, tok) {
  try {
    const local = await Offline.objectUrl(url);
    if (tok !== srcToken) return; // تغيّرت السورة أثناء القراءة
    audio.src = local;
  } catch (err) {
    console.warn(err); // تعذّرت قراءة النسخة المحفوظة: نكمل من الشبكة
    if (tok === srcToken) refreshOfflineUi();
  }
  if (tok === srcToken && autoplay) startPlayback();
}

function dlProgress(got, total, label) {
  const head = label ? `${label} — ` : '';
  if (total) {
    el.dlBar.max = total;
    el.dlBar.value = got;
    el.dlText.textContent = `${head}${Math.round(got / total * 100).toLocaleString('ar-EG')}٪ — ${fmtMB(got)}`;
  } else {
    el.dlBar.removeAttribute('value'); // الحجم غير معروف
    el.dlText.textContent = head + fmtMB(got);
  }
}

async function transfer(task) {
  if (dl) return toast('هناك تنزيل جارٍ. انتظر انتهاءه أو ألغِه.');
  dl = new AbortController();
  el.dlBox.hidden = false;
  dlProgress(0, 0);
  try {
    await task(dl.signal, dlProgress);
  } catch (err) {
    console.error(err);
    const why = err.name === 'AbortError' ? 'أُلغي التنزيل.'
      : err.name === 'QuotaExceededError' ? 'مساحة التخزين ممتلئة. احذف بعض المحفوظات ثم أعد المحاولة.'
      : !navigator.onLine ? 'لا يوجد اتصال بالإنترنت.'
      : err.name === 'TypeError' ? 'تعذّر التنزيل: لم يسمح الخادم بالتنزيل من هذا الموقع.'
      : 'تعذّر إكمال التنزيل. أعد المحاولة.';
    toast(why + (err.done ? ` اكتمل تنزيل ${err.done.toLocaleString('ar-EG')} سورة قبل التوقف.` : ''));
  } finally {
    dl = null;
    el.dlBox.hidden = true;
  }
}

function saveBlob(blob, name) {
  const a = document.createElement('a');
  const u = URL.createObjectURL(blob);
  a.href = u;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(u), 60000);
}

async function toggleOffline() {
  const info = currentInfo();
  if (!info) return toast('اختر سورة أولاً.');
  if (!Offline.supported) return toast('الحفظ دون إنترنت يتطلب فتح الموقع عبر HTTPS.');
  if (Offline.has(info.url)) {
    await Offline.remove(info.url);
    refreshOfflineUi();
    return toast('حُذفت السورة من المحفوظات.');
  }
  await transfer(async (signal, onProgress) => {
    await Offline.save(info.url, { surah: info.surah, reciter: info.reciter }, onProgress, signal);
    toast('حُفظت السورة. ستعمل دون إنترنت.');
  });
  refreshOfflineUi();
}

async function openSaved() {
  const items = Offline.list();
  const est = await Offline.estimate();
  $('savedInfo').textContent = `${items.length.toLocaleString('ar-EG')} سورة محفوظة، ${fmtMB(Offline.totalSize())}` +
    (est ? `. المتاح في المتصفح: ${fmtMB(Math.max(0, est.quota - est.used))}` : '');
  $('savedClear').hidden = !items.length;
  const rows = items.map(it => {
    const row = document.createElement('div');
    row.className = 'saved-row';
    const t = document.createElement('div');
    t.className = 't';
    t.textContent = it.surah;
    const sub = document.createElement('small');
    sub.textContent = `${it.reciter} — ${fmtMB(it.size)}`;
    t.append(sub);
    const play = document.createElement('button');
    play.type = 'button';
    play.className = 'btn small';
    play.textContent = 'تشغيل';
    play.addEventListener('click', () => {
      const server = it.url.slice(0, it.url.lastIndexOf('/') + 1);
      const i = state.reciters.findIndex(r => r.server === server);
      if (i < 0) return toast('تعذّر العثور على القارئ في القائمة.');
      el.saved.close();
      selectReciter(i);
      load(parseInt(it.url.slice(it.url.lastIndexOf('/') + 1), 10), true);
    });
    const del = document.createElement('button');
    del.type = 'button';
    del.className = 'btn small';
    del.textContent = 'حذف';
    del.addEventListener('click', async () => { await Offline.remove(it.url); refreshOfflineUi(); openSaved(); });
    row.append(t, play, del);
    return row;
  });
  $('savedBody').replaceChildren(...rows);
  await renderFolder();
  if (!el.saved.open) el.saved.showModal();
}

async function renderFolder(box = $('savedFolder')) {
  box.replaceChildren();
  if (!Offline.folderSupported) {
    box.textContent = 'تُحفظ ملفات MP3 في مجلد التنزيلات الافتراضي لجهازك.';
    return;
  }
  const name = await Offline.folderName();
  box.append(name ? `مجلد تنزيل ملفات MP3: ${name}` : 'ملفات MP3 تُحفظ في مجلد التنزيلات. يمكنك اختيار مجلد خاص:');
  const pick = document.createElement('button');
  pick.type = 'button';
  pick.className = 'btn small';
  pick.textContent = name ? 'تغيير المجلد' : 'اختيار مجلد';
  pick.addEventListener('click', async () => {
    try { await Offline.pickFolder(); } catch { /* ألغى المستخدم الاختيار */ }
    renderFolder(box);
  });
  box.append(document.createElement('br'), pick);
  if (name) {
    const off = document.createElement('button');
    off.type = 'button';
    off.className = 'btn small';
    off.textContent = 'إلغاء المجلد';
    off.addEventListener('click', async () => { await Offline.forgetFolder(); renderFolder(box); });
    box.append(off);
  }
}

/* ---------- التشغيل من آية محددة ---------- */
let pendingAyah = null;

// بداية الآية بالمللي ثانية: من التوقيت الدقيق أو التقدير. null = لم يجهز بعد، -1 = الآية غير موجودة
function ayahStartMs(a) {
  if (!timeline) return null;
  currentAyah(); // يتحقق من التوقيت الدقيق ويحسب التقدير إن عُرفت مدة الملف
  if (timeline.kind === 'est' && (!currentDuration() || !timeline.est)) return null;
  const rows = timeline.kind === 'est' ? timeline.est : timeline.rows;
  const r = rows.find(x => x.a === a);
  return r ? r.s : -1;
}

function applyPendingAyah() {
  if (pendingAyah === null) return;
  const ms = ayahStartMs(pendingAyah);
  if (ms === null) return; // ننتظر التوقيت أو مدة الملف الصوتي
  pendingAyah = null;
  if (ms < 0) return;
  lastUserScroll = 0; // نسمح للنص بالتمرير إلى الآية
  activeAyah = -2;
  if (isFinite(audio.duration) && audio.duration) { pendingSeek = 0; audio.currentTime = ms / 1000; }
  else pendingSeek = ms / 1000; // يُطبَّق عند تحميل بيانات الملف
  syncHighlight();
}

function playFromAyah(sid, ayah) {
  if (!state.reciter) { toast('اختر القارئ أولاً، ثم اختر الآية.'); el.reciter.focus(); return; }
  if (!state.avail.has(sid)) return toast('هذه السورة غير متاحة لدى القارئ الحالي. اختر قارئاً آخر.');
  if (state.surah === sid) { // السورة محمّلة: ننتقل داخلها
    pendingAyah = ayah;
    applyPendingAyah();
    if (audio.paused) startPlayback();
    return;
  }
  load(sid, true); // load() يصفّر pendingAyah، فنضبطه بعده
  pendingAyah = ayah;
  applyPendingAyah();
}

/* ---------- البحث في الآيات ---------- */
let searchTimer;
const surahName = id => (state.suwar.get(id) || {}).name || `سورة ${id}`;

function renderResults() {
  if (!AyahSearch.isReady()) return;
  const q = $('searchInput').value;
  const status = $('searchStatus');
  const res = AyahSearch.search(q, 100);
  if (!res.words.length) {
    $('searchResults').replaceChildren();
    status.textContent = q.trim() ? 'اكتب حرفين على الأقل.' : 'اكتب جزءاً من الآية. لا يلزم التشكيل ولا دقة الهمزات.';
    return;
  }
  status.textContent = !res.total ? 'لا نتائج. جرّب كلمة أقصر.'
    : `${res.total.toLocaleString('ar-EG')} نتيجة` + (res.total > res.items.length ? ` (تُعرض أول ${res.items.length.toLocaleString('ar-EG')})` : '');
  $('searchResults').replaceChildren(...res.items.map(it => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'sr-item';
    const head = document.createElement('b');
    head.textContent = `${surahName(it.s)} — الآية ${it.n.toLocaleString('ar-EG')}`;
    const q2 = document.createElement('div');
    q2.className = 'q';
    let pos = 0;
    for (const [a, b] of it.ranges) { // تظليل كلمات البحث
      q2.append(it.text.slice(pos, a));
      const m = document.createElement('mark');
      m.textContent = it.text.slice(a, b);
      q2.append(m);
      pos = b;
    }
    q2.append(it.text.slice(pos));
    btn.append(head, q2);
    btn.addEventListener('click', () => { el.searchDialog.close(); playFromAyah(it.s, it.n); });
    return btn;
  }));
}

async function openSearch() {
  if (!el.searchDialog.open) el.searchDialog.showModal();
  $('searchInput').focus();
  if (AyahSearch.isReady()) return renderResults();
  $('searchStatus').textContent = 'جارٍ تجهيز فهرس البحث (يُحمَّل مرة واحدة ثم يُحفظ على جهازك)…';
  try {
    await AyahSearch.load();
    renderResults();
  } catch (err) {
    console.error(err);
    $('searchStatus').textContent = navigator.onLine
      ? 'تعذّر تحميل فهرس البحث. أعد المحاولة بعد قليل.'
      : 'يحتاج البحث إلى اتصال بالإنترنت في أول استخدام فقط.';
  }
}

/* ---------- نافذة تنزيل السور (الكل أو اختيار يدوي) ---------- */
const DL_WARN = 10; // نسأل المستخدم قبل تنزيل أكثر من هذا العدد
const urlFor = id => `${state.reciter.server}${String(id).padStart(3, '0')}.mp3`;
const dlChecks = () => [...$('dlList').querySelectorAll('input[type="checkbox"]')];

function updateDlCount() {
  const n = dlChecks().filter(c => c.checked).length;
  $('dlCount').textContent = n ? `${n.toLocaleString('ar-EG')} سورة محددة من ${dlChecks().length.toLocaleString('ar-EG')}` : 'لم تُحدَّد أي سورة.';
  $('dlStart').disabled = !n;
}

function openDownload() {
  if (!state.reciter) return toast('اختر قارئاً أولاً.');
  $('dlSub').textContent = `القارئ: ${state.reciter.name}`;
  $('dlFilter').value = '';
  const rows = [...state.avail].sort((a, b) => a - b).map(n => {
    const s = state.suwar.get(n);
    if (!s) return null;
    const label = document.createElement('label');
    label.className = 'dl-row';
    label.dataset.key = Combobox.normalize(`${n} ${s.name}`);
    const cb = document.createElement('input');
    cb.type = 'checkbox';
    cb.value = n;
    cb.checked = n === state.surah; // السورة الحالية محددة افتراضياً
    const t = document.createElement('span');
    t.textContent = `${n.toLocaleString('ar-EG')}. ${s.name}`;
    label.append(cb, t);
    if (Offline.has(urlFor(n))) {
      const b = document.createElement('small');
      b.textContent = 'محفوظة';
      label.append(b);
    }
    return label;
  }).filter(Boolean);
  $('dlList').replaceChildren(...rows);
  updateDlCount();
  renderFolder($('dlFolder'));
  if (!el.dlDialog.open) el.dlDialog.showModal();
}

async function runBatch(ids, target) {
  const reciter = state.reciter; // نثبّت القارئ حتى لو غيّره المستخدم أثناء التنزيل
  const person = reciter.name.split(' — ')[0];
  const folder = target === 'file' ? await Offline.folder(true).catch(() => null) : null;
  await transfer(async (signal) => {
    let ok = 0, fatal = null;
    const failed = [];
    for (let k = 0; k < ids.length && !fatal; k++) {
      const id = ids[k];
      const name = state.suwar.get(id).name;
      const num = String(id).padStart(3, '0');
      const url = `${reciter.server}${num}.mp3`;
      const label = ids.length > 1 ? `(${(k + 1).toLocaleString('ar-EG')}/${ids.length.toLocaleString('ar-EG')}) ${name}` : name;
      const prog = (got, total) => dlProgress(got, total, label);
      prog(0, 0);
      try {
        if (target === 'app') {
          if (!Offline.has(url)) await Offline.save(url, { surah: name, reciter: reciter.name }, prog, signal);
        } else {
          const blob = Offline.has(url) ? await Offline.blob(url) : await Offline.fetchBlob(url, prog, signal);
          const file = `${num} - ${name} - ${person}.mp3`.replace(/[\\/:*?"<>|]+/g, ' ');
          if (folder) await Offline.writeFile(folder, file, blob);
          else saveBlob(blob, file);
        }
        ok++;
      } catch (err) {
        if (err.name === 'TypeError' && navigator.onLine && ids.length === 1 && target === 'file') {
          window.open(url, '_blank', 'noopener'); // الخادم لا يسمح بالجلب المباشر
          return toast('لم يسمح الخادم بالتنزيل المباشر. فُتح الملف في تبويب جديد لتحفظه منه.');
        }
        if (['AbortError', 'QuotaExceededError', 'TypeError'].includes(err.name)) fatal = err;
        else { console.warn(name, err); failed.push(name); }
      }
    }
    if (fatal) { fatal.done = ok; throw fatal; }
    const shown = failed.slice(0, 5).join('، ') + (failed.length > 5 ? '…' : '');
    toast(`اكتمل تنزيل ${ok.toLocaleString('ar-EG')} من ${ids.length.toLocaleString('ar-EG')}` +
      (failed.length ? `. تعذّر: ${shown}.` : target === 'file' && folder ? `. المجلد: ${folder.name}` : '.'));
  });
  refreshOfflineUi();
}

$('dlFilter').addEventListener('input', () => {
  const words = Combobox.normalize($('dlFilter').value).split(' ').filter(Boolean);
  $('dlList').querySelectorAll('.dl-row').forEach(r => { r.hidden = !words.every(w => r.dataset.key.includes(w)); });
});
$('dlAll').addEventListener('click', () => {
  $('dlList').querySelectorAll('.dl-row:not([hidden]) input').forEach(c => { c.checked = true; });
  updateDlCount();
});
$('dlNone').addEventListener('click', () => { dlChecks().forEach(c => { c.checked = false; }); updateDlCount(); });
$('dlList').addEventListener('change', updateDlCount);
$('dlClose').addEventListener('click', () => el.dlDialog.close());
$('dlStart').addEventListener('click', async () => {
  const ids = dlChecks().filter(c => c.checked).map(c => +c.value);
  if (!ids.length) return;
  const target = document.querySelector('input[name="dlTarget"]:checked').value;
  if (target === 'app' && !Offline.supported) return toast('الحفظ داخل التطبيق يتطلب فتح الموقع عبر HTTPS.');
  if (ids.length > DL_WARN &&
      !confirm(`ستُنزَّل ${ids.length.toLocaleString('ar-EG')} سورة، وقد يتجاوز حجمها عدة غيغابايتات. المتابعة؟`)) return;
  el.dlDialog.close();
  await runBatch(ids, target);
});

/* ---------- صورة القارئ (ويكيبيديا العربية) ---------- */
let avatarToken = 0, avatarFor = null;

function setAvatar(name, pic, tok) {
  const letter = document.createElement('span');
  letter.textContent = name ? [...name][0] : 'ق';
  el.avatar.replaceChildren(letter);
  el.credit.hidden = true;
  if (!pic) return;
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

/* ---------- الأحداث ---------- */
function changeReciter(i) {
  const wasPlaying = !audio.paused;
  selectReciter(i);
  if (state.surah === null && !audio.getAttribute('src')) return;
  const keep = state.surah;
  if (keep && state.avail.has(keep)) load(keep, wasPlaying);
  else { stop(); toast('هذه السورة غير متاحة لهذا القارئ. اختر سورة أخرى.'); }
}

el.surah.addEventListener('change', () => {
  if (el.surah.value) load(+el.surah.value, true);
});

el.random.addEventListener('click', playRandom);

el.play.addEventListener('click', () => {
  if (!audio.getAttribute('src')) return toast('اختر قارئاً وسورة، أو اضغط «قارئ وسورة عشوائيان».');
  if (audio.paused) startPlayback();
  else audio.pause();
});

audio.addEventListener('play', () => { setPlaying(true); setLoading(audio.readyState < 3); });
audio.addEventListener('waiting', () => setLoading(true));
audio.addEventListener('playing', () => setLoading(false));
audio.addEventListener('pause', () => { setPlaying(false); setLoading(false); saveSession(); });
audio.addEventListener('ended', () => {
  setPlaying(false);
  setLoading(false);
  step(1, false); // الانتقال التلقائي للسورة التالية (يتوقف عند آخر سورة)
});
audio.addEventListener('error', () => {
  setLoading(false);
  if (!audio.getAttribute('src')) return;
  toast(navigator.onLine
    ? 'تعذّر تحميل الملف الصوتي. جرّب سورة أو قارئاً آخر.'
    : 'لا يوجد اتصال بالإنترنت.');
});

audio.addEventListener('loadedmetadata', () => {
  el.dur.textContent = fmt(audio.duration);
  if (pendingSeek) { audio.currentTime = pendingSeek; pendingSeek = 0; }
  applyPendingAyah();
  updatePosition();
  syncHighlight();
});
audio.addEventListener('seeked', () => { updatePosition(); syncHighlight(); });
audio.addEventListener('ratechange', updatePosition);
audio.addEventListener('timeupdate', () => {
  el.cur.textContent = fmt(audio.currentTime);
  if (!dragging) el.seek.value = audio.duration ? audio.currentTime / audio.duration * 1000 : 0;
  syncHighlight();
  if (Date.now() - lastSave > 2000) { lastSave = Date.now(); saveSession(); }
});

let dragging = false;
el.seek.max = 1000;
el.seek.addEventListener('input', () => {
  if (!isFinite(audio.duration)) return;
  dragging = true;
  audio.currentTime = el.seek.value / 1000 * audio.duration;
});
el.seek.addEventListener('change', () => (dragging = false));

el.prev.addEventListener('click', prevAction);
el.next.addEventListener('click', nextAction);
el.repeat.addEventListener('click', () => { setRepeat(!audio.loop); saveSession(); });
['wheel', 'touchmove'].forEach(ev => el.reader.addEventListener(ev, () => { lastUserScroll = Date.now(); }, { passive: true }));
el.trans.addEventListener('change', () => {
  saveSession();
  if (el.trans.checked && state.surah) showTranslation(state.surah, textToken);
});
el.riwaya.addEventListener('change', () => {
  saveSession();
  if (state.surah) { renderedKey = null; renderText(state.surah); prepareTimeline(state.surah); }
});
el.searchBtn.addEventListener('click', openSearch);
$('searchClose').addEventListener('click', () => el.searchDialog.close());
$('searchInput').addEventListener('input', () => { clearTimeout(searchTimer); searchTimer = setTimeout(renderResults, 150); });
addEventListener('pagehide', saveSession);
document.addEventListener('visibilitychange', () => { if (document.hidden) saveSession(); });
el.download.addEventListener('click', openDownload);
el.offline.addEventListener('click', toggleOffline);
el.savedBtn.addEventListener('click', openSaved);
el.dlCancel.addEventListener('click', () => { if (dl) dl.abort(); });
$('savedClose').addEventListener('click', () => el.saved.close());
$('savedClear').addEventListener('click', async () => {
  if (!confirm('حذف كل السور المحفوظة للاستماع دون إنترنت؟')) return;
  await Offline.clear();
  refreshOfflineUi();
  openSaved();
});
initMediaSession();

/* ---------- PWA: التسجيل والتثبيت وحالة الاتصال ---------- */
if ('serviceWorker' in navigator) {
  addEventListener('load', () => {
    navigator.serviceWorker.register('sw.js').catch(err => console.warn('تعذّر تسجيل Service Worker', err));
  });
}
addEventListener('offline', () => toast('انقطع الاتصال. يعمل التطبيق بما هو محفوظ على جهازك.'));
addEventListener('online', () => toast('عاد الاتصال بالإنترنت.'));

let installEvent = null;
addEventListener('beforeinstallprompt', e => {
  e.preventDefault(); // نعرض زر التثبيت بدل نافذة المتصفح التلقائية
  installEvent = e;
  el.install.hidden = false;
});
el.install.addEventListener('click', async () => {
  if (!installEvent) return;
  installEvent.prompt();
  await installEvent.userChoice.catch(() => {});
  installEvent = null;
  el.install.hidden = true;
});
addEventListener('appinstalled', () => { el.install.hidden = true; });

/* ---------- البدء ---------- */
(async function init() {
  reciterBox.setDisabled(true);
  el.surah.disabled = el.random.disabled = true;
  reciterBox.setPlaceholder('جارٍ تحميل القرّاء…');
  applyPrefs();
  try {
    const [reciters, suwar] = await Promise.all([loadReciters(), loadSuwar(), Offline.ready]);
    state.reciters = reciters;
    suwar.forEach(s => state.suwar.set(s.id, s));
    fillReciters();
    restorePlayback();
    reciterBox.setDisabled(false);
    el.random.disabled = false;
    ready = true;
  } catch (err) {
    console.error(err);
    reciterBox.setPlaceholder('تعذّر تحميل القرّاء');
    toast(navigator.onLine
      ? 'تعذّر تحميل قائمة القرّاء. أعد تحميل الصفحة بعد قليل.'
      : 'لا يوجد اتصال بالإنترنت.');
  }
})();
