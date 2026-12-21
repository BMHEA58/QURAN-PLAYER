'use strict';
/* واجهة المنصة: البث المباشر والدروس والمكتبة الصوتية.
   جلب المحتوى في platform-api.js (v4 ثم v3 احتياطاً)، وهنا العرض فقط:
   تحميل هيكلي، رسالة خطأ مع إعادة محاولة، عرض تدريجي «عرض المزيد»، وإلغاء الطلبات القديمة. */
(() => {
  const $ = id => document.getElementById(id);
  const t = (value, vars) => I18n.t(value, vars);
  const audio = PlayerCore.element; // المشغل المركزي المشترك مع صفحة القرآن
  const player = document.querySelector('.player');
  const state = { loaded: new Set(), view: 'quran', recitations: [], radios: [] };
  const PAGE = 48; // عدد العناصر في كل دفعة عرض
  const pagers = new WeakMap();
  const regions = {}; // منطقة ← AbortController للطلب الجاري (تبديل القسم يلغي القديم)
  let radioObserver = null;
  const radioQueue = [];
  let activeRadioChecks = 0;

  const reduceMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const fold = s => (typeof Combobox !== 'undefined' && Combobox.normalize ? Combobox.normalize(s) : String(s).toLowerCase());
  const debounce = (fn, ms) => { let id; return (...a) => { clearTimeout(id); id = setTimeout(() => fn(...a), ms); }; };
  const safeUrl = value => {
    try { const u = new URL(value, location.href); return /^https?:$/.test(u.protocol) ? u.href : ''; } catch { return ''; }
  };

  function createFavoriteTools() {
    const heading = $('platformHeading');
    if (!heading) return null;
    const tools = document.createElement('div');
    tools.className = 'favorites-transfer';
    tools.hidden = true;
    function makeButton(text, label) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'btn small';
      button.textContent = text;
      button.dataset.i18n = '';
      button.setAttribute('data-i18n-attr', 'aria-label,title');
      button.setAttribute('aria-label', label);
      button.title = label;
      return button;
    }
    const exportButton = makeButton('تصدير', 'تصدير المفضلة');
    const importButton = makeButton('استيراد', 'استيراد المفضلة');
    const fileInput = document.createElement('input');
    fileInput.type = 'file';
    fileInput.accept = '.json,application/json';
    fileInput.hidden = true;
    tools.append(exportButton, importButton, fileInput);
    const titleRow = document.createElement('div');
    titleRow.className = 'platform-heading-title-row';
    heading.parentNode.insertBefore(titleRow, heading);
    titleRow.append(heading, tools);
    exportButton.addEventListener('click', () => {
      let url = '';
      try {
        const data = Favorites.exportData();
        const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
        url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = 'muslim-platform-favorites.json';
        document.body.append(link);
        try { link.click(); } finally { link.remove(); }
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        const count = Object.values(data.favorites).reduce((sum, items) => sum + items.length, 0);
        toast(t('اكتمل تصدير المفضلة: {n}.', { n: I18n.num(count) }));
      } catch (error) {
        if (url) URL.revokeObjectURL(url);
        toast(t('تعذّر تصدير المفضلة.'));
        console.error('[qp] favorite export failed', error);
      }
    });
    importButton.addEventListener('click', () => fileInput.click());
    fileInput.addEventListener('change', async () => {
      const file = fileInput.files && fileInput.files[0];
      if (!file) return;
      try {
        const data = JSON.parse(await file.text());
        const result = Favorites.importData(data);
        renderFavorites();
        document.dispatchEvent(new CustomEvent('qp:favorites-changed'));
        toast(t('إضافة جديدة: {added}؛ تكرارات متجاوزة: {duplicates}.', {
          added: I18n.num(result.added), duplicates: I18n.num(result.duplicates)
        }));
      } catch (error) {
        const messages = {
          format: 'ملف المفضلة غير صالح أو غير مدعوم.',
          items: 'يحتوي ملف المفضلة على بيانات غير صالحة.',
          limit: 'تجاوز الاستيراد حد {n} عنصراً لكل قسم؛ لم تُحفظ أي تغييرات.',
          storage: 'تعذّر حفظ المفضلة على هذا الجهاز.',
          read: 'تعذّرت قراءة ملف المفضلة.'
        };
        const code = error instanceof SyntaxError ? 'format' : error.code || 'read';
        const message = messages[code] || messages.read;
        toast(t(message, code === 'limit' ? { n: I18n.num(200) } : undefined));
        console.error('[qp] favorite import failed', error);
      } finally {
        fileInput.value = '';
      }
    });
    return tools;
  }
  const favoriteTools = createFavoriteTools();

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
    player.dataset.source = platform ? 'platform' : 'quran';
    if (platform) {
      $('nowReciter').textContent = nowTitle;
      $('nowSurah').textContent = nowSub;
      $('nowRiwaya').textContent = t('البث المباشر');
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
    const hasActivePlayer = state.view !== 'home'
      ? true
      : !!PlayerCore.owner() || !!PlayerCore.takeNavigation();
    player.hidden = state.view === 'home' && !hasActivePlayer;
    document.body.classList.toggle('home-player-active', state.view === 'home' && hasActivePlayer);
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
    Activity.record({ type: 'platform', title, sub: nowSub, ref: src }); // المصدر يُحفظ لإعادة الاستماع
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
    node.setAttribute('aria-label', t('حالة البث') + ': ' + t(label));
    node.title = t(label);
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
  function drainRadioChecks() {
    while (activeRadioChecks < 3 && radioQueue.length) {
      const { node, url } = radioQueue.shift();
      if (!node.isConnected) continue;
      activeRadioChecks++;
      setStatus(node, 'checking');
      probeStream(url).then(ok => {
        if (node.isConnected) setStatus(node, ok ? 'online' : 'offline');
      }).finally(() => {
        activeRadioChecks--;
        drainRadioChecks();
      });
    }
  }
  function queueRadioCheck(node, url) {
    radioQueue.push({ node, url });
    drainRadioChecks();
  }
  function resetRadioChecks() {
    if (radioObserver) radioObserver.disconnect();
    radioObserver = null;
    radioQueue.length = 0;
  }
  function watchRadioStatus(node, url) {
    if (typeof IntersectionObserver === 'undefined') {
      setTimeout(() => queueRadioCheck(node, url), 0);
      return;
    }
    if (!radioObserver) {
      const observer = new IntersectionObserver(entries => {
        entries.forEach(entry => {
          if (!entry.isIntersecting) return;
          observer.unobserve(entry.target);
          queueRadioCheck(entry.target, entry.target.dataset.streamUrl);
        });
      }, { root: $('livePanel'), rootMargin: '100px' });
      radioObserver = observer;
    }
    node.dataset.streamUrl = url;
    radioObserver.observe(node);
  }
  function stationRow(s) {
    const article = document.createElement('article');
    article.className = 'media-item station-row';
    const info = document.createElement('div');
    info.className = 'station-info';
    const status = document.createElement('p');
    status.className = 'station-status';
    status.setAttribute('role', 'status');
    status.setAttribute('aria-live', 'polite');
    const dot = document.createElement('span');
    dot.className = 'status-dot';
    dot.setAttribute('aria-hidden', 'true');
    status.append(dot);
    setStatus(status, 'unknown');
    const heading = document.createElement('strong');
    heading.textContent = s.name;
    info.append(status, heading);
    watchRadioStatus(status, s.url);
    const row = document.createElement('div');
    row.className = 'station-actions';
    const iconButton = (iconName, label) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'icon-btn';
      button.setAttribute('aria-label', t(label));
      button.title = t(label);
      const icon = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      icon.classList.add('ico');
      icon.setAttribute('aria-hidden', 'true');
      const use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
      use.setAttribute('href', iconName);
      icon.append(use);
      button.append(icon);
      return button;
    };
    const play_ = iconButton('#i-play', 'استمع الآن');
    play_.addEventListener('click', () => play(s.url, s.name, t('محطة إذاعية')));
    const favorite = iconButton('#i-star', 'أضف إلى المفضلة');
    const updateFavorite = () => {
      const saved = Favorites.hasRadio(s.url);
      const label = t(saved ? 'إزالة من المفضلة' : 'أضف إلى المفضلة');
      favorite.setAttribute('aria-label', label);
      favorite.title = label;
      favorite.setAttribute('aria-pressed', String(saved));
    };
    favorite.addEventListener('click', () => {
      Favorites.toggleRadio(s);
      updateFavorite();
      document.dispatchEvent(new CustomEvent('qp:favorites-changed'));
    });
    updateFavorite();
    row.append(play_, favorite);
    article.append(info, row);
    return article;
  }

  function renderRadioList() {
    const grid = $('liveGrid');
    const query = fold($('radioSearch').value.trim());
    const rows = state.radios.filter(s => !query || fold(`${s.name} ${s.note || ''}`).includes(query));
    resetRadioChecks();
    if (!rows.length) {
      return empty(grid, state.radios.length ? t('لا توجد محطات تطابق البحث.') : t('لا توجد عناصر متاحة حالياً.'));
    }
    paged(grid, rows, s => stationRow(s));
  }

  async function loadRadios(force) {
    const grid = $('liveGrid'), ctl = begin('live');
    resetRadioChecks();
    loading(grid);
    try {
      const { data, stale } = await PlatformApi.radios(I18n.lang, { signal: ctl.signal, force });
      if (!isCurrent('live', ctl)) return;
      state.radios = data;
      if (!data.length) return empty(grid, t('لا توجد عناصر متاحة حالياً.'));
      renderRadioList();
      state.loaded.add('live');
      staleNote(stale);
    } catch (error) {
      if (error.name === 'AbortError') return;
      console.warn('[platform] radios', error);
      if (isCurrent('live', ctl)) empty(grid, failMessage(), () => loadRadios(true));
    }
  }


  /* ---------- السجل: أحداث حقيقية مخزّنة على الجهاز فقط ---------- */

  /* ---------- الرئيسية والتنقل ---------- */
  const pagePaths = {
    home: '',
    quran: '#view=quran',
    live: '#view=live',
    tafsir: '#view=tafsir',
    stories: '#view=stories',
    lessons: '#view=lessons',
    library: '#view=library',
    favorites: '#view=favorites'
  };
  const pageTitles = {
    home: 'منصة المسلم',
    quran: 'القرآن الكريم',
    live: 'البث المباشر',
    tafsir: 'تفسير القرآن الكريم',
    stories: 'قصص الأنبياء',
    lessons: 'الدروس',
    library: 'سجل المكتبة الصوتية',
    favorites: 'المفضلة'
  };
  function pageTitle() {
    const label = t(pageTitles[state.view] || pageTitles.home);
    return state.view === 'home' ? label : `${label} — ${t('منصة المسلم')}`;
  }
  function locationView() {
    const requested = new URLSearchParams(location.hash.slice(1)).get('view');
    return Object.prototype.hasOwnProperty.call(pagePaths, requested) ? requested : 'home';
  }
  function syncViewFromLocation() {
    const view = locationView();
    if (view !== state.view) showView(view);
  }
  addEventListener('popstate', syncViewFromLocation);
  addEventListener('hashchange', syncViewFromLocation);

  function goTo(view) {
    const route = pagePaths[view];
    if (route !== undefined) {
      PlayerCore.saveNavigation(PlayerCore.owner() === 'platform' ? { title: nowTitle, sub: nowSub } : {});
      const target = route || `${location.pathname}${location.search}`;
      if (location.hash !== route) history.pushState({ view }, '', target);
      showView(view);
    }
  }
  document.querySelectorAll('[data-go]').forEach(el => {
    if (el.closest('.drawer')) return; // القائمة الجانبية لها معالجها الخاص
    el.addEventListener('click', () => goTo(el.dataset.go));
  });

  /* ---------- سجل المكتبة الصوتية: ما استُمع إليه في كل الصفحات مع إعادة التشغيل ---------- */
  /* ---------- سجل المكتبة الصوتية: الاستماع، الإذاعة، الفيديو ---------- */
  let logTab = 'listen';
  function renderLibraryLog() {
    document.querySelectorAll('[data-logtab]').forEach(b => {
      const on = b.dataset.logtab === logTab;
      b.classList.toggle('active', on);
      b.setAttribute('aria-selected', String(on));
    });
    const box = $('historyBox');
    if (logTab === 'video') return empty(box, t('لا توجد تسجيلات فيديو بعد.'));
    const kind = logTab === 'radio' ? 'platform' : 'quran';
    const rows = Activity.list().filter(e => e.type === kind);
    if (!rows.length) return empty(box, t(logTab === 'radio' ? 'لا توجد إذاعات مسجلة بعد.' : 'لا يوجد نشاط مسجل بعد.'));
    box.replaceChildren(...rows.slice(0, 100).map(e => {
      const row = document.createElement('div');
      row.className = 'media-item';
      const meta = document.createElement('div');
      const strong = document.createElement('strong');
      strong.textContent = e.title || t('تلاوة');
      const small = document.createElement('small');
      small.textContent = [e.type === 'quran' ? t('تلاوة') : t('بث ومقاطع'), e.sub, new Date(e.t).toLocaleString(I18n.info.locale + '-u-nu-latn')].filter(Boolean).join(I18n.sep);
      meta.append(strong, small);
      const again = document.createElement('button');
      again.type = 'button';
      again.className = 'btn small';
      again.textContent = t('إعادة الاستماع');
      again.addEventListener('click', () => {
        if (e.type === 'platform') return play(e.ref, e.title, e.sub);
        document.dispatchEvent(new CustomEvent('qp:replay', { detail: { sub: e.sub, ref: e.ref } }));
        showView('quran');
      });
      row.append(meta, again);
      return row;
    }));
    box.removeAttribute('aria-busy');
  }
  document.querySelectorAll('[data-logtab]').forEach(b => b.addEventListener('click', () => { logTab = b.dataset.logtab; renderLibraryLog(); }));

  /* ---------- المفضلة: تلاوات وقراء ومحطات ---------- */
  function favRow(titleText, subText) {
    const row = document.createElement('div');
    row.className = 'media-item';
    const meta = document.createElement('div');
    const strong = document.createElement('strong');
    strong.textContent = titleText;
    meta.append(strong);
    if (subText) { const small = document.createElement('small'); small.textContent = subText; meta.append(small); }
    row.append(meta);
    return row;
  }
  function favButton(label, action) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'btn small';
    b.textContent = label;
    b.addEventListener('click', action);
    return b;
  }
  function appendFavoriteActions(row, ...buttons) {
    row.classList.add('favorite-row');
    const actions = document.createElement('div');
    actions.className = 'media-item-actions';
    actions.append(...buttons);
    row.append(actions);
  }
  function renderFavorites() {
    const surahs = $('favSurahs'), reciters = $('favReciters'), radios = $('favRadios');
    const sRows = Favorites.listSurahs();
    if (!sRows.length) empty(surahs, t('لا توجد تلاوات مفضلة بعد.'));
    else surahs.replaceChildren(...sRows.map(f => {
      const row = favRow(f.title, f.reciter);
      appendFavoriteActions(row,
        favButton(t('تشغيل'), () => { document.dispatchEvent(new CustomEvent('qp:play-favorite', { detail: { server: f.server, id: f.id } })); showView('quran'); }),
        favButton(t('إزالة من المفضلة'), () => { Favorites.toggleSurah(f); renderFavorites(); document.dispatchEvent(new CustomEvent('qp:favorites-changed')); }));
      return row;
    }));
    const rRows = Favorites.listReciters();
    if (!rRows.length) empty(reciters, t('لا يوجد قراء مفضلون بعد.'));
    else reciters.replaceChildren(...rRows.map(f => {
      const row = favRow(f.name, '');
      appendFavoriteActions(row,
        favButton(t('اختيار'), () => { document.dispatchEvent(new CustomEvent('qp:select-reciter', { detail: { server: f.server } })); showView('quran'); }),
        favButton(t('إزالة من المفضلة'), () => { Favorites.toggleReciter(f); renderFavorites(); document.dispatchEvent(new CustomEvent('qp:favorites-changed')); }));
      return row;
    }));
    const radioRows = Favorites.listRadios();
    if (!radioRows.length) empty(radios, t('لا توجد محطات مفضلة بعد.'));
    else radios.replaceChildren(...radioRows.map(f => {
      const row = favRow(f.name, f.note || t('محطة إذاعية'));
      appendFavoriteActions(row,
        favButton(t('استمع الآن'), () => play(f.url, f.name, t('محطة إذاعية'))),
        favButton(t('إزالة من المفضلة'), () => { Favorites.toggleRadio(f); renderFavorites(); document.dispatchEvent(new CustomEvent('qp:favorites-changed')); }));
      return row;
    }));
  }

  let favoriteTab = 'surahs';
  function setFavoriteTab(tab) {
    favoriteTab = tab;
    document.querySelectorAll('[data-favtab]').forEach(button => {
      const active = button.dataset.favtab === tab;
      button.classList.toggle('active', active);
      button.setAttribute('aria-selected', String(active));
    });
    document.querySelectorAll('[data-favpanel]').forEach(panel => {
      panel.hidden = panel.dataset.favpanel !== tab;
    });
  }
  document.querySelectorAll('[data-favtab]').forEach(button => {
    button.addEventListener('click', () => setFavoriteTab(button.dataset.favtab));
  });
  setFavoriteTab(favoriteTab);

  const loaders = { live: loadRadios };

  function showView(view) {
    state.view = view;
    document.body.dataset.page = view;
    const quran = view === 'quran';
    player.dataset.view = view;
    $('searchBtn').hidden = !quran;
    $('liveReload').hidden = view !== 'live';
    if (favoriteTools) favoriteTools.hidden = view !== 'favorites';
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
    const headings = { home: 'الرئيسية', live: 'محطات البث المباشر', tafsir: 'تفسير القرآن الكريم', stories: 'قصص الأنبياء', lessons: 'الدروس', library: 'سجل المكتبة الصوتية', favorites: 'المفضلة' };
    if (!quran) $('platformHeading').textContent = t(headings[view]);
    document.title = pageTitle();
    const pageHead = document.querySelector('.platform-heading');
    if (pageHead) {
      pageHead.hidden = view === 'home'; // الرئيسية لها تعريفها الخاص
      pageHead.classList.toggle('favorites-active', view === 'favorites');
    }
    // يُعدّ القسم محمّلاً بعد نجاح الجلب فقط، فيُعاد المحاولة عند العودة إليه إن فشل
    if (!quran && !state.loaded.has(view) && loaders[view]) loaders[view]();
    if (view === 'library') renderLibraryLog();
    if (view === 'favorites') renderFavorites();
    document.querySelectorAll('.drawer-item').forEach(item => item.toggleAttribute('data-current', item.dataset.go === view));
  }

  /* ---------- قائمة الهاتف الجانبية: تحل محل شريط التبويبات على الشاشات الصغيرة ---------- */
  const drawer = $('drawer'), drawerOverlay = $('drawerOverlay'), menuBtn = $('menuBtn');
  const topbar = document.querySelector('.topbar');
  const desktopDrawer = () => window.matchMedia('(min-width:700px)').matches;
  function syncDrawerTop() {
    if (topbar) document.documentElement.style.setProperty('--topbar-h', `${topbar.getBoundingClientRect().height}px`);
  }
  syncDrawerTop();
  if ('ResizeObserver' in window && topbar) {
    new ResizeObserver(syncDrawerTop).observe(topbar);
  } else {
    window.addEventListener('resize', syncDrawerTop);
  }
  function openDrawer() {
    if (desktopDrawer()) return;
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
    goTo(view);
    closeDrawer(false);
  }));
  document.addEventListener('keydown', event => { if (event.key === 'Escape') closeDrawer(); });
  document.querySelectorAll('.platform-tab').forEach(button => button.addEventListener('click', () => goTo(button.dataset.view)));
  document.querySelectorAll('[data-reload]').forEach(button => button.addEventListener('click', () => {
    const view = button.dataset.reload;
    state.loaded.delete(view);
    if (loaders[view]) loaders[view](true);
  }));
  $('radioSearch').addEventListener('input', debounce(renderRadioList, 120));
  const syncQuranAvatar = () => player.classList.toggle('quran-playing', !audio.paused && PlayerCore.owner() === 'quran');
  audio.addEventListener('play', syncQuranAvatar);
  audio.addEventListener('pause', syncQuranAvatar);
  audio.addEventListener('ended', syncQuranAvatar);
  audio.addEventListener('emptied', syncQuranAvatar);
  syncQuranAvatar();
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
  window.QuranPlatform = { showView, stop, pageTitle };
  const initialView = locationView();
  history.replaceState({ view: initialView }, '', location.href);
  showView(initialView);
  const navigation = PlayerCore.takeNavigation();
  if (navigation && PlayerCore.restoreNavigation()) {
    if (navigation.owner === 'platform') {
      nowTitle = navigation.title || '';
      nowSub = navigation.sub || '';
      applyNow();
    }
    syncPlayers();
  }
  addEventListener('pagehide', () => {
    PlayerCore.saveNavigation(PlayerCore.owner() === 'platform' ? { title: nowTitle, sub: nowSub } : {});
  });
  document.addEventListener('qp:player-restored', syncPlayers);
})();
