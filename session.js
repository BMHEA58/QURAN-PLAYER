'use strict';
/* الجلسة: مسار واحد للحفظ والقراءة.
   - المخزن الأساسي: سجل واحد في IndexedDB (عبر Offline.kvGet/kvSet في storage.js).
   - الاحتياطي: مفتاح واحد في localStorage، يُستعمل فقط إن تعذّرت IndexedDB، ويُحذف بعد كل حفظ ناجح.
   - الترحيل: الجلسة القديمة (qp:session في localStorage) تُنقل تلقائياً مرة واحدة إلى IndexedDB.
   لا توجد نسختان متوازيتان تُقارنان بعد الآن. */
const Session = (() => {
  const KEY = 'session';                 // مفتاح السجل في IndexedDB
  const FALLBACK = 'qp:session:fallback'; // الاحتياطي الوحيد في localStorage
  const LEGACY = 'qp:session';           // الصيغة القديمة (تُنقل ثم تُحذف)
  const READ_TIMEOUT = 1500;

  const readLocal = key => { try { return JSON.parse(localStorage.getItem(key)) || null; } catch { return null; } };
  const removeLocal = key => { try { localStorage.removeItem(key); } catch { /* تجاهل */ } };

  // يحفظ السجل. يعيد true إن نجح في المخزن الأساسي
  async function save(snap) {
    try {
      await Offline.kvSet(KEY, snap);
      removeLocal(FALLBACK);
      return true;
    } catch {
      try { localStorage.setItem(FALLBACK, JSON.stringify(snap)); return true; } catch { return false; }
    }
  }

  // يقرأ الجلسة: الأساسي أولاً، ثم الاحتياطي، ثم الترحيل من الصيغة القديمة
  async function load() {
    let primary = null;
    try {
      primary = await Promise.race([
        Offline.kvGet(KEY),
        new Promise(resolve => setTimeout(() => resolve(null), READ_TIMEOUT))
      ]);
    } catch { primary = null; }
    if (primary) { removeLocal(FALLBACK); removeLocal(LEGACY); return primary; }
    const fallback = readLocal(FALLBACK) || readLocal(LEGACY);
    if (fallback) {
      await save(fallback); // ترحيل: تصبح الجلسة في المخزن الأساسي
      removeLocal(LEGACY);
      return fallback;
    }
    return {};
  }

  return { save, load };
})();
