'use strict';
/* مشغل القرآن الكريم — المرحلة 7: صور القرّاء (ويكيبيديا العربية)
   نبحث عن صفحة القارئ ونقبل صورتها فقط إذا طابق عنوان الصفحة اسمه
   وذكر مقتطفها القرآن أو القراءة (لتفادي أصحاب الأسماء المتشابهة). وإلا تبقى الصورة الرمزية الافتراضية. */

const ReciterImage = (() => {
  const API = 'https://ar.wikipedia.org/w/api.php';
  const DB_KEY = 'qp:img';
  const HIT_TTL = 30 * 864e5;  // الصورة المعثور عليها تُحفظ شهراً
  const MISS_TTL = 7 * 864e5;  // وعدم العثور يُحفظ أسبوعاً (لا نكرر الطلب)
  const memo = new Map();

  const clean = s => s.replace(/[\u064B-\u065F\u0670\u0640]/g, '').replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/[()\-–—،,.]/g, ' ').replace(/\s+/g, ' ').trim();
  const TITLES = new Set(['الشيخ', 'شيخ', 'الدكتور', 'دكتور', 'د', 'الاستاذ', 'استاذ', 'الحاج', 'القارئ', 'قارئ', 'المقرئ', 'مقرئ']);
  const words = name => name.replace(/[()]/g, ' ').split(/\s+/).filter(w => w && !TITLES.has(clean(w)));
  const tokens = name => clean(words(name).join(' ')).split(' ').filter(Boolean);

  // أول كلمة وآخر كلمة من اسم القارئ يجب أن تردا في عنوان الصفحة (مع تسامح مع "عبدالباسط" / "عبد الباسط")
  function matches(name, title) {
    const t = tokens(name);
    if (!t.length) return false;
    const T = clean(title).replace(/ /g, '');
    return T.includes(t[0].replace(/ /g, '')) && T.includes(t[t.length - 1].replace(/ /g, ''));
  }

  const ABOUT_QURAN = /قارئ|مقرئ|القرآن|قرآن|التجويد|تجويد|تلاوة/;

  const readDb = () => { try { return JSON.parse(localStorage.getItem(DB_KEY)) || {}; } catch { return {}; } };
  const writeDb = db => { try { localStorage.setItem(DB_KEY, JSON.stringify(db)); } catch { /* تجاهل */ } };

  async function lookup(name) {
    const params = new URLSearchParams({
      action: 'query', format: 'json', origin: '*',
      generator: 'search', gsrsearch: `${words(name).join(' ')} قارئ`, gsrlimit: '3', gsrnamespace: '0',
      prop: 'pageimages|extracts', piprop: 'thumbnail', pithumbsize: '480',
      exintro: '1', explaintext: '1', exchars: '500', exlimit: 'max'
    });
    const res = await fetch(`${API}?${params}`, { signal: AbortSignal.timeout ? AbortSignal.timeout(8000) : undefined });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const json = await res.json();
    const pages = Object.values((json.query && json.query.pages) || {}).sort((a, b) => a.index - b.index);
    for (const p of pages) {
      if (p.thumbnail && p.thumbnail.source && matches(name, p.title) && ABOUT_QURAN.test(p.extract || '')) {
        return { src: p.thumbnail.source, page: 'https://ar.wikipedia.org/wiki/' + encodeURIComponent(p.title.replace(/ /g, '_')) };
      }
    }
    return null;
  }

  // يعيد { src, page } أو null. الأخطاء (شبكة/خادم) تُرفض ولا تُخزَّن
  function get(name) {
    const key = clean(name).replace(/ /g, '');
    if (!memo.has(key)) {
      const p = (async () => {
        const hit = readDb()[key];
        if (hit && Date.now() - hit.t < (hit.src ? HIT_TTL : MISS_TTL)) return hit.src ? hit : null;
        if (typeof navigator !== 'undefined' && navigator.onLine === false) return hit && hit.src ? hit : null;
        const found = await lookup(name);
        const db = readDb();
        db[key] = found ? { t: Date.now(), ...found } : { t: Date.now() };
        writeDb(db);
        return found;
      })();
      memo.set(key, p);
      p.catch(() => memo.delete(key));
    }
    return memo.get(key);
  }

  return { get, matches, tokens };
})();
