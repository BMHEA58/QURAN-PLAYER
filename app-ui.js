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

function closeThemeMenu() {
  $('themeMenu').hidden = true;
  $('themeBtn').setAttribute('aria-expanded', 'false');
}

function buildThemeMenu() {
  const select = $('themeSelect');
  $('themeMenu').replaceChildren(...Array.from(select.options, option => {
    const b = document.createElement('button');
    b.type = 'button';
    b.setAttribute('role', 'menuitemradio');
    b.setAttribute('aria-checked', String(option.value === select.value));
    b.textContent = option.textContent;
    b.addEventListener('click', () => {
      select.value = option.value;
      select.dispatchEvent(new Event('change', { bubbles: true }));
      closeThemeMenu();
    });
    return b;
  }));
}

// لا نعطّل إيماءات التكبير؛ احتراماً لإعدادات إمكانية الوصول في نظام التشغيل والمتصفح.

// نصوص الحالة الأولى (قبل اختيار سورة) بلغة الواجهة

function idleTexts() {
  if (state.surah) return;
  document.title = window.QuranPlatform ? window.QuranPlatform.pageTitle() : _('منصة المسلم');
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

/* ---------- المفضلة داخل مشغل القرآن ---------- */
function refreshFavBtn() {
  const btn = document.getElementById('favBtn');
  if (!btn || !state.reciter) return;
  const on = state.surah ? Favorites.hasSurah(state.reciter.server, state.surah) : Favorites.hasReciter(state.reciter.server);
  btn.setAttribute('aria-pressed', String(on));
  const label = on ? _('إزالة من المفضلة') : _('أضف إلى المفضلة');
  btn.setAttribute('aria-label', label);
  btn.title = label;
}
document.getElementById('favBtn').addEventListener('click', () => {
  if (!state.reciter) return toast(_('اختر قارئاً أولاً.'));
  if (state.surah) {
    const su = state.suwar.get(state.surah);
    Favorites.toggleSurah({ server: state.reciter.server, id: state.surah, title: su ? su.name : '', reciter: state.reciter.name });
  } else {
    Favorites.toggleReciter({ server: state.reciter.server, name: state.reciter.name });
  }
  refreshFavBtn();
  document.dispatchEvent(new CustomEvent('qp:favorites-changed'));
});
// أحداث من صفحات السجل والمفضلة إلى مشغل القرآن
document.addEventListener('qp:replay', e => {
  const { sub, ref } = e.detail || {};
  const i = state.reciters.findIndex(r => r.name === sub);
  if (i < 0) return toast(_('تعذّر العثور على القارئ في القائمة.'));
  selectReciter(i);
  if (!state.avail.has(+ref)) return toast(_('هذه السورة غير متاحة لهذا القارئ. اختر سورة أخرى.'));
  load(+ref, true);
});
document.addEventListener('qp:play-favorite', e => {
  const { server, id } = e.detail || {};
  const i = state.reciters.findIndex(r => r.server === server);
  if (i < 0) return toast(_('تعذّر العثور على القارئ في القائمة.'));
  selectReciter(i);
  if (!state.avail.has(+id)) return toast(_('هذه السورة غير متاحة لهذا القارئ. اختر سورة أخرى.'));
  load(+id, true);
});
document.addEventListener('qp:select-reciter', e => {
  const i = state.reciters.findIndex(r => r.server === (e.detail || {}).server);
  if (i >= 0) selectReciter(i); else toast(_('تعذّر العثور على القارئ في القائمة.'));
});
document.addEventListener('qp:favorites-changed', refreshFavBtn);

