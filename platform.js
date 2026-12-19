'use strict';
/* واجهة المنصة: البث المباشر والدروس والمكتبة الصوتية.
   جلب المحتوى في platform-api.js (v4 ثم v3 احتياطاً)، وهنا العرض فقط:
   تحميل هيكلي، رسالة خطأ مع إعادة محاولة، عرض تدريجي «عرض المزيد»، وإلغاء الطلبات القديمة. */
(() => {
  const $ = id => document.getElementById(id);
  const t = (value, vars) => I18n.t(value, vars);
  const audio = PlayerCore.element; // المشغل المركزي المشترك مع صفحة القرآن
  const state = { loaded: new Set(), view: 'quran', recitations: [] };
  const PAGE = 48; // عدد العناصر في كل دفعة عرض
  const pagers = new WeakMap();
  const regions = {}; // منطقة ← AbortController للطلب الجاري (تبديل القسم يلغي القديم)

  const reduceMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const fold = s => (typeof Combobox !== 'undefined' && Combobox.normalize ? Combobox.normalize(s) : String(s).toLowerCase());
  const debounce = (fn, ms) => { let id; return (...a) => { clearTimeout(id); id = setTimeout(() => fn(...a), ms); }; };
  const safeUrl = value => {
    try { const u = new URL(value, location.href); return /^https?:$/.test(u.protocol) ? u.href : ''; } catch { return ''; }
  };

  function begin(region) {
    if (regions[region]) regions[region].abort();
    regions[region] = new AbortController();
    return regions[region];
  }
  const isCurrent = (region, ctl) => regions[region] === ctl;
  function status(message) { $('platformStatus').textContent = message; }

  /* ---------- حالات العرض: تحميل / فراغ / خطأ ---------- */
  function destroyPager(target) {
    const p = pagers.get(target);
    if (p) { p.destroy(); pagers.delete(target); }
  }
  function empty(target, message, retry) {
    destroyPager(target);
    target.replaceChildren();
    const node = document.createElement('p');
    node.className = 'platform-empty';
    node.textContent = message;
    if (retry) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'btn small';
      button.textContent = t('إعادة المحاولة');
      button.addEventListener('click', retry);
      node.append(document.createElement('br'), button);
    }
    target.append(node);
  }
  function loading(target, rows = 6) {
    destroyPager(target);
    target.replaceChildren(...Array.from({ length: rows }, () => {
      const s = document.createElement('div');
      s.className = 'skeleton';
      s.setAttribute('aria-hidden', 'true');
      return s;
    }));
    target.setAttribute('aria-busy', 'true');
  }
  const loaded = target => target.removeAttribute('aria-busy');

  // نمرّر لوحة المحتوى فقط (لا الصفحة) كي لا يتحرك الشريط العلوي
  function reveal(node) {
    const panel = node.closest('.platform-panel');
    if (!panel) return;
    const top = node.getBoundingClientRect().top - panel.getBoundingClientRect().top;
    panel.scrollBy({ top: top - 8, behavior: reduceMotion() ? 'auto' : 'smooth' });
  }

  /* ---------- عرض تدريجي: زر «عرض المزيد» + تحميل تلقائي عند الاقتراب من النهاية ---------- */
  function paged(container, rows, build) {
    destroyPager(container);
    container.replaceChildren();
    container.removeAttribute('aria-busy');
    let shown = 0, observer = null;
    const more = document.createElement('button');
    more.type = 'button';
    more.className = 'btn show-more';
    const step = () => {
      const end = Math.min(rows.length, shown + PAGE);
      const frag = document.createDocumentFragment();
      for (let i = shown; i < end; i++) frag.append(build(rows[i], i));
      more.remove();
      container.append(frag);
      shown = end;
      if (shown < rows.length) {
        more.textContent = t('عرض المزيد ({n} متبقٍ)', { n: I18n.num(rows.length - shown) });
        container.append(more);
        if (observer) { observer.unobserve(more); observer.observe(more); }
      } else if (observer) observer.disconnect();
    };
    more.addEventListener('click', step);
    if (typeof IntersectionObserver !== 'undefined') {
      observer = new IntersectionObserver(entries => { if (entries.some(e => e.isIntersecting)) step(); },
        { root: container.closest('.platform-panel'), rootMargin: '300px 0px' });
    }
    pagers.set(container, { destroy() { if (observer) observer.disconnect(); more.remove(); } });
    step();
  }

  /* ---------- المشغل: مشغل واحد مشترك (المشغل الجانبي) للتلاوة والمنصة ---------- */
  let playToken = 0;
  let nowTitle = '', nowSub = '';
  const quranOwns = () => PlayerCore.owner() !== 'platform';

  // أثناء تشغيل المنصة يعرض المشغل الجانبي مقطعها، وتتحول أزرار السابق/التالي إلى تخطٍّ 10 ثوانٍ،
  // وتُعطَّل الأزرار التي لا معنى لها مع المنصة (التنزيل والحفظ والتكرار)
  function applyNow() {
    const platform = !quranOwns();
    if (platform) {
      $('nowSurah').textContent = nowTitle;
      $('nowReciter').textContent = nowSub;
    }
    ['downloadBtn', 'offlineBtn', 'repeatBtn'].forEach(id => { $(id).disabled = platform; });
    $('stopLiveBtn').hidden = !platform;
    $('prevBtn').setAttribute('aria-label', platform ? t('التأخير 10 ثوانٍ') : t('السورة السابقة'));
    $('nextBtn').setAttribute('aria-label', platform ? t('التقديم 10 ثوانٍ') : t('السورة التالية'));
  }

  // زر الإيقاف للبث المباشر: يوقف المصدر ويعيد الصوت للحالة الفارغة، فيصبح تشغيل التلاوة ممكناً فوراً
  $('stopLiveBtn').addEventListener('click', () => { PlayerCore.release(); status(''); applyNow(); });

  // المشغل الجانبي دائم (الهاتف والحاسوب)؛ مشغل المنصة السفلي أُزيل
  function syncPlayers() {
    document.querySelector('.player').hidden = false;
  }

  function stop() {
    if (!quranOwns()) { audio.pause(); audio.removeAttribute('src'); audio.load(); }
    playToken++;
    applyNow();
    status('');
  }

  function play(url, title, subtitle) {
    const src = safeUrl(url);
    if (!src) { status(t('تعذر تشغيل هذا المقطع. اختر عنصراً آخر.')); return; }
    PlayerCore.claim('platform');
    const token = ++playToken;
    audio.pause();
    audio.removeAttribute('src');
    audio.load();
    audio.src = src;
    nowTitle = title;
    nowSub = subtitle || t('المصدر: MP3Quran');
    applyNow();
    Activity.record({ type: 'platform', title, sub: nowSub });
    audio.play().then(() => { if (token === playToken) status(''); }).catch(error => {
      if (token === playToken && error.name !== 'AbortError') status(t('البث غير متاح أو لا يدعم المتصفح هذا النوع من الصوت.'));
    });
  }

  /* ---------- بطاقات وصفوف ---------- */
  function makeCard(title, description, buttonLabel, action) {
    const article = document.createElement('article');
    article.className = 'media-card';
    const heading = document.createElement('h4');
    heading.textContent = title;
    const detail = document.createElement('p');
    detail.textContent = description || t('المصدر: MP3Quran');
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'btn small';
    button.textContent = buttonLabel;
    button.addEventListener('click', action);
    article.append(heading, detail, button);
    return article;
  }
  function makeRow(title, sub, action, disabled) {
    const row = document.createElement('div');
    row.className = 'media-item';
    const meta = document.createElement('div');
    const strong = document.createElement('strong');
    strong.textContent = title;
    const small = document.createElement('small');
    small.textContent = sub;
    meta.append(strong, small);
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'btn small';
    button.textContent = t('تشغيل');
    button.disabled = !!disabled;
    button.addEventListener('click', action);
    row.append(meta, button);
    return row;
  }

  /* ---------- المحمِّلات ---------- */
  const failMessage = () => t('تعذّر تحميل المحتوى. تحقق من الاتصال ثم أعد المحاولة.');
  const staleNote = stale => status(stale ? t('تعذّر التحديث؛ تُعرض نسخة محفوظة.') : '');

  /* ---------- حالة البث: تُفحص بتحميل بيانات الوسائط فقط، ولا تُعرض مؤكدة قبل الفحص ---------- */
  const STATE = {
    unknown: ['لم يتم التحقق من الحالة', ''],
    checking: ['جارٍ التحقق', 'checking'],
    online: ['متصل ويعمل', 'online'],
    offline: ['غير متاح', 'offline']
  };
  function setStatus(node, state) {
    const [label] = STATE[state];
    node.dataset.state = state;
    node.textContent = t(label);
    node.setAttribute('aria-label', t('حالة البث') + ': ' + t(label));
  }
  // يحمّل بيانات الوسائط في عنصر مستقل (لا يلمس المشغل الرئيسي)، ويعود بنتيجة خلال المهلة
  function probeStream(url) {
    return new Promise(resolve => {
      const probe = new Audio();
      probe.preload = 'metadata';
      let done = false;
      const finish = ok => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        probe.removeAttribute('src');
        probe.load();
        resolve(ok);
      };
      const timer = setTimeout(() => finish(false), 8000);
      probe.addEventListener('loadedmetadata', () => finish(true));
      probe.addEventListener('canplay', () => finish(true));
      probe.addEventListener('error', () => finish(false));
      probe.src = url;
    });
  }
  function stationCard(s) {
    const article = document.createElement('article');
    article.className = 'media-card station';
    const heading = document.createElement('h4');
    heading.textContent = s.name;
    const detail = document.createElement('p');
    detail.textContent = s.note || t('محطة إذاعية');
    const status = document.createElement('p');
    status.className = 'station-status';
    status.setAttribute('role', 'status');
    const dot = document.createElement('span');
    dot.className = 'status-dot';
    dot.setAttribute('aria-hidden', 'true');
    const label = document.createElement('span');
    status.append(dot, label);
    setStatus(status, 'unknown');
    const row = document.createElement('div');
    row.className = 'station-actions';
    const check = document.createElement('button');
    check.type = 'button';
    check.className = 'btn small';
    check.textContent = t('تحقق من الحالة');
    check.addEventListener('click', async () => {
      check.disabled = true;
      setStatus(status, 'checking');
      const ok = await probeStream(s.url);
      setStatus(status, ok ? 'online' : 'offline');
      check.disabled = false;
    });
    const play_ = document.createElement('button');
    play_.type = 'button';
    play_.className = 'btn small';
    play_.textContent = t('استمع الآن');
    play_.addEventListener('click', () => play(s.url, s.name, t('محطة إذاعية')));
    row.append(check, play_);
    article.append(heading, detail, status, row);
    return article;
  }

  async function loadRadios(force) {
    const grid = $('liveGrid'), ctl = begin('live');
    loading(grid);
    try {
      const { data, stale } = await PlatformApi.radios(I18n.lang, { signal: ctl.signal, force });
      if (!isCurrent('live', ctl)) return;
      if (!data.length) return empty(grid, t('لا توجد عناصر متاحة حالياً.'));
      paged(grid, data, s => stationCard(s));
      state.loaded.add('live');
      staleNote(stale);
    } catch (error) {
      if (error.name === 'AbortError') return;
      console.warn('[platform] radios', error);
      if (isCurrent('live', ctl)) empty(grid, failMessage(), () => loadRadios(true));
    }
  }

  const recitationName = r => (r.sub ? `${r.name} — ${r.sub}` : r.name);

  async function loadLibrary(force) {
    const grid = $('libraryGrid'), ctl = begin('library');
    begin('surahs').abort();
    $('librarySurahs').replaceChildren();
    loading(grid);
    try {
      const { data, stale } = await PlatformApi.library(I18n.lang, { signal: ctl.signal, force });
      if (!isCurrent('library', ctl)) return;
      state.recitations = data.map(r => ({ ...r, hay: fold(`${r.name} ${r.sub || ''} ${r.style || ''}`) }));
      if (!data.length) return empty(grid, t('لا توجد عناصر متاحة حالياً.'));
      state.loaded.add('library');
      renderLibrary();
      staleNote(stale);
    } catch (error) {
      if (error.name === 'AbortError') return;
      console.warn('[platform] library', error);
      if (isCurrent('library', ctl)) empty(grid, failMessage(), () => loadLibrary(true));
    }
  }

  function renderLibrary() {
    const grid = $('libraryGrid');
    const words = fold($('librarySearch').value).split(/\s+/).filter(Boolean);
    const rows = state.recitations.filter(r => words.every(w => r.hay.includes(w)));
    if (!rows.length) { empty(grid, t('لا توجد عناصر متاحة حالياً.')); status(''); return; }
    paged(grid, rows, r => makeCard(recitationName(r), r.style || t('تلاوة'), t('عرض المحتوى'), () => loadSurahs(r)));
    if (words.length) status(t('{n} نتيجة', { n: I18n.num(rows.length) }));
  }

  async function loadSurahs(recitation) {
    const box = $('librarySurahs'), ctl = begin('surahs');
    loading(box, 4);
    reveal(box);
    try {
      const { data } = await PlatformApi.surahs(recitation, I18n.lang, { signal: ctl.signal });
      if (!isCurrent('surahs', ctl)) return;
      if (!data.length) return empty(box, t('لا توجد عناصر متاحة حالياً.'));
      paged(box, data, (item, index) => {
        const number = item.num || index + 1;
        const title = item.title || t('السورة') + ' ' + number;
        return makeRow(title, recitationName(recitation), () => play(item.url, title, recitationName(recitation)), !safeUrl(item.url));
      });
      reveal(box);
    } catch (error) {
      if (error.name === 'AbortError') return;
      console.warn('[platform] surahs', error);
      if (isCurrent('surahs', ctl)) empty(box, failMessage(), () => loadSurahs(recitation));
    }
  }

  /* ---------- السجل: أحداث حقيقية مخزّنة على الجهاز فقط ---------- */
  function renderRecords() {
    const s = Activity.stats();
    $('recStats').replaceChildren(...[
      [s.quranPlays, t('مرات تشغيل التلاوات')], [s.surahs, t('السور المختلفة')],
      [s.reciters, t('القرّاء المختلفون')], [s.platformPlays, t('تشغيل البث والمقاطع')]
    ].map(([n, label]) => {
      const box = document.createElement('div');
      box.className = 'stat';
      const num = document.createElement('strong');
      num.textContent = String(n); // أرقام غربية (0، 1، 2) في الإحصاءات
      const small = document.createElement('small');
      small.textContent = label;
      box.append(num, small);
      return box;
    }));
    const list = $('recList');
    const rows = Activity.list();
    if (!rows.length) return empty(list, t('لا يوجد نشاط مسجل بعد.'));
    list.replaceChildren(...rows.map((e, i) => {
      const row = document.createElement('div');
      row.className = 'media-item';
      const meta = document.createElement('div');
      const strong = document.createElement('strong');
      strong.textContent = e.title;
      const small = document.createElement('small');
      small.textContent = [e.type === 'quran' ? t('تلاوة') : t('بث ومقاطع'), e.sub, new Date(e.t).toLocaleString(I18n.info.locale)].filter(Boolean).join(I18n.sep);
      meta.append(strong, small);
      const del = document.createElement('button');
      del.type = 'button';
      del.className = 'btn small';
      del.textContent = t('حذف');
      del.addEventListener('click', () => { Activity.remove(i); renderRecords(); });
      row.append(meta, del);
      return row;
    }));
  }
  $('recClear').addEventListener('click', () => { if (confirm(t('مسح كل سجل النشاط؟'))) { Activity.clear(); renderRecords(); } });

  /* ---------- الكتب: فهرس محلي يعرض الأقسام، والكتاب يُفتح من مجلد Google Drive ---------- */
  let booksLoaded = false;
  async function loadBooks() {
    const box = $('booksBox');
    if (booksLoaded) return;
    loading(box, 3);
    try {
      const res = await fetch('library-index.json', { cache: 'no-cache' });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const index = await res.json();
      renderBooks(index);
      booksLoaded = true;
    } catch (error) {
      console.warn('[platform] books', error);
      empty(box, failMessage(), loadBooks);
    }
  }
  function renderBooks(index) {
    const box = $('booksBox');
    const frag = document.createDocumentFragment();
    const note = document.createElement('p');
    note.className = 'platform-empty';
    note.textContent = t('الكتب معروضة من مجلد Google Drive، ويُضاف رابط كل كتاب عند فهرسته.');
    frag.append(note);
    const folder = safeUrl(index.source && index.source.drive);
    index.categories.forEach(cat => {
      const h = document.createElement('h4');
      h.className = 'books-cat';
      h.textContent = cat.name;
      frag.append(h);
      cat.books.forEach(book => {
        const row = document.createElement('div');
        row.className = 'media-item';
        const meta = document.createElement('div');
        const strong = document.createElement('strong');
        strong.textContent = book.title;
        const small = document.createElement('small');
        small.textContent = book.author || t('المؤلف غير مذكور');
        meta.append(strong, small);
        const link = document.createElement('a');
        link.className = 'btn small';
        link.textContent = t('فتح في Google Drive');
        link.href = folder || '#';
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        row.append(meta, link);
        frag.append(row);
      });
    });
    box.replaceChildren(frag);
    box.removeAttribute('aria-busy');
  }
  function setLibMode(mode) {
    const books = mode === 'books';
    $('librarySearch').hidden = books;
    $('libraryGrid').hidden = books;
    $('librarySurahs').hidden = books;
    $('booksBox').hidden = !books;
    document.querySelectorAll('[data-libmode]').forEach(b => {
      const on = b.dataset.libmode === mode;
      b.classList.toggle('active', on);
      b.setAttribute('aria-selected', String(on));
    });
    if (books) loadBooks();
  }
  document.querySelectorAll('[data-libmode]').forEach(b => b.addEventListener('click', () => setLibMode(b.dataset.libmode)));

  const loaders = { live: loadRadios, library: loadLibrary };

  function showView(view) {
    state.view = view;
    const quran = view === 'quran';
    // تبديل الصفحة لا يوقف الصوت؛ المشغل العام يبقى متاحاً.
    $('reader').hidden = !quran;
    $('platformView').hidden = quran;
    syncPlayers();
    document.querySelectorAll('.platform-tab').forEach(button => {
      const active = button.dataset.view === view;
      button.classList.toggle('active', active);
      if (active) button.setAttribute('aria-current', 'page');
      else button.removeAttribute('aria-current');
    });
    document.querySelectorAll('.drawer-item').forEach(item => {
      if (item.dataset.go === view) item.setAttribute('aria-current', 'page');
      else item.removeAttribute('aria-current');
    });
    document.querySelectorAll('[data-platform-panel]').forEach(panel => {
      panel.hidden = panel.dataset.platformPanel !== view;
    });
    const headings = { live: 'محطات البث المباشر', tafsir: 'تفسير القرآن الكريم', stories: 'قصص الأنبياء', lessons: 'الدروس', library: 'المكتبة الصوتية', records: 'السجل' };
    if (!quran) $('platformHeading').textContent = t(headings[view]);
    // يُعدّ القسم محمّلاً بعد نجاح الجلب فقط، فيُعاد المحاولة عند العودة إليه إن فشل
    if (!quran && !state.loaded.has(view) && loaders[view]) loaders[view]();
    if (view === 'records') renderRecords();
  }

  /* ---------- قائمة الهاتف الجانبية: تحل محل شريط التبويبات على الشاشات الصغيرة ---------- */
  const drawer = $('drawer'), drawerOverlay = $('drawerOverlay'), menuBtn = $('menuBtn');
  function openDrawer() {
    drawer.classList.add('open');
    drawerOverlay.classList.add('open');
    menuBtn.setAttribute('aria-expanded', 'true');
    $('drawerClose').focus();
  }
  function closeDrawer(restoreFocus = true) {
    if (!drawer.classList.contains('open')) return;
    drawer.classList.remove('open');
    drawerOverlay.classList.remove('open');
    menuBtn.setAttribute('aria-expanded', 'false');
    if (restoreFocus) menuBtn.focus();
  }
  menuBtn.addEventListener('click', openDrawer);
  $('drawerClose').addEventListener('click', () => closeDrawer());
  drawerOverlay.addEventListener('click', () => closeDrawer(false));
  document.querySelectorAll('.drawer-item').forEach(item => item.addEventListener('click', () => {
    const view = item.dataset.go;
    const tab = document.querySelector(`.platform-nav button[data-view="${view}"]`);
    if (tab) tab.click(); // نفس مسار شريط التبويبات (showView)
    closeDrawer(false);
  }));
  document.addEventListener('keydown', event => { if (event.key === 'Escape') closeDrawer(); });
  document.querySelectorAll('.platform-tab').forEach(button => button.addEventListener('click', () => showView(button.dataset.view)));
  document.querySelectorAll('[data-reload]').forEach(button => button.addEventListener('click', () => {
    const view = button.dataset.reload;
    state.loaded.delete(view);
    if (loaders[view]) loaders[view](true);
  }));
  $('librarySearch').addEventListener('input', debounce(renderLibrary, 180));
  audio.addEventListener('playing', () => { if (!quranOwns()) status(''); });
  audio.addEventListener('error', () => { if (!quranOwns() && audio.getAttribute('src')) status(t('البث غير متاح أو لا يدعم المتصفح هذا النوع من الصوت.')); });
  I18n.onChange(() => {
    I18n.applyStatic($('platformView'));
    state.loaded.clear(); // الجلب مخزَّن لكل لغة: لا تكلفة شبكة إن سبق جلب هذه اللغة
    if (state.view !== 'quran') showView(state.view);
  });
  // عودة الاتصال: نعيد محاولة القسم المفتوح إن كان فاشلاً
  addEventListener('online', () => {
    if (state.view !== 'quran' && !state.loaded.has(state.view) && loaders[state.view]) loaders[state.view](true);
  });
  // عند استلام الصوت من التلاوة نُعيد ضبط المنصة؛ وعند استلامه من المنصة يُعاد منصة المسلم للتلاوة
  PlayerCore.onRelease(prev => { if (prev === 'platform') stop(); });
  window.QuranPlatform = { showView, stop };
})();
