'use strict';
/* المفضلة: تلاوات وقراء ومحطات يختارها المستخدم، تُحفظ على جهازه فقط (localStorage). */
const Favorites = (() => {
  const KEY = 'qp:favorites';
  const MAX = 200;
  const FORMAT = 'muslim-platform-favorites';
  const FORMAT_VERSION = 1;
  const importError = code => Object.assign(new Error(code), { code });
  const read = () => {
    try {
      const d = JSON.parse(localStorage.getItem(KEY));
      return {
        surahs: Array.isArray(d && d.surahs) ? d.surahs : [],
        reciters: Array.isArray(d && d.reciters) ? d.reciters : [],
        radios: Array.isArray(d && d.radios) ? d.radios : []
      };
    } catch { return { surahs: [], reciters: [], radios: [] }; }
  };
  const write = d => { try { localStorage.setItem(KEY, JSON.stringify(d)); } catch { /* ممتلئ */ } };
  // التلاوة المفضلة: القارئ (خادمه) ورقم السورة. القارئ المفضل: خادمه واسمه.
  const surahKey = (server, id) => `${server}|${id}`;
  const reciterKey = server => server;
  const radioKey = url => String(url);
  function listSurahs() { return read().surahs.slice().reverse(); }
  function listReciters() { return read().reciters.slice().reverse(); }
  function listRadios() { return read().radios.slice().reverse(); }
  function hasSurah(server, id) { return read().surahs.some(s => s.key === surahKey(server, id)); }
  function hasReciter(server) { return read().reciters.some(r => r.key === reciterKey(server)); }
  function hasRadio(url) { return read().radios.some(r => r.key === radioKey(url)); }
  function toggleSurah(item) { // item: {server, id, title, reciter}
    const d = read(), key = surahKey(item.server, item.id);
    const i = d.surahs.findIndex(s => s.key === key);
    if (i >= 0) d.surahs.splice(i, 1);
    else d.surahs.push({ key, server: item.server, id: item.id, title: item.title, reciter: item.reciter, t: Date.now() });
    d.surahs = d.surahs.slice(-MAX);
    write(d);
    return i < 0;
  }
  function toggleReciter(item) { // item: {server, name}
    const d = read(), key = reciterKey(item.server);
    const i = d.reciters.findIndex(r => r.key === key);
    if (i >= 0) d.reciters.splice(i, 1);
    else d.reciters.push({ key, server: item.server, name: item.name, t: Date.now() });
    d.reciters = d.reciters.slice(-MAX);
    write(d);
    return i < 0;
  }
  function toggleRadio(item) {
    const d = read(), key = radioKey(item.url);
    const i = d.radios.findIndex(r => r.key === key);
    if (i >= 0) d.radios.splice(i, 1);
    else d.radios.push({ key, id: item.id, url: item.url, name: item.name, note: item.note, t: Date.now() });
    d.radios = d.radios.slice(-MAX);
    write(d);
    return i < 0;
  }
  function exportData() {
    return { format: FORMAT, version: FORMAT_VERSION, exportedAt: new Date().toISOString(), favorites: read() };
  }
  function importData(data) {
    if (!data || data.format !== FORMAT || data.version !== FORMAT_VERSION || !data.favorites ||
        !Array.isArray(data.favorites.surahs) || !Array.isArray(data.favorites.reciters) || !Array.isArray(data.favorites.radios)) {
      throw importError('format');
    }
    if ([data.favorites.surahs, data.favorites.reciters, data.favorites.radios].some(items => items.length > MAX)) throw importError('limit');
    const validUrl = value => {
      if (typeof value !== 'string' || value.length > 2048) return false;
      try { return ['http:', 'https:'].includes(new URL(value).protocol); } catch { return false; }
    };
    const validText = (value, required = false) =>
      typeof value === 'string' && value.length <= 1000 && (!required || value.trim().length > 0);
    const timestamp = value => Number.isFinite(value) ? value : Date.now();
    const invalid = () => { throw importError('items'); };
    const surahs = data.favorites.surahs.map(item => {
      if (!item || !validUrl(item.server) || !Number.isInteger(item.id) || item.id < 1 || item.id > 114 ||
          !validText(item.title) || !validText(item.reciter)) invalid();
      return { key: surahKey(item.server, item.id), server: item.server, id: item.id, title: item.title, reciter: item.reciter, t: timestamp(item.t) };
    });
    const reciters = data.favorites.reciters.map(item => {
      if (!item || !validUrl(item.server) || !validText(item.name, true)) invalid();
      return { key: reciterKey(item.server), server: item.server, name: item.name, t: timestamp(item.t) };
    });
    const radios = data.favorites.radios.map(item => {
      if (!item || !validUrl(item.url) || !validText(item.name, true) || !validText(item.note || '')) invalid();
      const id = typeof item.id === 'number' || typeof item.id === 'string' ? item.id : null;
      return { key: radioKey(item.url), id, url: item.url, name: item.name, note: item.note || '', t: timestamp(item.t) };
    });
    let added = 0, duplicates = 0;
    function merge(current, incoming, keyOf) {
      const seen = new Set(), result = [];
      current.forEach(item => {
        const key = keyOf(item);
        if (key && !seen.has(key)) { seen.add(key); result.push(item); }
      });
      incoming.forEach(item => {
        const key = keyOf(item);
        if (seen.has(key)) duplicates++;
        else { seen.add(key); result.push(item); added++; }
      });
      if (result.length > MAX) throw importError('limit');
      return result;
    }
    const current = read();
    const merged = {
      surahs: merge(current.surahs, surahs, item => surahKey(item.server, item.id)),
      reciters: merge(current.reciters, reciters, item => reciterKey(item.server)),
      radios: merge(current.radios, radios, item => radioKey(item.url))
    };
    try { localStorage.setItem(KEY, JSON.stringify(merged)); } catch { throw importError('storage'); }
    return { added, duplicates };
  }
  return { listSurahs, listReciters, listRadios, hasSurah, hasReciter, hasRadio, toggleSurah, toggleReciter, toggleRadio, exportData, importData };
})();
