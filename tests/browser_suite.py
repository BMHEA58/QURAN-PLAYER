"""مجموعة اختبارات المتصفح (Chromium حقيقي عبر Playwright).
الاستعمال: python3 tests/browser_suite.py [رابط_الموقع]
- كل نقاط الشبكة الخارجية تُحاكى (لا اتصال بالإنترنت مطلوب).
- Service Worker معطّل في الاختبارات حتى تُطبَّق المحاكاة على كل الطلبات.
- يخرج بالرمز 1 عند أي فشل."""
import json, sys, wave, struct, math, io
from playwright.sync_api import sync_playwright

BASE = sys.argv[1] if len(sys.argv) > 1 else 'http://localhost:8765/index.html'
CORS = {'access-control-allow-origin': '*'}

def wav_bytes(seconds=3):
    buf = io.BytesIO()
    w = wave.open(buf, 'wb'); w.setnchannels(1); w.setsampwidth(2); w.setframerate(8000)
    w.writeframes(b''.join(struct.pack('<h', int(6000 * math.sin(2 * math.pi * 440 * i / 8000))) for i in range(8000 * seconds)))
    w.close(); return buf.getvalue()
WAV = wav_bytes(120)  # طويل بما يكفي: لا ينتهي المقطع ولا ينتقل المشغل تلقائياً أثناء الاختبار

RECITERS = {'reciters': [
    {'id': 1, 'name': 'ماهر المعيقلي', 'moshaf': [{'id': 1, 'name': 'رواية حفص عن عاصم', 'server': 'https://audio.example/maher/', 'surah_list': '1,2,114'}]},
    {'id': 2, 'name': 'مشاري العفاسي', 'moshaf': [{'id': 2, 'name': 'رواية ورش عن نافع', 'server': 'https://audio.example/mishary/', 'surah_list': '1,2'}]}]}
SUWAR = {'suwar': [{'id': 1, 'name': 'الفاتحة', 'makkia': 1}, {'id': 2, 'name': 'البقرة', 'makkia': 0}, {'id': 114, 'name': 'الناس', 'makkia': 1}]}
RADIOS = {'radios': [
    {'id': 1, 'name': 'إذاعة متاحة', 'url': 'https://radio.example/ok.mp3', 'description': 'بث مباشر'},
    {'id': 2, 'name': 'إذاعة معطلة', 'url': 'https://radio.example/down.mp3', 'description': 'بث مباشر'}]}
AYAHS_TEXT = {1: ['بسم الله الرحمن الرحيم', 'الحمد لله رب العالمين', 'الرحمن الرحيم'], 2: ['الم', 'ذلك الكتاب لا ريب فيه', 'هدى للمتقين']}

def full_quran_stub():
    surahs = []
    for n in range(1, 115):
        ay = [f'كلمة {n} {i}' for i in range(1, 56)]
        if n == 1: ay[1] = 'الحمد لله رب العالمين'
        surahs.append({'number': n, 'ayahs': [{'numberInSurah': i + 1, 'text': t} for i, t in enumerate(ay)]})
    return {'code': 200, 'data': {'surahs': surahs}}

def quran_text(edition_surahs):
    return {'code': 200, 'data': {'surahs': [{'number': n, 'ayahs': [{'numberInSurah': i + 1, 'text': t} for i, t in enumerate(a)]} for n, a in edition_surahs.items()]}}

def make_route(log):
    def route(r):
        u = r.request.url
        if r.request.method == 'OPTIONS':
            return r.fulfill(status=204, headers={'access-control-allow-origin': '*', 'access-control-allow-headers': '*'})
        if u.startswith('http://localhost'):
            return r.continue_()
        if '/api/v3/reciters' in u: return r.fulfill(status=200, content_type='application/json', headers=CORS, body=json.dumps(RECITERS))
        if '/api/v3/suwar' in u: return r.fulfill(status=200, content_type='application/json', headers=CORS, body=json.dumps(SUWAR))
        if '/v4/radios' in u or '/api/v3/radios' in u: return r.fulfill(status=200, content_type='application/json', headers=CORS, body=json.dumps(RADIOS))
        if 'ayat_timing' in u: return r.fulfill(status=404, body='none')
        if 'alquran.cloud' in u and 'quran-simple-clean' in u:
            return r.fulfill(status=200, content_type='application/json', headers=CORS, body=json.dumps(full_quran_stub()))
        if 'alquran.cloud' in u and '/surah/' in u:
            n = int(u.split('/surah/')[1].split('/')[0])
            ay = AYAHS_TEXT.get(n, ['x'])
            return r.fulfill(status=200, content_type='application/json', headers=CORS, body=json.dumps({'code': 200, 'data': {'numberOfAyahs': len(ay), 'ayahs': [{'numberInSurah': i + 1, 'text': t} for i, t in enumerate(ay)]}}))
        if '.mp3' in u:
            log.append(u)
            if 'down.mp3' in u: return r.fulfill(status=404, body='gone')
            return r.fulfill(status=200, content_type='audio/wav', headers={'accept-ranges': 'bytes', **CORS}, body=WAV)
        if 'wikipedia' in u or 'wikimedia' in u or 'googleapis' in u or 'gstatic' in u or 'jsdelivr' in u:
            return r.abort()
        return r.abort()
    return route

RESULTS = []
def check(name, cond, detail=''):
    RESULTS.append((name, bool(cond), detail))
    print(('PASS ' if cond else 'FAIL ') + name + (('  — ' + str(detail)) if (detail and not cond) else ''))

def new_page(p, mobile=False):
    b = p.chromium.launch()
    vw = {'width': 390, 'height': 844} if mobile else {'width': 1440, 'height': 900}
    ctx = b.new_context(service_workers='block', viewport=vw, locale='ar', is_mobile=mobile, has_touch=mobile)
    pg = ctx.new_page()
    errors = []
    pg.on('pageerror', lambda e: errors.append(str(e)[:200]))
    mp3 = []
    pg.route('**/*', make_route(mp3))
    return b, pg, errors, mp3

def goview(pg, view):
    """ينتقل إلى قسم عبر مسار شريط التبويبات نفسه (يعمل حتى حين يكون الشريط مخفياً على الهاتف)."""
    pg.evaluate("v => document.querySelector('.platform-nav button[data-view=\"' + v + '\"]').click()", view)

def wait_reciters(pg):
    pg.wait_for_function("document.getElementById('reciterInput') && !document.getElementById('reciterInput').disabled", timeout=8000)
    goview(pg, 'quran')  # التطبيق يبدأ من الرئيسية

def run():
    with sync_playwright() as p:
        # --- T1: التحميل والتخطيط على الهاتف والحاسوب ---
        for mobile, tag in [(True, 'phone'), (False, 'desktop')]:
            b, pg, errs, _ = new_page(p, mobile)
            pg.goto(BASE); pg.wait_for_timeout(1000)
            tabs = pg.evaluate("[...document.querySelectorAll('.platform-nav button')].map(b=>b.dataset.view)")
            check(f'{tag}: الأقسام الثمانية موجودة', tabs == ['home', 'quran', 'live', 'tafsir', 'stories', 'lessons', 'library', 'favorites'], tabs)
            for v in ['home', 'live', 'tafsir', 'stories', 'lessons', 'library', 'favorites', 'quran']:
                goview(pg, v); pg.wait_for_timeout(250)
            over = pg.evaluate("""(()=>{const W=innerWidth;const bad=[];document.querySelectorAll('body *').forEach(e=>{const s=getComputedStyle(e);if(s.display==='none'||s.visibility==='hidden')return;const r=e.getBoundingClientRect();if(r.width>1&&(r.right>W+2||r.left<-2)&&!e.closest('.platform-nav,.combo ul,.seg,.sr-list,.dl-list'))bad.push(e.className.toString().slice(0,30)||e.tagName)});return [...new Set(bad)].slice(0,5)})()""")
            check(f'{tag}: لا عناصر خارج الشاشة', not over, over)
            check(f'{tag}: لا تمرير أفقي للصفحة', not pg.evaluate('document.documentElement.scrollWidth>innerWidth+1'))
            check(f'{tag}: لا أخطاء صفحة أثناء التنقل', not errs, errs)
            check(f'{tag}: تقييد التكبير موجود', 'user-scalable=no' in pg.content())
            b.close()

        # --- T2: قائمة القرّاء والتلاوة والمشغل المشترك ---
        b, pg, errs, mp3 = new_page(p, True)
        pg.goto(BASE); wait_reciters(pg)
        pg.click('#reciterInput'); pg.wait_for_timeout(300)
        n = pg.evaluate("document.querySelectorAll('#reciterList li[data-i]').length")
        check('القرّاء: القائمة تُفتح وتعرض القرّاء', n == 2, n)
        pg.locator('#reciterList li[data-i]').first.click(); pg.wait_for_timeout(400)
        check('القرّاء: اختيار القارئ يحدّد حقل القارئ', pg.evaluate("document.getElementById('reciterInput').value") != '')
        pg.select_option('#surahSelect', index=1); pg.wait_for_timeout(300)
        pg.evaluate("document.getElementById('playBtn').click()"); pg.wait_for_timeout(900)
        check('التلاوة: الصوت يُحمّل من خادم القارئ', any('audio.example' in u and u.endswith('.mp3') for u in mp3), mp3[:2])
        check('التلاوة: المالك هو القرآن', pg.evaluate("PlayerCore.owner()") == 'quran')
        check('التلاوة: نص السورة يظهر', pg.evaluate("document.querySelectorAll('#ayahsContainer .ayah').length") >= 1)
        check('السجلات: تُسجَّل تلاوة', pg.evaluate("Activity.stats().quranPlays") >= 1)
        b.close()

        # --- T3: البث يسلب الصوت من التلاوة، وزر الإيقاف يعيده ---
        b, pg, errs, mp3 = new_page(p, True)
        pg.goto(BASE); wait_reciters(pg)
        pg.click('#reciterInput'); pg.wait_for_timeout(300)
        pg.locator('#reciterList li[data-i]').first.click(); pg.wait_for_timeout(300)
        pg.select_option('#surahSelect', index=1); pg.wait_for_timeout(200)
        pg.evaluate("document.getElementById('playBtn').click()"); pg.wait_for_timeout(700)
        goview(pg, 'live'); pg.wait_for_timeout(500)
        pg.locator('#liveGrid .station').first.locator('button:has-text("استمع")').click(); pg.wait_for_timeout(800)
        check('البث: المالك صار المنصة', pg.evaluate("PlayerCore.owner()") == 'platform')
        check('البث: موضع التلاوة محفوظ عند التسليم', pg.evaluate("!!PlayerCore.parked('quran')"))
        check('البث: زر الإيقاف ظاهر', pg.evaluate("!document.getElementById('stopLiveBtn').hidden"))
        pg.evaluate("document.getElementById('stopLiveBtn').click()"); pg.wait_for_timeout(300)
        check('الإيقاف: لا مالك للصوت', pg.evaluate("PlayerCore.owner()") is None)
        check('الإيقاف: زر الإيقاف يختفي', pg.evaluate("document.getElementById('stopLiveBtn').hidden"))
        check('الإيقاف: موضع التلاوة محفوظ', pg.evaluate("!!PlayerCore.parked('quran')"))
        b.close()

        # --- T4: الجلسة تُستعاد بعد إعادة التحميل ---
        b, pg, errs, mp3 = new_page(p, False)
        pg.goto(BASE); wait_reciters(pg)
        pg.click('#reciterInput'); pg.wait_for_timeout(300)
        pg.locator('#reciterList li[data-i]').nth(1).click(); pg.wait_for_timeout(300)
        pg.select_option('#surahSelect', value='2'); pg.wait_for_timeout(600)  # البقرة صراحةً (لا بالفهرس)
        pg.wait_for_timeout(2600)
        pg.reload(); wait_reciters(pg); pg.wait_for_timeout(900)
        restored = pg.evaluate("[state.reciter&&state.reciter.name, state.surah]")
        check('الجلسة: القارئ والسورة يُستعادان بعد إعادة التحميل', restored[0] == 'مشاري العفاسي' and restored[1] == 2, restored)
        b.close()

        # --- T4b: ترحيل الجلسة القديمة إلى المسار الموحّد ---
        b, pg, errs, mp3 = new_page(p, False)
        legacy = json.dumps({'server': 'https://audio.example/maher/', 'surah': 1, 't': 0, 'd': 0, 'repeat': False, 'trans': False, 'riwaya': 'auto', 'fontScale': 100, 'lang': 'ar', 'stamp': 1})
        pg.add_init_script("if(!sessionStorage.getItem('seeded')){localStorage.setItem('qp:session', %s);sessionStorage.setItem('seeded','1');}" % json.dumps(legacy))
        pg.goto(BASE); wait_reciters(pg); pg.wait_for_timeout(700)
        check('الترحيل: الجلسة القديمة تُستعاد', pg.evaluate("state.reciter && state.reciter.name") == 'ماهر المعيقلي')
        check('الترحيل: الصيغة القديمة تُحذف بعد النقل', pg.evaluate("localStorage.getItem('qp:session')") is None)
        b.close()

        # --- T4c: احتياطي localStorage عند تعذّر IndexedDB ---
        b, pg, errs, mp3 = new_page(p, False)
        pg.goto(BASE); wait_reciters(pg)
        pg.evaluate("(Offline.kvSet = () => Promise.reject(new Error('idb down'))) && 0")
        pg.click('#reciterInput'); pg.wait_for_timeout(300)
        pg.locator('#reciterList li[data-i]').nth(0).click(); pg.wait_for_timeout(800)
        check('الاحتياطي: الجلسة تُحفظ في الاحتياطي عند تعطّل IndexedDB', pg.evaluate("!!localStorage.getItem('qp:session:fallback')"))
        b.close()

        # --- T4d: قائمة الهاتف الجانبية وتسمية "السجل" ---
        b, pg, errs, mp3 = new_page(p, True)
        pg.goto(BASE); pg.wait_for_timeout(800)
        check('القائمة (هاتف): زر القائمة ظاهر', pg.evaluate("getComputedStyle(document.getElementById('menuBtn')).display") != 'none')
        check('القائمة (هاتف): شريط التبويبات مخفي', pg.evaluate("getComputedStyle(document.querySelector('.platform-nav')).display") == 'none')
        pg.click('#menuBtn'); pg.wait_for_timeout(400)
        check('القائمة (هاتف): تُفتح من الزر', pg.evaluate("document.getElementById('drawer').classList.contains('open')"))
        check('القائمة: تحتوي الصفحات الثماني', pg.evaluate("document.querySelectorAll('.drawer-item').length") == 8)
        pg.locator('.drawer-item[data-go="library"]').click(); pg.wait_for_timeout(500)
        check('القائمة (هاتف): اختيار صفحة يفتحها', pg.evaluate("document.querySelector('.platform-tab.active').dataset.view") == 'library')
        check('القائمة (هاتف): تُغلق بعد الاختيار', not pg.evaluate("document.getElementById('drawer').classList.contains('open')"))
        pg.click('#menuBtn'); pg.wait_for_timeout(300); pg.keyboard.press('Escape'); pg.wait_for_timeout(200)
        check('القائمة (هاتف): تُغلق بمفتاح Escape', not pg.evaluate("document.getElementById('drawer').classList.contains('open')"))
        check('القائمة (هاتف): الصفحة الحالية معلَّمة', pg.evaluate("document.querySelector('.drawer-item[data-go=\"library\"]').getAttribute('aria-current')") == 'page')
        check('السجل: لا بند مستقل للسجل، وسجل المكتبة الصوتية موجود', pg.evaluate("!document.querySelector('.drawer-item[data-go=\"records\"]')") and 'سجل المكتبة الصوتية' in (pg.locator('.drawer-item[data-go="library"]').text_content() or ''))
        b.close()
        b, pg, errs, mp3 = new_page(p, False)
        pg.goto(BASE); pg.wait_for_timeout(800)
        check('القائمة (حاسوب): زر القائمة ظاهر', pg.evaluate("getComputedStyle(document.getElementById('menuBtn')).display") != 'none')
        check('القائمة (حاسوب): شريط التبويبات مخفي', pg.evaluate("getComputedStyle(document.querySelector('.platform-nav')).display") == 'none')
        b.close()

        # --- T4e: القوالب الثلاثة والتباين المقاس فعلياً ---
        b, pg, errs, mp3 = new_page(p, False)
        pg.goto(BASE); pg.wait_for_timeout(700)
        def luminance_js():
            return """(hex=>{const c=hex.match(/\\d+/g).map(Number).map(v=>v/255).map(v=>v<=0.03928?v/12.92:Math.pow((v+0.055)/1.055,2.4));return 0.2126*c[0]+0.7152*c[1]+0.0722*c[2]})"""
        def contrast(fg, bg):
            return pg.evaluate("([f,b])=>{const L=(s)=>{const c=s.match(/[\\d.]+/g).slice(0,3).map(Number).map(v=>v/255).map(v=>v<=0.03928?v/12.92:Math.pow((v+0.055)/1.055,2.4));return 0.2126*c[0]+0.7152*c[1]+0.0722*c[2]};const a=L(f),b2=L(b);return (Math.max(a,b2)+0.05)/(Math.min(a,b2)+0.05)}", [fg, bg])
        results = {}
        for theme in ['paper', 'green', 'ink']:
            pg.evaluate("t => { document.documentElement.dataset.theme = t; }", theme); pg.wait_for_timeout(120)
            vars_ = pg.evaluate("(()=>{const s=getComputedStyle(document.documentElement);return {ink:s.getPropertyValue('--ink').trim(),text:s.getPropertyValue('--text').trim(),gold:s.getPropertyValue('--gold').trim(),onA:s.getPropertyValue('--on-accent').trim(),mute:s.getPropertyValue('--mute').trim()}})()")
            # الألوان المعرّفة بـ hex: نحوّلها إلى rgb في المتصفح
            rgb = pg.evaluate("(vals)=>{const d=document.createElement('div');document.body.append(d);const out={};for(const k in vals){d.style.color=vals[k];out[k]=getComputedStyle(d).color}d.remove();return out}", vars_)
            results[theme] = {'text/bg': contrast(rgb['text'], rgb['ink']), 'button': contrast(rgb['onA'], rgb['gold']), 'muted/bg': contrast(rgb['mute'], rgb['ink'])}
            check(f'القالب {theme}: نص الصفحة واضح (≥ 7)', results[theme]['text/bg'] >= 7, round(results[theme]['text/bg'],2))
            check(f'القالب {theme}: نص الزر واضح (≥ 4.5)', results[theme]['button'] >= 4.5, round(results[theme]['button'],2))
            check(f'القالب {theme}: النص الثانوي واضح (≥ 4.5)', results[theme]['muted/bg'] >= 4.5, round(results[theme]['muted/bg'],2))
        pg.locator('#menuBtn').click() if False else None
        pg.evaluate("localStorage.setItem('qp:theme','green')"); pg.reload(); pg.wait_for_timeout(600)
        check('المظهر: الاختيار المحفوظ يُستعاد بعد إعادة التحميل', pg.evaluate("document.documentElement.dataset.theme") == 'green')
        check('المظهر: لا أخطاء صفحة', not errs, errs)
        b.close()

        # --- T4f: الخط العربي المحمّل وأرقام السجل الغربية ---
        b, pg, errs, mp3 = new_page(p, False)
        pg.goto(BASE); pg.wait_for_timeout(1200)
        check('الخط: IBM Plex Sans Arabic محمّل فعلياً', pg.evaluate("document.fonts.check('16px \"IBM Plex Sans Arabic\"')") is True)
        loaded_weights = pg.evaluate("async () => { const r = await Promise.all([400,500,700].map(w => document.fonts.load(w + \" 16px 'IBM Plex Sans Arabic'\"))); return r.every(a => a.length > 0); }")
        check('الخط: الأوزان الثلاثة قابلة للتحميل', loaded_weights is True)
        pg.evaluate("localStorage.setItem('qp:activity-reset-v2','1');localStorage.setItem('qp:activity', JSON.stringify([{type:'quran',title:'البقرة',sub:'ماهر',ref:2,t:1},{type:'platform',title:'إذاعة',sub:'بث',ref:'https://radio.example/ok.mp3',t:2}]))")
        pg.goto(BASE); pg.wait_for_timeout(800)
        goview(pg,'library'); pg.wait_for_timeout(300)
        check('السجل: قسم الاستماع يعرض التلاوة فقط', pg.evaluate("document.querySelectorAll('#historyBox .media-item').length") == 1)
        pg.locator('[data-logtab="radio"]').click(); pg.wait_for_timeout(200)
        check('السجل: قسم الإذاعة يعرض البث فقط', pg.evaluate("document.querySelectorAll('#historyBox .media-item').length") == 1)
        pg.locator('[data-logtab="video"]').click(); pg.wait_for_timeout(200)
        check('السجل: قسم الفيديو فارغ بوضوح', 'لا توجد تسجيلات فيديو' in pg.evaluate("document.getElementById('historyBox').textContent"))
        check('الخط: لا أخطاء صفحة', not errs, errs)
        pg.evaluate("localStorage.removeItem('qp:activity')")
        b.close()

        # --- T8: الرئيسية والبطاقات ---
        b, pg, errs, mp3 = new_page(p, True)
        pg.goto(BASE); pg.wait_for_timeout(900)
        check('الرئيسية: تبدأ التطبيق', pg.evaluate("document.querySelector('.platform-tab.active').dataset.view") == 'home')
        check('الرئيسية: سبع بطاقات', pg.evaluate("document.querySelectorAll('.home-card').length") == 7)
        check('الرئيسية: تعريف بالمنصة', pg.evaluate("!!document.querySelector('.intro-title') && document.querySelector('.intro-title').textContent.includes('المسلم')"))
        pg.locator('.home-card button[data-go="favorites"]').click(); pg.wait_for_timeout(400)
        check('البطاقة: الزر عرض يفتح الصفحة المطلوبة', pg.evaluate("document.querySelector('.platform-tab.active').dataset.view") == 'favorites')
        check('الصفحات: لا خروج عن الشاشة', not pg.evaluate("document.documentElement.scrollWidth>innerWidth+1"))
        b.close()

        # --- T9: المفضلة: إضافة من المشغل ثم تشغيل من الصفحة ---
        b, pg, errs, mp3 = new_page(p, False)
        pg.goto(BASE); wait_reciters(pg)
        pg.click('#reciterInput'); pg.wait_for_timeout(300)
        pg.locator('#reciterList li[data-i]').nth(1).click(); pg.wait_for_timeout(300)
        pg.select_option('#surahSelect', value='2'); pg.wait_for_timeout(500)
        pg.evaluate("document.getElementById('favBtn').click()"); pg.wait_for_timeout(300)
        check('المفضلة: زر النجمة يصبح مفعّلاً', pg.evaluate("document.getElementById('favBtn').getAttribute('aria-pressed')") == 'true')
        goview(pg, 'favorites'); pg.wait_for_timeout(400)
        check('المفضلة: التلاوة تظهر في القائمة', pg.evaluate("document.querySelectorAll('#favSurahs .media-item').length") == 1)
        pg.locator('#favSurahs .media-item button').first.click(); pg.wait_for_timeout(700)
        check('المفضلة: التشغيل من القائمة يعيد التلاوة', pg.evaluate("state.surah") == 2 and pg.evaluate("document.querySelector('.platform-tab.active').dataset.view") == 'quran')
        b.close()

        # --- T10: سجل المكتبة الصوتية: إعادة الاستماع ---
        b, pg, errs, mp3 = new_page(p, False)
        pg.add_init_script("localStorage.setItem('qp:activity-reset-v2','1');localStorage.setItem('qp:activity', JSON.stringify([{type:'quran',title:'البقرة',sub:'مشاري العفاسي',ref:2,t:1}]))")
        pg.goto(BASE); wait_reciters(pg)
        goview(pg, 'library'); pg.wait_for_timeout(400)
        check('السجل: يعرض التلاوة المسجلة', pg.evaluate("document.querySelectorAll('#historyBox .media-item').length") == 1)
        pg.locator('#historyBox .media-item button').first.click(); pg.wait_for_timeout(700)
        check('السجل: إعادة الاستماع تختار القارئ والسورة', pg.evaluate("state.reciter && state.reciter.name") == 'مشاري العفاسي' and pg.evaluate("state.surah") == 2)
        b.close()

        # --- T11: الرئيسية بلا مشغل، وشريط الأيقونات يتوسع ---
        b, pg, errs, mp3 = new_page(p, False)
        pg.goto(BASE); pg.wait_for_timeout(900)
        check('الرئيسية: المشغل مخفي', pg.evaluate("document.querySelector('.player').hidden") is True)
        check('الشريط: الأسماء مخفية والأيقونات ظاهرة', pg.evaluate("[...document.querySelectorAll('.drawer-item span')].every(s=>getComputedStyle(s).display==='none')") and pg.evaluate("document.querySelectorAll('.drawer-item .ico').length") == 8)
        check('الشريط: زر القائمة قبل الشعار', pg.evaluate("document.getElementById('menuBtn').compareDocumentPosition(document.querySelector('.topbar .logo')) & Node.DOCUMENT_POSITION_FOLLOWING") != 0)
        pg.click('#menuBtn'); pg.wait_for_timeout(400)
        check('الشريط: يتوسع بالأسماء عند الضغط على ☰', pg.evaluate("[...document.querySelectorAll('.drawer-item span')].every(s=>getComputedStyle(s).display!=='none')"))
        pg.locator('.drawer-item[data-go="live"]').click(); pg.wait_for_timeout(500)
        check('الشريط: اختيار صفحة يفتحها ويعود إلى الأيقونات', pg.evaluate("document.querySelector('.platform-tab.active').dataset.view") == 'live' and not pg.evaluate("document.getElementById('drawer').classList.contains('open')"))
        check('البث: المشغل يظهر عند مغادرة الرئيسية', pg.evaluate("document.querySelector('.player').hidden") is False)
        goview(pg,'home'); pg.wait_for_timeout(300)
        check('الرئيسية: المشغل يختفي عند العودة إليها', pg.evaluate("document.querySelector('.player').hidden") is True)
        check('البطاقات: كل بطاقة فيها صورة وملخص وزر', pg.evaluate("[...document.querySelectorAll('.home-card')].every(c=>c.querySelector('svg.thumb') && c.querySelector('p').textContent.trim().length>5 && c.querySelector('button[data-go]'))"))
        b.close()

        # --- T5: البحث في الآيات ---
        b, pg, errs, mp3 = new_page(p, False)
        pg.goto(BASE); pg.wait_for_timeout(800)
        pg.click('#searchBtn'); pg.wait_for_timeout(400)
        pg.fill('#searchInput', 'الحمد'); pg.wait_for_timeout(1400)
        hits = pg.evaluate("document.querySelectorAll('#searchResults .sr-item').length")
        check('البحث: يعرض نتيجة للعبارة', hits >= 1, hits)
        b.close()

        # --- T6: حالة البث الحقيقية ---
        b, pg, errs, mp3 = new_page(p, True)
        pg.goto(BASE); pg.wait_for_timeout(800)
        goview(pg, 'live'); pg.wait_for_timeout(600)
        before = pg.evaluate("[...document.querySelectorAll('.station-status')].map(e=>e.dataset.state)")
        check('البث: الحالة غير مؤكدة قبل الفحص', before == ['unknown', 'unknown'], before)
        btns = pg.locator('.station-actions button:has-text("تحقق")')
        for k in range(btns.count()):
            btns.nth(k).click(); pg.wait_for_timeout(200)
        pg.wait_for_function("[...document.querySelectorAll('.station-status')].every(e=>['online','offline'].includes(e.dataset.state))", timeout=20000)
        after = pg.evaluate("[...document.querySelectorAll('.station-status')].map(e=>e.dataset.state)")
        check('البث: المحطة السليمة متصلة والمعطلة غير متاحة', after == ['online', 'offline'], after)
        b.close()

        # --- T7: اللغة الإنجليزية ---
        b, pg, errs, mp3 = new_page(p, False)
        pg.goto(BASE); pg.wait_for_timeout(800)
        pg.click('#langBtn'); pg.wait_for_timeout(200)
        pg.locator('#langMenu button[data-lang="en"]').click(); pg.wait_for_timeout(800)
        check('اللغة: الإنجليزية تُفعَّل', pg.evaluate("document.documentElement.lang") == 'en' and pg.evaluate("document.documentElement.dir") == 'ltr')
        check('اللغة: تبويب القرآن بالإنجليزية', 'Quran' in pg.locator('.platform-nav button[data-view="quran"]').inner_text())
        check('اللغة: لا أخطاء أثناء التبديل', not errs, errs)
        b.close()

    failed = [r for r in RESULTS if not r[1]]
    print(f'\nالمجموع: {len(RESULTS)} | نجح: {len(RESULTS)-len(failed)} | فشل: {len(failed)}')
    sys.exit(1 if failed else 0)

if __name__ == '__main__':
    run()
