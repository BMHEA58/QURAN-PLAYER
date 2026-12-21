'use strict';
/* مقسّم من app.js الأصلي (انظر README — بنية الملفات). الترتيب مهم: app-core أولاً، app-boot أخيراً. */

/* ---------- التشغيل ---------- */

function setPlaying(p) {
  el.play.querySelector('use').setAttribute('href', p ? '#i-pause' : '#i-play');
  el.play.setAttribute('aria-label', p ? _('إيقاف مؤقت') : _('تشغيل'));
}

function surahTitle(s) {
  return /^سورة/.test(s.name) ? s.name : _('سورة {name}', { name: s.name });
}

function updateNowRiwaya() {
  const label = RIWAYA_LABEL[effectiveRiwaya()];
  el.nowRiwaya.textContent = state.surah && label ? _('نص {name}', { name: _(label) }) : '';
}

function showNow(r, s) {
  refreshFavBtn();
  el.nowReciter.textContent = r ? r.name : _('اختر قارئاً');
  el.nowSurah.textContent = s ? surahTitle(s) : _('اختر سورة');
  updateNowRiwaya();
  if (!s) return;
  el.title.textContent = surahTitle(s);
  el.info.textContent = [s.makki ? _('مكية') : _('مدنية'), _('ترتيبها {n}', { n: I18n.num(s.id) })].join(I18n.sep);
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
    slowTimer = setTimeout(() => toast(_('التحميل بطيء من خادم هذا القارئ. إن استمر البطء جرّب قارئاً آخر.')), 8000);
  } else if (loadStart) {
    console.info('[qp] زمن بدء الصوت:', Math.round(performance.now() - loadStart), 'ms');
    loadStart = 0;
  }
}

function startPlayback() {
  PlayerCore.claim('quran');
  if (!audio.getAttribute('src') && state.surah) { // المصدر أُوقف أو سُلب: نستأنف السورة من موضعها المحفوظ
    const p = PlayerCore.parked('quran');
    return load(state.surah, true, p ? { t: p.t, d: p.d } : null);
  }
  if (!persistAsked) { // نطلب من المتصفح تثبيت التخزين (يحمي الجلسة من الحذف عند ضيق المساحة)
    persistAsked = true;
    try { navigator.storage && navigator.storage.persist && navigator.storage.persist(); } catch { /* تجاهل */ }
  }
  audio.preload = 'auto'; // بعد طلب المستخدم للتشغيل: نسمح بالتخزين المسبق الكامل
  audio.play().catch(onPlayError);
}

function onPlayError(err) {
  setLoading(false);
  if (err.name === 'AbortError') return; // تغيّر المصدر أثناء التحميل
  toast(err.name === 'NotAllowedError'
    ? _('اضغط زر التشغيل للبدء.')
    : _('تعذّر تشغيل الصوت. جرّب سورة أو قارئاً آخر.'));
}

function load(id, autoplay, resume) {
  const s = state.suwar.get(id);
  if (!state.reciter || !s) return;
  PlayerCore.claim('quran');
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
  if (PlayerCore.owner() !== 'platform') { audio.pause(); audio.removeAttribute('src'); audio.load(); } // لا نوقف صوت المنصة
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
  if (PlayerCore.owner() === 'platform') { audio.currentTime = Math.max(0, audio.currentTime - 10); return; } // تخطٍّ داخل مقطع المنصة
  if (!state.surah) return toast(_('اختر سورة أولاً.'));
  if (audio.currentTime > 3) audio.currentTime = 0;
  else step(-1, true);
}

function nextAction() {
  if (PlayerCore.owner() === 'platform') { if (isFinite(audio.duration)) audio.currentTime = Math.min(audio.duration, audio.currentTime + 10); return; }
  if (!state.surah) return toast(_('اختر سورة أولاً.'));
  step(1, true);
}

function setRepeat(on) { audio.loop = on; el.repeat.setAttribute('aria-pressed', on); }

/* ---------- حفظ الجلسة واستئنافها ---------- */


let pendingSeek = 0, resumeDur = 0, lastSave = 0, ready = false;

let loadedSession = {}; // ما قُرئ عند البدء من المسار الموحّد للجلسة

let persistAsked = false;

function sessionSnapshot() {
  // لم يُستعد قارئ في هذه الزيارة (فشل الجلب أو غاب من القائمة): نُبقي بيانات التشغيل المحفوظة ولا نمحوها بقيم فارغة
  const keep = !state.reciter;
  const d = isFinite(audio.duration) && audio.duration ? audio.duration : resumeDur;
  return {
    server: keep ? (loadedSession.server || null) : state.reciter.server,
    surah: keep ? (loadedSession.surah || null) : state.surah,
    t: keep ? (loadedSession.t || 0) : (state.surah ? (pendingSeek || audio.currentTime) : 0),
    d: keep ? (loadedSession.d || 0) : d,
    repeat: audio.loop, trans: el.trans.value, riwaya: el.riwaya.value, fontScale,
    lang: I18n.lang, stamp: Date.now()
  };
}

// نحرّر ذاكرة localStorage المؤقتة (نصوص وترجمات وتوقيتات ومحتوى المنصة وقوائم أسماء بلغات أخرى) ونُبقي الجلسة واللغة والمحفوظات

function trimLocalCaches() {
  const own = [nameCacheKey('reciters2', I18n.info.api), nameCacheKey('suwar', I18n.info.api)].map(k => 'qp:' + k);
  const drop = [];
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if (/^qp:(txt2|tr|wr1|tm|pf):/.test(k) || k === 'qp:idx' || (/^qp:(reciters2|suwar)/.test(k) && !own.includes(k))) drop.push(k);
  }
  drop.forEach(k => localStorage.removeItem(k));
}

function saveSession() {
  if (!ready) return; // لا نكتب فوق الجلسة المحفوظة قبل اكتمال الاستعادة
  const snap = sessionSnapshot();
  if (PlayerCore.owner() !== 'quran') { // الصوت ليس للتلاوة: موضع التلاوة هو المحفوظ، لا موضع المقطع الحالي
    const p = PlayerCore.parked('quran');
    snap.t = p ? p.t : (loadedSession.t || 0);
    snap.d = p ? p.d : (loadedSession.d || 0);
  }
  Session.save(snap); // مسار واحد للحفظ (session.js)
}

// تُقرأ الجلسة مرة واحدة عند البدء من المسار الموحّد
async function loadSession() { return Session.load(); }

function readSession() { return loadedSession; }

function applyPrefs() {
  const s = readSession();
  setRepeat(!!s.repeat);
  el.trans.value = ['off', 'en', 'fr'].includes(s.trans) ? s.trans : (s.trans === true ? 'en' : 'off');
  el.trans.closest('.app').classList.toggle('translations-on', el.trans.value !== 'off');
  el.riwaya.value = ['auto', 'hafs', 'warsh'].includes(s.riwaya) ? s.riwaya : 'auto';
  setFontScale(Number(s.fontScale) || 100, false);
}

function restorePlayback() {
  if (PlayerCore.owner() === 'platform') return;
  const s = readSession();
  const i = state.reciters.findIndex(r => r.server === s.server);
  if (i < 0) return;
  selectReciter(i);
  if (s.surah && state.avail.has(s.surah)) {
    load(s.surah, false, { t: Number(s.t) || 0, d: Number(s.d) || 0 });
    document.dispatchEvent(new CustomEvent('qp:player-restored'));
  }
}

/* ---------- أزرار الوسائط في نظام التشغيل ---------- */

function updateMediaSession(r, s) {
  if (!('mediaSession' in navigator)) return;
  navigator.mediaSession.metadata = new MediaMetadata({ title: s.name, artist: r.name, album: _('القرآن الكريم') });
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
