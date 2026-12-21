'use strict';
/* مقسّم من app.js الأصلي (انظر README — بنية الملفات). الترتيب مهم: app-core أولاً، app-boot أخيراً. */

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
  return _('نص {name}', { name: _(RIWAYA_LABEL[rw]) }) + (fallback ? ' ' + _('(رواية القارئ غير متوفرة نصاً)') : '');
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
    b.textContent = _('إعادة المحاولة');
    b.addEventListener('click', retry);
    p.append(document.createElement('br'), b);
  }
  return p;
}

function ayahCount(n) {
  const num = I18n.num(n);
  if (I18n.lang !== 'ar') return n === 1 ? _('آية واحدة') : _('{n} آيات', { n: num });
  return n === 1 ? _('آية واحدة') : n === 2 ? 'آيتان' : n <= 10 ? `${num} آيات` : `${num} آية`;
}

async function renderText(id) {
  const token = ++textToken;
  renderedKey = textKey(id);
  el.basmala.hidden = true;
  activeAyah = -2;
  el.ayahs.replaceChildren(note(_('جارٍ تحميل النص…')));
  $('reader').scrollTop = 0;
  try {
    const { rw, data: surah, fellBack } = await surahText(id);
    if (token !== textToken) return; // تغيّرت السورة أثناء التحميل
    if (document.body) document.body.dataset.riwaya = rw;
    if (fellBack) toast(_('تعذّر تحميل نص ورش، عُرض نص حفص.'));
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
    const s = state.suwar.get(id) || {}; // قائمة الأسماء قد تنقص مؤقتاً: لا نكسر عرض النص
    el.info.textContent = [s.makki ? _('مكية') : _('مدنية'), ayahCount(surah.count || surah.ayahs.length), riwayaNote(rw)].join(I18n.sep);
    if (el.trans.value !== 'off') showTranslation(id, token);
  } catch (err) {
    console.error(err);
    if (token !== textToken) return;
    renderedKey = null;
    el.ayahs.replaceChildren(note(
      navigator.onLine ? _('تعذّر تحميل نص السورة.') : _('لا يوجد اتصال بالإنترنت.'),
      () => renderText(id)));
  }
}

async function showTranslation(id, token) {
  try {
    const translationCode = el.trans.value === 'fr' ? 'fr.hamidullah' : 'en.sahih';
    const tr = await QuranData.getTranslation(id, translationCode);
    if (token !== textToken) return;
    el.ayahs.closest('.app').classList.add('translations-on');
    const spans = el.ayahs.querySelectorAll('.trans');
    if (spans.length !== tr.length) { // الترجمة بترقيم حفص
      return toast(_('الترجمة بترقيم حفص ولا تطابق عدد آيات هذه السورة في الرواية المعروضة.'));
    }
    spans.forEach((span, i) => { span.lang = translationCode.startsWith('fr.') ? 'fr' : 'en'; span.textContent = tr[i]; });
  } catch (err) {
    console.error(err);
    toast(_('تعذّر تحميل الترجمة.'));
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

// نمرّر منطقة النص فقط (لا الصفحة) كي لا يتحرك الشريط العلوي الثابت

function centerInReader(node) {
  if (node.hidden) return;
  const box = el.reader.getBoundingClientRect();
  const r = node.getBoundingClientRect();
  el.reader.scrollBy({ top: r.top - box.top - (box.height - r.height) / 2, behavior: reduceMotion ? 'auto' : 'smooth' });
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
    centerInReader(node);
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
