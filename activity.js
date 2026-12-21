'use strict';
/* سجل النشاط: أحداث حقيقية فقط (تشغيل تلاوة أو مقطع من المنصة)، تُخزَّن على الجهاز.
   لا تُحسب أي إحصائية من بيانات مفترضة، ولا تُرسل إلى أي خادم. */
const Activity = (() => {
  const KEY = 'qp:activity';
  const MAX = 500;
  const read = () => { try { return JSON.parse(localStorage.getItem(KEY)) || []; } catch { return []; } };
  const write = list => { try { localStorage.setItem(KEY, JSON.stringify(list.slice(-MAX))); } catch { /* ممتلئ */ } };

  function record(entry) {
    if (!entry || !entry.type || !entry.title) return;
    const list = read();
    list.push({ type: entry.type, title: String(entry.title), sub: String(entry.sub || ''), ref: entry.ref || null, t: Date.now() });
    write(list);
  }
  function list() { return read().slice().reverse(); } // الأحدث أولاً
  function stats() {
    const all = read();
    const quran = all.filter(e => e.type === 'quran');
    const platform = all.filter(e => e.type === 'platform');
    const surahs = new Set(quran.map(e => e.ref).filter(Boolean));
    const reciters = new Set(quran.map(e => e.sub).filter(Boolean));
    return {
      total: all.length,
      quranPlays: quran.length,
      surahs: surahs.size,
      reciters: reciters.size,
      platformPlays: platform.length,
      last: all.length ? all[all.length - 1].t : null
    };
  }
  function clear() { try { localStorage.removeItem(KEY); } catch { /* تجاهل */ } }
  function remove(index) { // index في القائمة المعروضة (الأحدث أولاً)
    const all = read();
    all.splice(all.length - 1 - index, 1);
    write(all);
  }
  return { record, list, stats, clear, remove, MAX };
})();

// إعادة ضبط السجل إلى الصفر مرة واحدة مع هذا الإصدار (بطلب المالك): تُحذف السجلات القديمة، ثم يبدأ التسجيل من جديد
(function resetOnce() {
  try {
    if (!localStorage.getItem('qp:activity-reset-v2')) {
      localStorage.removeItem('qp:activity');
      localStorage.setItem('qp:activity-reset-v2', '1');
    }
  } catch { /* تجاهل */ }
})();

