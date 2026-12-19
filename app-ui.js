'use strict';
/* مقسّم من app.js الأصلي (انظر README — بنية الملفات). الترتيب مهم: app-core أولاً، app-boot أخيراً. */

/* ---------- الأحداث ---------- */

function changeReciter(i) {
  const wasPlaying = !audio.paused;
  selectReciter(i);
  if (state.surah === null && !audio.getAttribute('src')) return;
  const keep = state.surah;
  if (keep && state.avail.has(keep)) load(keep, wasPlaying);
  else { stop(); toast(_('هذه السورة غير متاحة لهذا القارئ. اختر سورة أخرى.')); }
}

let dragging = false;

// عند تسليم الصوت للتلاوة نحفظ الجلسة ونعيد عرض اسم السورة في المشغل الجانبي

/* ---------- PWA: التسجيل والتثبيت وحالة الاتصال ---------- */

// عند تفعيل إصدار جديد من الـ Service Worker نعيد تحميل الصفحة ليتطابق الإصدار (وإلا أثناء التلاوة نكتفي بتنبيه)

function onControllerChange(hadController) {
  if (!hadController) return; // أول تثبيت
  if (audio.paused) location.reload();
  else toast(_('يتوفر إصدار جديد من التطبيق. أعد تحميل الصفحة بعد انتهاء التلاوة.'));
}

// إصدار الصفحة (index.html) لا يطابق إصدار هذا السكربت = ملفات قديمة في الذاكرة.

// نمسح ذاكرة الملفات الأساسية ونعيد التحميل مرة واحدة فقط (علامة في sessionStorage تمنع التكرار)

function healVersionSkew(meta) {
  if (!meta || !meta.content || meta.content === APP_VERSION || typeof caches === 'undefined') return false;
  try {
    if (sessionStorage.getItem('qp:healed')) return false;
    sessionStorage.setItem('qp:healed', '1');
  } catch { return false; }
  console.warn(`[qp] عدم تطابق الإصدار: الصفحة ${meta.content} والسكربت ${APP_VERSION}`);
  caches.keys()
    .then(keys => Promise.all(keys.filter(k => k.startsWith('qp-shell-')).map(k => caches.delete(k))))
    .catch(() => {})
    .then(() => location.reload());
  return true;
}

let installEvent = null;

/* ---------- حجم خط القرآن ---------- */

let fontScale = 100;

function setFontScale(v, save = true) {
  fontScale = Math.min(220, Math.max(70, Math.round(v / 5) * 5));
  document.documentElement.style.setProperty('--ayah-scale', fontScale / 100);
  el.fontRange.value = fontScale;
  $('fontValue').textContent = I18n.num(fontScale) + _('٪');
  if (save) saveSession();
}

function closeFontPanel() {
  $('fontPanel').hidden = true;
  el.fontBtn.setAttribute('aria-expanded', 'false');
}

/* ---------- تغيير اللغة ---------- */

function closeLangMenu() {
  $('langMenu').hidden = true;
  el.langBtn.setAttribute('aria-expanded', 'false');
}

function buildLangMenu() {
  $('langMenu').replaceChildren(...Object.entries(I18n.LANGS).map(([code, l]) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.lang = code;
    b.dataset.lang = code;
    b.setAttribute('role', 'menuitemradio');
    b.setAttribute('aria-checked', String(code === I18n.lang));
    b.textContent = l.name;
    b.addEventListener('click', () => { closeLangMenu(); I18n.setLang(code); });
    return b;
  }));
}

// لا نعطّل إيماءات التكبير؛ احتراماً لإعدادات إمكانية الوصول في نظام التشغيل والمتصفح.

// نصوص الحالة الأولى (قبل اختيار سورة) بلغة الواجهة

function idleTexts() {
  if (state.surah) return;
  document.title = _('منصة المسلم');
  el.title.textContent = _('اختر سورة');
  el.info.textContent = _('اختر قارئاً وسورة للبدء');
  const note = el.ayahs.querySelector('.note');
  if (note && !el.ayahs.querySelector('.ayah')) note.textContent = _('اختر قارئاً وسورة، أو اضغط «قارئ وسورة عشوائيان».');
  fillSurahs();
  showNow(state.reciter, null);
}

async function refreshLanguage() {
  idleTexts();
  setPlaying(!audio.paused);
  refreshOfflineUi();
  setFontScale(fontScale, false); // يحدّث نسبة الخط بأرقام اللغة
  if (!ready) return; // البدء لم يكتمل: init يجلب الأسماء بلغة الواجهة
  try { applyNames(await loadNames(I18n.info.api)); } catch (err) { console.warn(err); }
  const s = state.surah && state.suwar.get(state.surah);
  if (s) { renderedKey = null; showNow(state.reciter, s); } // يعيد رسم النص والترجمة بلغة الواجهة
}

/* ---------- المظهر: تلقائي (حسب الجهاز) أو أحد القوالب الثلاثة ---------- */
const THEMES = ['auto', 'paper', 'green', 'ink'];
function applyTheme(name) {
  const value = THEMES.includes(name) ? name : 'auto';
  document.documentElement.dataset.theme = value;
  try { localStorage.setItem('qp:theme', value); } catch { /* تجاهل */ }
  const select = document.getElementById('themeSelect');
  if (select) select.value = value;
}
document.getElementById('themeSelect').addEventListener('change', event => applyTheme(event.target.value));
applyTheme(document.documentElement.dataset.theme || 'auto');

