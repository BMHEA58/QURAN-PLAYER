'use strict';
/* مقسّم من app.js الأصلي (انظر README — بنية الملفات). الترتيب مهم: app-core أولاً، app-boot أخيراً. */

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
  if (!state.reciter) { toast(_('اختر القارئ أولاً، ثم اختر الآية.')); el.reciter.focus(); return; }
  if (!state.avail.has(sid)) return toast(_('هذه السورة غير متاحة لدى القارئ الحالي. اختر قارئاً آخر.'));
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

const surahName = id => (state.suwar.get(id) || {}).name || _('سورة {name}', { name: id });

const SEARCH_PAGE = 40; // نتائج كل دفعة

let searchLimit = SEARCH_PAGE, searchObserver = null;

function resultButton(it) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'sr-item';
  const head = document.createElement('b');
  head.textContent = _('{name} — الآية {n}', { name: surahName(it.s), n: I18n.num(it.n) });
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
}

function setSearchStatus(res) {
  $('searchStatus').textContent = !res.total ? _('لا نتائج. جرّب كلمة أقصر.')
    : _('{n} نتيجة', { n: I18n.num(res.total) }) + (res.total > res.items.length ? ' ' + _('(تُعرض أول {n})', { n: I18n.num(res.items.length) }) : '');
}

// زر «عرض المزيد» في آخر القائمة، ويُحمَّل التالي تلقائياً عند الاقتراب من النهاية

function attachMore(list, res) {
  if (searchObserver) { searchObserver.disconnect(); searchObserver = null; }
  if (res.total <= res.items.length) return;
  const more = document.createElement('button');
  more.type = 'button';
  more.className = 'btn show-more';
  more.textContent = _('عرض المزيد ({n} متبقٍ)', { n: I18n.num(res.total - res.items.length) });
  const next = () => {
    more.remove();
    const prev = res.items.length;
    searchLimit += SEARCH_PAGE;
    const nextRes = AyahSearch.search($('searchInput').value, searchLimit);
    list.append(...nextRes.items.slice(prev).map(resultButton));
    setSearchStatus(nextRes);
    attachMore(list, nextRes);
  };
  more.addEventListener('click', next);
  list.append(more);
  if (typeof IntersectionObserver !== 'undefined') {
    searchObserver = new IntersectionObserver(entries => { if (entries.some(e => e.isIntersecting)) next(); },
      { root: list, rootMargin: '200px 0px' });
    searchObserver.observe(more);
  }
}

function renderResults() {
  if (!AyahSearch.isReady()) return;
  const q = $('searchInput').value, list = $('searchResults');
  searchLimit = SEARCH_PAGE;
  if (searchObserver) { searchObserver.disconnect(); searchObserver = null; }
  const res = AyahSearch.search(q, searchLimit);
  if (!res.words.length) {
    list.replaceChildren();
    $('searchStatus').textContent = q.trim() ? _('اكتب حرفين على الأقل.') : _('اكتب جزءاً من الآية. لا يلزم التشكيل ولا دقة الهمزات.');
    return;
  }
  setSearchStatus(res);
  list.replaceChildren(...res.items.map(resultButton));
  list.scrollTop = 0;
  attachMore(list, res);
}

async function openSearch() {
  try {
    if (!el.searchDialog.open) {
      if (typeof el.searchDialog.showModal === 'function') el.searchDialog.showModal();
      else el.searchDialog.setAttribute('open', ''); // متصفح قديم بلا دعم <dialog>
    }
  } catch (err) {
    console.error(err);
    return toast(_('تعذّر فتح نافذة البحث. حدّث الصفحة ثم أعد المحاولة.'));
  }
  $('searchInput').focus();
  if (AyahSearch.isReady()) return renderResults();
  $('searchStatus').textContent = _('جارٍ تجهيز فهرس البحث (يُحمَّل مرة واحدة ثم يُحفظ على جهازك)…');
  try {
    await AyahSearch.load();
    renderResults();
  } catch (err) {
    console.error(err);
    $('searchStatus').textContent = navigator.onLine
      ? _('تعذّر تحميل فهرس البحث. أعد المحاولة بعد قليل.')
      : _('يحتاج البحث إلى اتصال بالإنترنت في أول استخدام فقط.');
  }
}
