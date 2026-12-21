// فحص جودة المشروع قبل النشر: node tools/check.mjs [مجلد]
// يعمل بلا اعتماديات خارجية ويُستخدم محلياً وفي GitHub Actions.
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import vm from 'node:vm';

const root = process.argv[2] || '.';
const errors = [];
const warnings = [];
const p = f => join(root, f);
const read = f => readFileSync(p(f), 'utf8');
const local = value => !/^(https?:|mailto:|data:|#)/.test(value);
const fail = message => errors.push(message);
const warn = message => warnings.push(message);

// 1) فحص الصياغة لجميع ملفات JavaScript في جذر المشروع.
for (const file of readdirSync(root).filter(file => file.endsWith('.js'))) {
  try {
    execFileSync(process.execPath, ['--check', p(file)], { stdio: 'pipe' });
  } catch (error) {
    fail('خطأ صياغة في ' + file + ': ' + String(error.stderr).split('\n').find(Boolean));
  }
}

// 2) manifest.json وجميع الأيقونات المعلنة.
let manifest = {};
try { manifest = JSON.parse(read('manifest.json')); }
catch (error) { fail('manifest.json غير صالح: ' + error.message); }
for (const icon of manifest.icons || []) {
  if (!existsSync(p(icon.src))) fail('أيقونة مفقودة: ' + icon.src);
}

// 3) ملفات Service Worker: التحقق من وجود كل أصل محفوظ مسبقاً.
const sw = read('sw.js');
const shellMatch = sw.match(/SHELL_FILES = \[([\s\S]*?)\]/);
const shell = (shellMatch?.[1].match(/'([^']+)'/g) || []).map(value => value.slice(1, -1));
if (!shell.length) fail('تعذّر قراءة SHELL_FILES من sw.js');
for (const file of shell) {
  if (file !== './' && !existsSync(p(file))) fail('ملف في SHELL_FILES غير موجود: ' + file);
}

// 4) الملفات المحلية التي تستدعيها الصفحة، وأيقونات PWA في التخزين المؤقت.
const html = read('index.html');
for (const match of html.matchAll(/<(?:script|link)\b[^>]*?(?:src|href)="([^"]+)"/g)) {
  const asset = match[1];
  if (!local(asset)) continue;
  const file = asset.split(/[?#]/, 1)[0];
  if (!existsSync(p(file))) fail('index.html يستدعي ملفاً غير موجود: ' + asset);
  if (file.startsWith('icons/') && !shell.includes(file)) fail('أيقونة الصفحة غير محفوظة للعمل دون إنترنت: ' + asset);
}
for (const icon of manifest.icons || []) {
  if (!shell.includes(icon.src)) fail('أيقونة manifest غير محفوظة للعمل دون إنترنت: ' + icon.src);
}

// 5) التحقق من security.txt.
const secPath = '.well-known/security.txt';
if (!existsSync(p(secPath))) fail('ملف .well-known/security.txt مفقود');
else {
  const sec = read(secPath);
  if (!/^Contact:/m.test(sec)) fail('security.txt بلا حقل Contact');
  const expiry = sec.match(/^Expires:\s*(.+)$/m);
  if (!expiry || !(new Date(expiry[1]) > new Date())) fail('حقل Expires في security.txt مفقود أو منتهٍ');
  if (/YOUR-USERNAME/.test(sec)) warn('security.txt ما زال يحتوي YOUR-USERNAME: استبدله باسم حسابك على GitHub');
}

// 6) رقم إصدار واحد في Service Worker والتطبيق وHTML.
// الشيفرة الرئيسية موزّعة على app-*.js: نفحصها كوحدة واحدة
const appSrc = readdirSync(root).filter(f => /^app-.*\.js$/.test(f)).sort().map(f => read(f)).join('\n');
const platformSrc = read('platform.js');
const platformCss = read('platform.css');
const versionSw = sw.match(/const VERSION = '([^']+)'/)?.[1];
const versionApp = appSrc.match(/const APP_VERSION = '([^']+)'/)?.[1];
const versionHtml = html.match(/name="app-version" content="([^"]+)"/)?.[1];
if (!versionSw || versionSw !== versionApp || versionSw !== versionHtml) {
  fail('أرقام الإصدار غير متطابقة: sw.js=' + versionSw + ' app.js=' + versionApp + ' index.html=' + versionHtml);
}
if (!/^V\d+\.\d+\.\d+$/.test(versionSw || '')) fail('صيغة الإصدار يجب أن تكون Vx.y.z وليست: ' + versionSw);

// 6.1) تنسيق مشغّلي القرآن والمنصة لمنع تشغيل مصدرين صوتيين بالتزامن.
// الصوت الواحد: كل قسم يطلب ملكية المشغل المركزي (player-core.js)
if (!/const audio = PlayerCore\.element/.test(appSrc)) fail('صفحة القرآن لا تستخدم عنصر الصوت المركزي');
if (!/PlayerCore\.claim\('quran'\)/.test(appSrc)) fail('بدء التلاوة لا يطلب ملكية الصوت');
if (!/PlayerCore\.claim\('platform'\)/.test(platformSrc)) fail('مشغل المنصة لا يطلب ملكية الصوت');
if (!/PlayerCore\.element/.test(platformSrc)) fail('مشغل المنصة لا يستخدم عنصر الصوت المركزي');
if (!/window\.QuranPlatform\s*=\s*\{\s*showView,\s*stop(?:,\s*pageTitle)?\s*\}/.test(platformSrc)) fail('واجهة إيقاف مشغل المنصة غير متاحة للتكامل');
if (/id="platformAudio"[^>]*\bcontrols\b/.test(html)) fail('مشغل المنصة ما زال يستخدم عناصر التحكم الافتراضية للمتصفح');
if (!/\.platform-view\s*\{[^}]*display:\s*flex[^}]*min-height:\s*0/s.test(platformCss)) fail('تخطيط المنصة لا يحدد مساحة مرنة قابلة للتمرير');
if (!/@media\s*\(max-width:\s*620px\)/.test(platformCss)) fail('تنسيقات الهاتف للمنصة مفقودة');
// المشغل المركزي الوحيد هو المشغل الجانبي: لا عناصر منفصلة لمشغل المنصة
if (/id="platformPlayer"/.test(html)) fail('مشغل المنصة القديم ما زال موجوداً في الصفحة');
if (/\.platform-player/.test(platformCss)) fail('قواعد مشغل المنصة القديم ما زالت في platform.css');

// 7) فحوص إمكانية الوصول الأساسية.
const viewport = html.match(/<meta\s+name="viewport"\s+content="([^"]+)"/i)?.[1] || '';
// المتطلب: منع التكبير بالأصابع على الهاتف
if (!/user-scalable\s*=\s*no/i.test(viewport)) fail('التكبير غير مقيّد: viewport يجب أن يحوي user-scalable=no');
if (/gesture(?:start|change|end)[\s\S]{0,180}preventDefault|preventDefault[\s\S]{0,180}gesture(?:start|change|end)/i.test(appSrc)) {
  fail('يوجد معالج يمنع تكبير الصفحة بالإيماءات');
}
for (const match of html.matchAll(/<button\b([^>]*)>([\s\S]*?)<\/button>/gi)) {
  const attributes = match[1];
  const body = match[2].replace(/<svg[\s\S]*?<\/svg>/gi, '').replace(/<[^>]+>/g, '').trim();
  if (!/\baria-label\s*=/.test(attributes) && !body) fail('زر بلا اسم متاح لقارئات الشاشة: ' + attributes.slice(0, 90));
}
for (const match of html.matchAll(/<(?:input|select|textarea)\b([^>]*)>/gi)) {
  const attributes = match[1];
  if (/\btype="hidden"/i.test(attributes)) continue;
  const id = attributes.match(/\bid="([^"]+)"/i)?.[1];
  const hasAriaName = /\baria-label\s*=|\baria-labelledby\s*=/.test(attributes);
  const hasForLabel = id && html.includes('for="' + id + '"');
  const wrappedInLabel = /<label[^>]*>\s*<input[^>]*>/.test(html);
  if (!hasAriaName && !hasForLabel && !wrappedInLabel) fail('حقل إدخال بلا تسمية واضحة: ' + attributes.slice(0, 100));
}
if (!/aria-live="polite"/.test(html)) warn('يُفضّل توفير منطقة aria-live لإعلان الحالات الديناميكية');
if (!/return 'ar';/.test(read('i18n.js'))) fail('اللغة العربية ليست اللغة الافتراضية');

// 8) اكتمال الترجمات: النصوص المستخدمة لها مقابل إنجليزي وفرنسي.
const I18n = vm.runInNewContext(read('i18n.js') + '\n;I18n', {});
const keys = new Set();
for (const match of appSrc.matchAll(/(?<![\w$])_\(\'((?:[^\'\\\n]|\\.)*)\'/g)) keys.add(match[1]);
// نصوص المنصة: أي سلسلة عربية في platform.js تمر عبر t() وتحتاج ترجمة
for (const match of read('platform.js').matchAll(/'((?:[^'\\\n]|\\.)*[\u0600-\u06FF](?:[^'\\\n]|\\.)*)'/g)) keys.add(match[1]);
for (const match of html.matchAll(/<[^>]*\bdata-i18n(?=[\s>])[^>]*>([^<]*)</g)) {
  if (match[1].trim()) keys.add(match[1].trim());
}
for (const tag of html.match(/<[^>]*data-i18n-attr="[^"]*"[^>]*>/g) || []) {
  const attrs = tag.match(/data-i18n-attr="([^"]+)"/)[1].split(',');
  for (const attr of attrs) {
    const value = tag.match(new RegExp('\\s' + attr.trim() + '="([^"]*)"'));
    if (value) keys.add(value[1]);
  }
}
const variables = value => (value.match(/\{\w+\}/g) || []).sort().join();
for (const language of ['en', 'fr']) {
  const dictionary = I18n.DICT[language];
  for (const key of keys) {
    if (!dictionary[key]) fail('ترجمة ' + language + ' ناقصة: ' + key.slice(0, 50));
    else if (variables(key) !== variables(dictionary[key])) fail('متغيرات الترجمة ' + language + ' لا تطابق الأصل: ' + key.slice(0, 50));
  }
  for (const key of Object.keys(dictionary)) {
    if (!keys.has(key)) warn('مفتاح ترجمة غير مستخدم (' + language + '): ' + key.slice(0, 40));
  }
}

// 8) كل معرّف تستعمله الشيفرة يجب أن يوجد في الصفحة: المعرّف المفقود يوقف تحميل التطبيق بصمت
{
  const pageIds = new Set([...html.matchAll(/\bid="([^"]+)"/g)].map(m => m[1]));
  const used = new Map();
  for (const f of readdirSync(root).filter(f => f.endsWith('.js'))) {
    for (const m of read(f).matchAll(/\$\('([A-Za-z0-9_-]+)'\)|getElementById\('([A-Za-z0-9_-]+)'\)/g)) {
      const id = m[1] || m[2];
      if (!used.has(id)) used.set(id, f);
    }
  }
  for (const [id, f] of used) if (!pageIds.has(id)) fail(`معرّف مفقود في الصفحة: ${id} (يُستعمل في ${f})`);
}
warnings.forEach(message => console.log('::warning::' + message));
errors.forEach(message => console.log('::error::' + message));
console.log(errors.length ? 'فشل الفحص: ' + errors.length + ' خطأ' : 'نجح الفحص (' + root + ')');
process.exit(errors.length ? 1 : 0);
