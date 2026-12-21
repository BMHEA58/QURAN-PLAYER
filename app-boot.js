'use strict';
/* مقسّم من app.js الأصلي (انظر README — بنية الملفات). الترتيب مهم: app-core أولاً، app-boot أخيراً. */

I18n.init();

audio.preload = 'none';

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
  if (target === 'app' && !Offline.supported) return toast(_('الحفظ داخل التطبيق يتطلب فتح الموقع عبر HTTPS.'));
  if (ids.length > DL_WARN &&
      !confirm(_('ستُنزَّل {n} سورة، وقد يتجاوز حجمها عدة غيغابايتات. المتابعة؟', { n: I18n.num(ids.length) }))) return;
  el.dlDialog.close();
  await runBatch(ids, target);
});

el.surah.addEventListener('change', () => {
  if (el.surah.value) load(+el.surah.value, true);
});

el.random.addEventListener('click', playRandom);

el.play.addEventListener('click', () => {
  if (PlayerCore.owner() === 'platform') { // الصوت لدى المنصة: الزر يتحكم فيه
    if (audio.paused) audio.play().catch(onPlayError); else audio.pause();
    return;
  }
  if (!audio.getAttribute('src')) return toast(_('اختر قارئاً وسورة، أو اضغط «قارئ وسورة عشوائيان».'));
  if (audio.paused) startPlayback();
  else audio.pause();
});

audio.addEventListener('play', () => {
  setPlaying(true);
  setLoading(audio.readyState < 3);
  if (PlayerCore.owner() === 'quran' && state.surah && state.reciter) {
    const su = state.suwar.get(state.surah);
    Activity.record({ type: 'quran', title: su ? su.name : '', sub: state.reciter.name, ref: state.surah });
  }
});

audio.addEventListener('waiting', () => setLoading(true));

audio.addEventListener('playing', () => setLoading(false));

audio.addEventListener('pause', () => { setPlaying(false); setLoading(false); saveSession(); });

audio.addEventListener('ended', () => {
  if (PlayerCore.owner() !== 'quran') return; // انتهاء مقطع المنصة لا يشغّل سورة قرآنية
  setPlaying(false);
  setLoading(false);
  step(1, false); // الانتقال التلقائي للسورة التالية (يتوقف عند آخر سورة)
});

audio.addEventListener('error', () => {
  setLoading(false);
  if (PlayerCore.owner() !== 'quran') return;
  if (!audio.getAttribute('src')) return;
  toast(navigator.onLine
    ? _('تعذّر تحميل الملف الصوتي. جرّب سورة أو قارئاً آخر.')
    : _('لا يوجد اتصال بالإنترنت.'));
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
  el.reader.closest('.app').classList.toggle('translations-on', el.trans.value !== 'off');
  if (el.trans.value !== 'off' && state.surah) showTranslation(state.surah, textToken);
  else if (state.surah) { textToken++; renderText(state.surah); }
});

el.riwaya.addEventListener('change', () => {
  saveSession();
  updateNowRiwaya();
  if (state.surah) { renderedKey = null; renderText(state.surah); prepareTimeline(state.surah); }
});

el.searchBtn.addEventListener('click', openSearch);

$('searchClose').addEventListener('click', () => el.searchDialog.close());

$('searchInput').addEventListener('input', () => { clearTimeout(searchTimer); searchTimer = setTimeout(renderResults, 150); });

addEventListener('pagehide', saveSession);
addEventListener('pagehide', () => PlayerCore.saveNavigation());

document.addEventListener('visibilitychange', () => { if (document.hidden) saveSession(); });

el.download.addEventListener('click', openDownload);

el.offline.addEventListener('click', toggleOffline);

el.savedBtn.addEventListener('click', openSaved);

el.dlCancel.addEventListener('click', () => { if (dl) dl.abort(); });

$('savedClose').addEventListener('click', () => el.saved.close());

$('savedClear').addEventListener('click', async () => {
  if (!confirm(_('حذف كل السور المحفوظة للاستماع دون إنترنت؟'))) return;
  await Offline.clear();
  refreshOfflineUi();
  openSaved();
});

initMediaSession();

PlayerCore.onRelease((prev, next) => {
  saveSession();
  if (next === 'quran' && state.surah) showNow(state.reciter, state.suwar.get(state.surah));
});

console.info('[qp] إصدار التطبيق', APP_VERSION);

$('appVersion').textContent = _('إصدار التطبيق: {v}', { v: APP_VERSION });

healVersionSkew(document.querySelector('meta[name="app-version"]'));

if ('serviceWorker' in navigator) {
  const hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange', () => onControllerChange(hadController));
  addEventListener('load', () => {
    navigator.serviceWorker.register('sw.js').catch(err => console.warn('تعذّر تسجيل Service Worker', err));
  });
}

addEventListener('offline', () => toast(_('انقطع الاتصال. يعمل التطبيق بما هو محفوظ على جهازك.')));

addEventListener('online', () => toast(_('عاد الاتصال بالإنترنت.')));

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

el.fontBtn.addEventListener('click', () => {
  const p = $('fontPanel');
  p.hidden = !p.hidden;
  el.fontBtn.setAttribute('aria-expanded', String(!p.hidden));
});

$('fontMinus').addEventListener('click', () => setFontScale(fontScale - 5));

$('fontPlus').addEventListener('click', () => setFontScale(fontScale + 5));

el.fontRange.addEventListener('input', () => setFontScale(+el.fontRange.value));

$('fontReset').addEventListener('click', () => setFontScale(100));

el.langBtn.addEventListener('click', () => {
  const menu = $('langMenu');
  const opening = menu.hidden;
  if (opening) buildLangMenu();
  menu.hidden = !opening;
  el.langBtn.setAttribute('aria-expanded', String(opening));
});

$('themeBtn').addEventListener('click', () => {
  const menu = $('themeMenu');
  const opening = menu.hidden;
  if (opening) buildThemeMenu();
  menu.hidden = !opening;
  $('themeBtn').setAttribute('aria-expanded', String(opening));
});

document.addEventListener('pointerdown', e => { // النقر خارج القائمة أو اللوحة يغلقها
  if (!e.target.closest) return;
  if (!$('langMenu').hidden && !e.target.closest('#langMenu, #langBtn')) closeLangMenu();
  if (!$('themeMenu').hidden && !e.target.closest('#themeMenu, #themeBtn')) closeThemeMenu();
  if (!$('fontPanel').hidden && !e.target.closest('#fontPanel, #fontBtn')) closeFontPanel();
});

document.addEventListener('keydown', e => { if (e.key === 'Escape') { closeLangMenu(); closeThemeMenu(); closeFontPanel(); } });

I18n.onChange(refreshLanguage);

idleTexts();

/* ---------- البدء ---------- */

// قوائم القرّاء والأسماء: تُعاد المحاولة تلقائياً عند عودة الاتصال بدل بقاء التطبيق معطّلاً

async function loadLists() {
  try {
    const [names] = await Promise.all([loadNames(I18n.info.api), Offline.ready]);
    applyNames(names);
  } catch (err) {
    console.error(err);
    reciterBox.setPlaceholder(_('تعذّر تحميل القرّاء'));
    toast(navigator.onLine
      ? _('تعذّر تحميل قائمة القرّاء. أعد تحميل الصفحة بعد قليل.')
      : _('لا يوجد اتصال بالإنترنت.'));
    return false;
  }
  // القوائم جاهزة هنا: تُفعَّل فوراً، ثم تُستعاد الجلسة في كتلة مستقلة لا تعطّل القائمة إن فشلت
  reciterBox.setDisabled(false);
  el.random.disabled = false;
  try { restorePlayback(); } catch (err) { console.warn('[qp] تعذّر استعادة الجلسة', err); }
  return true;
}

(async function init() {
  reciterBox.setDisabled(true);
  el.surah.disabled = el.random.disabled = true;
  reciterBox.setPlaceholder(_('جارٍ تحميل القرّاء…'));
  loadedSession = await loadSession();
  // فُقدت اللغة من localStorage وبقيت في النسخة الثانية: نستعيدها قبل جلب الأسماء
  try { if (I18n.LANGS[loadedSession.lang] && !localStorage.getItem('qp:lang')) I18n.setLang(loadedSession.lang); } catch { /* تجاهل */ }
  applyPrefs();
  const ok = await loadLists();
  ready = true; // حتى لو فشل الجلب: الإعدادات تُحفظ، وبيانات التشغيل القديمة لا تُمحى (انظر sessionSnapshot)
  if (!ok) addEventListener('online', () => { if (!state.reciters.length) loadLists(); }, { once: true });
})();
