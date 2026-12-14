'use strict';
/* المشغل المركزي: عنصر صوت واحد لكل التطبيق (التلاوات والمنصة والكتب).
   كل قسم يطلب الملكية قبل أن يشغّل؛ تبديل المالك يحفظ موضع المالك السابق ثم يوقف صوته،
   فلا يعمل مشغلان في وقت واحد، ولا يضيع موضع التلاوة عند التنقل. */
const PlayerCore = (() => {
  const element = new Audio();
  element.preload = 'none';
  let owner = null;
  const parked = {};          // المالك ← آخر موضع {src, t, d} قبل أن يُسلب الصوت
  const releaseListeners = [];

  function claim(next) {
    if (next === owner) return;
    const prev = owner;
    if (prev && element.getAttribute('src')) {
      parked[prev] = {
        src: element.getAttribute('src'),
        t: element.currentTime || 0,
        d: Number.isFinite(element.duration) ? element.duration : 0
      };
      releaseListeners.forEach(fn => { try { fn(prev, next); } catch (e) { console.warn(e); } });
      element.pause();
    }
    owner = next;
  }

  return {
    element,
    owner: () => owner,
    claim,
    parked: who => parked[who] || null,
    onRelease(fn) { releaseListeners.push(fn); },
    // إيقاف المصدر الحالي نهائياً (زر الإيقاف): يُحفظ موضع المالك كي تستأنف التلاوة من موضعها لاحقاً
    release() {
      const prev = owner;
      if (!prev) return;
      if (element.getAttribute('src')) {
        parked[prev] = {
          src: element.getAttribute('src'),
          t: element.currentTime || 0,
          d: Number.isFinite(element.duration) ? element.duration : 0
        };
      }
      element.pause();
      element.removeAttribute('src');
      element.load();
      owner = null;
      releaseListeners.forEach(fn => { try { fn(prev, null); } catch (e) { console.warn(e); } });
    }
  };
})();
