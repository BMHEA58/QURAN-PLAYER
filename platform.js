'use strict';
(() => {
  const API = 'https://api.mp3quran.net/v4';
  const $ = id => document.getElementById(id);
  const t = value => I18n.t(value);
  const audio = $('platformAudio');
  const state = { loaded: new Set(), view: 'quran', recitations: [] };
  const list = payload => {
    const value = payload && payload.data !== undefined ? payload.data : payload;
    if (Array.isArray(value)) return value;
    if (value && Array.isArray(value.items)) return value.items;
    if (value && Array.isArray(value.radios)) return value.radios;
    return [];
  };
  async function get(path) {
    const response = await fetch(API + path, { headers: { 'Accept-Language': I18n.lang } });
    if (!response.ok) throw new Error('HTTP ' + response.status);
    const payload = await response.json();
    if (payload.error) throw new Error(payload.error.message || 'API error');
    return payload;
  }
  const safeUrl = value => {
    try { const url = new URL(value); return /^https?:$/.test(url.protocol) ? url.href : ''; }
    catch { return ''; }
  };
  const urlOf = item => item.stream_url || item.url || item.audio_url ||
    (item.files && item.files.original && item.files.original.url) || '';
  const nameOf = (item, fallback) => item.title || item.name || item.name_ar || item.code || fallback;
  function status(message) { $('platformStatus').textContent = message; }
  function empty(target, message) {
    target.replaceChildren();
    const node = document.createElement('p');
    node.className = 'platform-empty';
    node.textContent = message;
    target.append(node);
  }
  let playToken = 0;
  const quranAudio = () => window.QuranPlayerAudio;
  const fmt = value => {
    if (!Number.isFinite(value) || value < 0) return '0:00';
    const seconds = Math.floor(value), hours = Math.floor(seconds / 3600), minutes = Math.floor(seconds % 3600 / 60);
    const rest = String(seconds % 60).padStart(2, '0');
    return hours ? hours + ':' + String(minutes).padStart(2, '0') + ':' + rest : minutes + ':' + rest;
  };
  function updateTransport() {
    const active = !audio.paused, duration = audio.duration, seek = $('platformSeekBar');
    $('platformPlayIcon').setAttribute('href', active ? '#i-pause' : '#i-play');
    $('platformPlayBtn').setAttribute('aria-label', active ? t('إيقاف مؤقت') : t('تشغيل'));
    $('platformPlayBtn').setAttribute('title', active ? t('إيقاف مؤقت') : t('تشغيل'));
    seek.disabled = !Number.isFinite(duration) || duration <= 0;
    if (!seek.matches(':active') && Number.isFinite(duration) && duration > 0) seek.value = String(Math.round(audio.currentTime / duration * 1000));
    $('platformTCur').textContent = fmt(audio.currentTime);
    $('platformTDur').textContent = Number.isFinite(duration) ? fmt(duration) : (audio.src ? 'LIVE' : '0:00');
  }
  function stop() {
    playToken++;
    audio.pause();
    audio.removeAttribute('src');
    audio.load();
    $('platformSeekBar').value = '0';
    $('platformSeekBar').disabled = true;
    $('platformTCur').textContent = '0:00';
    $('platformTDur').textContent = '0:00';
    $('platformPlayer').hidden = true;
    $('mediaTitle').textContent = t('لم يتم اختيار مقطع صوتي');
    $('mediaDescription').textContent = t('اختر محطة أو درساً أو حلقة أو تلاوة');
    updateTransport();
    status('');
  }
  function play(url, title, subtitle) {
    const src = safeUrl(url);
    if (!src) { status(t('تعذر تشغيل هذا المقطع. اختر عنصراً آخر.')); return; }
    quranAudio()?.pause();
    const token = ++playToken;
    audio.pause();
    audio.removeAttribute('src');
    audio.load();
    audio.src = src;
    $('platformPlayer').hidden = false;
    $('mediaTitle').textContent = title;
    $('mediaDescription').textContent = subtitle || t('المصدر: MP3Quran');
    $('platformSeekBar').value = '0';
    $('platformTCur').textContent = '0:00';
    $('platformTDur').textContent = '0:00';
    audio.load();
    updateTransport();
    audio.play().then(() => { if (token === playToken) status(''); }).catch(error => {
      if (token === playToken && error.name !== 'AbortError') status(t('البث غير متاح أو لا يدعم المتصفح هذا النوع من الصوت.'));
    });
  }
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
  async function loadRadios() {
    const grid = $('liveGrid');
    empty(grid, t('جارٍ تحميل المحتوى الصوتي…'));
    try {
      const data = list(await get('/radios?all=true&locale=' + encodeURIComponent(I18n.lang)));
      grid.replaceChildren();
      const stations = data.filter(item => safeUrl(urlOf(item)));
      if (!stations.length) return empty(grid, t('لا توجد عناصر متاحة حالياً.'));
      stations.forEach(item => {
        const name = nameOf(item, t('محطة إذاعية'));
        grid.append(makeCard(name, item.description || t('محطة إذاعية'), t('استمع الآن'),
          () => play(urlOf(item), name, t('محطة إذاعية'))));
      });
    } catch (error) {
      console.warn('[platform] radios', error);
      empty(grid, t('تعذّر تحميل المحتوى. تحقق من الاتصال ثم أعد المحاولة.'));
    }
  }
  async function loadSeries(view) {
    const lessons = view === 'lessons';
    const grid = $(lessons ? 'lessonsGrid' : 'episodesGrid');
    const itemsBox = $(lessons ? 'lessonItems' : 'episodeItems');
    empty(grid, t('جارٍ تحميل المحتوى الصوتي…'));
    itemsBox.replaceChildren();
    try {
      const kind = lessons ? 'quran' : 'podcast';
      const data = list(await get('/tafsirs?all=true&language=' + encodeURIComponent(I18n.lang) + '&kind=' + kind));
      if (!data.length) return empty(grid, t('لا توجد عناصر متاحة حالياً.'));
      data.forEach(series => {
        const id = series.id || series.code;
        const name = nameOf(series, lessons ? t('درس صوتي') : t('حلقة صوتية'));
        grid.append(makeCard(name, series.description || series.author || t('المصدر: MP3Quran'),
          t('عرض المحتوى'), () => loadItems(id, series, view)));
      });
    } catch (error) {
      console.warn('[platform] series', error);
      empty(grid, t('تعذّر تحميل المحتوى. تحقق من الاتصال ثم أعد المحاولة.'));
    }
  }
  async function loadItems(id, series, view) {
    const box = $(view === 'lessons' ? 'lessonItems' : 'episodeItems');
    empty(box, t('جارٍ تحميل عناصر السلسلة…'));
    try {
      const data = list(await get('/tafsirs/' + encodeURIComponent(id) + '/items?all=true&language=' + encodeURIComponent(I18n.lang)));
      box.replaceChildren();
      if (!data.length) return empty(box, t('لا توجد حلقات مسجلة لهذه السلسلة.'));
      data.forEach((item, index) => {
        const title = nameOf(item, t(view === 'lessons' ? 'درس صوتي' : 'حلقة صوتية') + ' ' + (index + 1));
        const row = document.createElement('div');
        row.className = 'media-item';
        const meta = document.createElement('div');
        const strong = document.createElement('strong');
        strong.textContent = title;
        const small = document.createElement('small');
        small.textContent = item.surah ? t('السورة') + ' ' + item.surah : (series.name || t('المصدر: MP3Quran'));
        meta.append(strong, small);
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'btn small';
        button.textContent = t('تشغيل');
        button.disabled = !safeUrl(urlOf(item));
        button.addEventListener('click', () => play(urlOf(item), title, series.name || t('المصدر: MP3Quran')));
        row.append(meta, button);
        box.append(row);
      });
    } catch (error) {
      console.warn('[platform] items', error);
      empty(box, t('تعذّر تحميل المحتوى. تحقق من الاتصال ثم أعد المحاولة.'));
    }
  }
  function recitationName(item) {
    const reciter = item.reciter && item.reciter.name;
    const riwayah = (item.riwayahs || []).map(value => value.name || value.code).filter(Boolean).join('، ');
    return [item.name || reciter || item.reciter_name || item.code, riwayah].filter(Boolean).join(' — ');
  }
  async function loadLibrary() {
    const grid = $('libraryGrid');
    empty(grid, t('جارٍ تحميل المحتوى الصوتي…'));
    $('librarySurahs').replaceChildren();
    try {
      const reciters = list(await get('/reciters?all=true&include=recitations&locale=' + encodeURIComponent(I18n.lang)));
      state.recitations = reciters.flatMap(reciter => (reciter.recitations || []).map(item => Object.assign({}, item, { reciter_name: reciter.name || reciter.name_ar || reciter.code })));
      renderLibrary();
    } catch (error) {
      console.warn('[platform] library', error);
      empty(grid, t('تعذّر تحميل المحتوى. تحقق من الاتصال ثم أعد المحاولة.'));
    }
  }
  function renderLibrary() {
    const grid = $('libraryGrid');
    const query = $('librarySearch').value.trim().toLocaleLowerCase();
    grid.replaceChildren();
    const matches = state.recitations.filter(item => recitationName(item).toLocaleLowerCase().includes(query));
    if (!matches.length) return empty(grid, t('لم يتم العثور على نتائج.'));
    matches.slice(0, 150).forEach(item => {
      const code = item.code || item.slug || item.id;
      grid.append(makeCard(recitationName(item), item.style || t('تلاوة'), t('عرض المحتوى'),
        () => loadSurahs(code, item)));
    });
  }
  async function loadSurahs(code, recitation) {
    const box = $('librarySurahs');
    empty(box, t('جارٍ تحميل السور المتاحة…'));
    try {
      const encodedCode = String(code).split('/').map(encodeURIComponent).join('/');
      const data = list(await get('/recitations/' + encodedCode + '/surahs?all=true&locale=' + encodeURIComponent(I18n.lang)));
      box.replaceChildren();
      if (!data.length) return empty(box, t('لا توجد عناصر متاحة حالياً.'));
      data.forEach((item, index) => {
        const number = item.surah || item.number || item.id || index + 1;
        const title = item.name || item.title || t('السورة') + ' ' + number;
        const row = document.createElement('div');
        row.className = 'media-item';
        const meta = document.createElement('div');
        const strong = document.createElement('strong');
        strong.textContent = title;
        const small = document.createElement('small');
        small.textContent = recitationName(recitation);
        meta.append(strong, small);
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'btn small';
        button.textContent = t('تشغيل');
        button.disabled = !safeUrl(urlOf(item));
        button.addEventListener('click', () => play(urlOf(item), title, recitationName(recitation)));
        row.append(meta, button);
        box.append(row);
      });
    } catch (error) {
      console.warn('[platform] surahs', error);
      empty(box, t('تعذّر تحميل المحتوى. تحقق من الاتصال ثم أعد المحاولة.'));
    }
  }
  function showView(view) {
    state.view = view;
    const quran = view === 'quran';
    // تبديل الصفحة لا يوقف الصوت؛ المشغل العام يبقى متاحاً.
    $('reader').hidden = !quran;
    document.querySelector('.player').hidden = !quran || !!audio.getAttribute('src');
    $('platformView').hidden = quran;
    document.querySelectorAll('.platform-tab').forEach(button => {
      const active = button.dataset.view === view;
      button.classList.toggle('active', active);
      if (active) button.setAttribute('aria-current', 'page');
      else button.removeAttribute('aria-current');
    });
    document.querySelectorAll('[data-platform-panel]').forEach(panel => {
      panel.hidden = panel.dataset.platformPanel !== view;
    });
    const headings = { live: 'محطات البث المباشر', lessons: 'الدروس والتفاسير', library: 'المكتبة الصوتية' };
    if (!quran) $('platformHeading').textContent = t(headings[view]);
    if (!quran && !state.loaded.has(view)) {
      state.loaded.add(view);
      if (view === 'live') loadRadios();
      if (view === 'lessons') loadSeries(view);
      if (view === 'library') loadLibrary();
    }
  }
  document.querySelectorAll('.platform-tab').forEach(button => button.addEventListener('click', () => showView(button.dataset.view)));
  document.querySelectorAll('[data-reload]').forEach(button => button.addEventListener('click', () => {
    const view = button.dataset.reload;
    state.loaded.delete(view);
    if (view === 'live') loadRadios();
    if (view === 'lessons' || view === 'episodes') loadSeries(view);
    if (view === 'library') loadLibrary();
    state.loaded.add(view);
  }));
  $('librarySearch').addEventListener('input', renderLibrary);
  $('platformPlayBtn').addEventListener('click', () => {
    if (!audio.src) { status(t('اختر محطة أو درساً أو حلقة أو تلاوة')); return; }
    if (audio.paused) {
      quranAudio()?.pause();
      audio.play().catch(error => { if (error.name !== 'AbortError') status(t('البث غير متاح أو لا يدعم المتصفح هذا النوع من الصوت.')); });
    } else audio.pause();
  });
  $('platformStopBtn').addEventListener('click', stop);
  $('platformBackBtn').addEventListener('click', () => { if (Number.isFinite(audio.duration)) audio.currentTime = Math.max(0, audio.currentTime - 10); });
  $('platformForwardBtn').addEventListener('click', () => { if (Number.isFinite(audio.duration)) audio.currentTime = Math.min(audio.duration, audio.currentTime + 10); });
  $('platformSeekBar').addEventListener('input', event => { if (Number.isFinite(audio.duration)) audio.currentTime = Number(event.target.value) / 1000 * audio.duration; });
  ['play','pause','playing','loadedmetadata','durationchange','timeupdate','seeked','ended'].forEach(name => audio.addEventListener(name, () => {
    updateTransport();
    if (name === 'playing') status('');
  }));
  audio.addEventListener('error', () => { if (audio.getAttribute('src')) status(t('البث غير متاح أو لا يدعم المتصفح هذا النوع من الصوت.')); });
  updateTransport();
  I18n.onChange(() => {
    I18n.applyStatic($('platformView'));
    state.loaded.clear();
    if (state.view !== 'quran') showView(state.view);
  });
  window.QuranPlatform = { showView, stop };
})();