'use strict';
/* مقسّم من app.js الأصلي (انظر README — بنية الملفات). الترتيب مهم: app-core أولاً، app-boot أخيراً. */

/* ---------- التنزيل والحفظ للاستماع دون إنترنت ---------- */

let dl = null, srcToken = 0; // dl = AbortController للتنزيل الجاري (تنزيل واحد في كل مرة)

const fmtMB = b => (b / 1048576).toLocaleString(I18n.info.locale, { maximumFractionDigits: 1 }) + ' ' + _('م.ب');

const audioUrl = () => `${state.reciter.server}${String(state.surah).padStart(3, '0')}.mp3`;

function currentInfo() {
  if (!state.surah) return null;
  return { url: audioUrl(), surah: state.suwar.get(state.surah).name, reciter: state.reciter.name };
}

function refreshOfflineUi() {
  const saved = !!state.surah && Offline.has(audioUrl());
  el.offline.setAttribute('aria-pressed', saved);
  el.offline.setAttribute('aria-label', saved ? _('حذف السورة من المحفوظات') : _('حفظ السورة للاستماع دون إنترنت'));
  el.offline.title = saved ? _('محفوظة للاستماع دون إنترنت: اضغط للحذف') : _('حفظ للاستماع دون إنترنت');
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
    el.dlText.textContent = `${head}${I18n.num(Math.round(got / total * 100))}${_('٪')} — ${fmtMB(got)}`;
  } else {
    el.dlBar.removeAttribute('value'); // الحجم غير معروف
    el.dlText.textContent = head + fmtMB(got);
  }
}

async function transfer(task) {
  if (dl) return toast(_('هناك تنزيل جارٍ. انتظر انتهاءه أو ألغِه.'));
  dl = new AbortController();
  el.dlBox.hidden = false;
  dlProgress(0, 0);
  try {
    await task(dl.signal, dlProgress);
  } catch (err) {
    console.error(err);
    const why = err.name === 'AbortError' ? _('أُلغي التنزيل.')
      : err.name === 'QuotaExceededError' ? _('مساحة التخزين ممتلئة. احذف بعض المحفوظات ثم أعد المحاولة.')
      : !navigator.onLine ? _('لا يوجد اتصال بالإنترنت.')
      : err.name === 'TypeError' ? _('تعذّر التنزيل: لم يسمح الخادم بالتنزيل من هذا الموقع.')
      : _('تعذّر إكمال التنزيل. أعد المحاولة.');
    toast(why + (err.done ? ' ' + _('اكتمل تنزيل {n} سورة قبل التوقف.', { n: I18n.num(err.done) }) : ''));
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
  if (!info) return toast(_('اختر سورة أولاً.'));
  if (!Offline.supported) return toast(_('الحفظ دون إنترنت يتطلب فتح الموقع عبر HTTPS.'));
  if (Offline.has(info.url)) {
    await Offline.remove(info.url);
    refreshOfflineUi();
    return toast(_('حُذفت السورة من المحفوظات.'));
  }
  await transfer(async (signal, onProgress) => {
    await Offline.save(info.url, { surah: info.surah, reciter: info.reciter }, onProgress, signal);
    toast(_('حُفظت السورة. ستعمل دون إنترنت.'));
  });
  refreshOfflineUi();
}

async function openSaved() {
  const items = Offline.list();
  const est = await Offline.estimate();
  let persisted = false;
  try { persisted = !!(navigator.storage && navigator.storage.persisted && await navigator.storage.persisted()); } catch { /* تجاهل */ }
  $('appVersion').textContent = [_('إصدار التطبيق: {v}', { v: APP_VERSION }), _('التخزين الدائم: {state}', { state: persisted ? _('مفعّل') : _('غير مفعّل') })].join(I18n.sep);
  $('savedInfo').textContent = _('{n} سورة محفوظة، {size}', { n: I18n.num(items.length), size: fmtMB(Offline.totalSize()) }) +
    (est ? _('. المتاح في المتصفح: {size}', { size: fmtMB(Math.max(0, est.quota - est.used)) }) : '');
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
    play.textContent = _('تشغيل');
    play.addEventListener('click', () => {
      const server = it.url.slice(0, it.url.lastIndexOf('/') + 1);
      const i = state.reciters.findIndex(r => r.server === server);
      if (i < 0) return toast(_('تعذّر العثور على القارئ في القائمة.'));
      el.saved.close();
      selectReciter(i);
      load(parseInt(it.url.slice(it.url.lastIndexOf('/') + 1), 10), true);
    });
    const del = document.createElement('button');
    del.type = 'button';
    del.className = 'btn small';
    del.textContent = _('حذف');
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
    box.textContent = _('تُحفظ ملفات MP3 في مجلد التنزيلات الافتراضي لجهازك.');
    return;
  }
  const name = await Offline.folderName();
  box.append(name ? _('مجلد تنزيل ملفات MP3: {name}', { name }) : _('ملفات MP3 تُحفظ في مجلد التنزيلات. يمكنك اختيار مجلد خاص:'));
  const pick = document.createElement('button');
  pick.type = 'button';
  pick.className = 'btn small';
  pick.textContent = name ? _('تغيير المجلد') : _('اختيار مجلد');
  pick.addEventListener('click', async () => {
    try { await Offline.pickFolder(); } catch { /* ألغى المستخدم الاختيار */ }
    renderFolder(box);
  });
  box.append(document.createElement('br'), pick);
  if (name) {
    const off = document.createElement('button');
    off.type = 'button';
    off.className = 'btn small';
    off.textContent = _('إلغاء المجلد');
    off.addEventListener('click', async () => { await Offline.forgetFolder(); renderFolder(box); });
    box.append(off);
  }
}

/* ---------- نافذة تنزيل السور (الكل أو اختيار يدوي) ---------- */

const DL_WARN = 10; // نسأل المستخدم قبل تنزيل أكثر من هذا العدد

const urlFor = id => `${state.reciter.server}${String(id).padStart(3, '0')}.mp3`;

const dlChecks = () => [...$('dlList').querySelectorAll('input[type="checkbox"]')];

function updateDlCount() {
  const n = dlChecks().filter(c => c.checked).length;
  $('dlCount').textContent = n ? _('{n} سورة محددة من {total}', { n: I18n.num(n), total: I18n.num(dlChecks().length) }) : _('لم تُحدَّد أي سورة.');
  $('dlStart').disabled = !n;
}

function openDownload() {
  if (!state.reciter) return toast(_('اختر قارئاً أولاً.'));
  $('dlSub').textContent = _('القارئ: {name}', { name: state.reciter.name });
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
    t.textContent = `${I18n.num(n)}. ${s.name}`;
    label.append(cb, t);
    if (Offline.has(urlFor(n))) {
      const b = document.createElement('small');
      b.textContent = _('محفوظة');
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
      const label = ids.length > 1 ? `(${I18n.num(k + 1)}/${I18n.num(ids.length)}) ${name}` : name;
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
          return toast(_('لم يسمح الخادم بالتنزيل المباشر. فُتح الملف في تبويب جديد لتحفظه منه.'));
        }
        if (['AbortError', 'QuotaExceededError', 'TypeError'].includes(err.name)) fatal = err;
        else { console.warn(name, err); failed.push(name); }
      }
    }
    if (fatal) { fatal.done = ok; throw fatal; }
    const shown = failed.slice(0, 5).join(I18n.sep) + (failed.length > 5 ? '…' : '');
    toast(_('اكتمل تنزيل {ok} من {total}', { ok: I18n.num(ok), total: I18n.num(ids.length) }) +
      (failed.length ? _('. تعذّر: {list}.', { list: shown }) : target === 'file' && folder ? _('. المجلد: {name}', { name: folder.name }) : '.'));
  });
  refreshOfflineUi();
}
