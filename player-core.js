'use strict';
/* المشغل المركزي: عنصر صوت واحد لكل التطبيق (التلاوات والمنصة والكتب).
   كل قسم يطلب الملكية قبل أن يشغّل؛ تبديل المالك يحفظ موضع المالك السابق ثم يوقف صوته،
   فلا يعمل مشغلان في وقت واحد، ولا يضيع موضع التلاوة عند التنقل. */
const PlayerCore = (() => {
  const element = new Audio();
  element.preload = 'none';
  const NAV_KEY = 'qp:player:navigation';
  let owner = null;
  const parked = {};          // المالك ← آخر موضع {src, t, d} قبل أن يُسلب الصوت
  const releaseListeners = [];

  function saveNavigation(extra = {}) {
    if (!owner || !element.getAttribute('src')) return;
    try {
      sessionStorage.setItem(NAV_KEY, JSON.stringify({
        owner,
        src: element.getAttribute('src'),
        t: element.currentTime || 0,
        d: Number.isFinite(element.duration) ? element.duration : 0,
        playing: !element.paused,
        ...extra
      }));
    } catch (e) { console.warn(e); }
  }

  function takeNavigation() {
    try { return JSON.parse(sessionStorage.getItem(NAV_KEY) || 'null'); } catch { return null; }
  }

  function restoreNavigation(extra = {}) {
    const saved = takeNavigation();
    if (!saved || !saved.src) return false;
    try { sessionStorage.removeItem(NAV_KEY); } catch {}
    owner = saved.owner || null;
    element.src = saved.src;
    const resume = () => {
      if (!Number.isFinite(element.duration) && saved.t) element.currentTime = saved.t;
      else if (saved.t) element.currentTime = Math.min(saved.t, element.duration || saved.t);
      if (saved.playing) element.play().catch(() => {});
    };
    if (element.readyState >= 1) resume();
    else element.addEventListener('loadedmetadata', resume, { once: true });
    Object.assign(extra, saved);
    return true;
  }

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
    saveNavigation,
    takeNavigation,
    restoreNavigation,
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
