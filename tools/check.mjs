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
const LOCAL = path => !/^(https?:|mailto:|data:|#)/.test(path);
const fail = message => errors.push(message);
const warn = message => warnings.push(message);

// 1) فحص الصياغة لجميع ملفات JavaScript في جذر المشروع.
for (const f of readdirSync(root).filter(f => f.endsWith('.js'))) {
  try { execFileSync(process.execPath, ['--check', p(f)], { stdio: 'pipe' }); }
  catch (e) { fail(`خطأ صياغة في ${f}: ${String(e.stderr).split('\\n').find(Boolean)}`); }
}

// 2) manifest.json وجميع الأيقونات المعلنة.
let manifest = {};
try { manifest = JSON.parse(read('manifest.json')); }
catch (e) { fail('manifest.json غير صالح: ' + e.message); }
for (const icon of manifest.icons || []) {
  if (!existsSync(p(icon.src))) fail(`أيقونة مفقودة: ${icon.src}`);
}

// 3) ملفات Service Worker: التحقق من وجود كل أصل محفوظ مسبقاً.
const sw = read('sw.js');
const shellMatch = sw.match(/SHELL_FILES = \\[([\\s\\S]*?)\\]/);
const shell = (shellMatch?.[1].match(/'([^']+)'/g) || []).map(s => s.slice(1, -1));
if (!shell.length) fail('تعذّر قراءة SHELL_FILES من sw.js');
for (const file of shell) if (file !== './' && !existsSync(p(file))) fail(`ملف في SHELL_FILES غير موجود: ${file}`);

// 4) كل ملف محلي تستدعيه الصفحة موجود، وجميع الأيقونات المطلوبة ضمن التخزين المؤقت.
const html = read('index.html');
for (const match of html.matchAll(/<(?:script|link)\\b[^>]*?(?:src|href)="([^"]+)"/g)) {
  const asset = match[1];
  if (!LOCAL(asset)) continue;
  if (!existsSync(p(asset))) fail(`index.html يستدعي ملفاً غير موجود: ${asset}`);
  if (asset.startsWith('icons/') && !shell.includes(asset)) fail(`أيقونة الصفحة غير محفوظة للعمل دون إنترنت: ${asset}`);
}
for (const icon of manifest.icons || []) {
  if (!shell.includes(icon.src)) fail(`أيقونة manifest غير محفوظة للعمل دون إنترنت: ${icon.src}`);
}

// 5) التحقق من security.txt.
const secPath = '.well-known/security.txt';
if (!existsSync(p(secPath))) fail('ملف .well-known/security.txt مفقود');
else {
  const sec = read(secPath);
  if (!/^Contact:/m.test(sec)) fail('security.txt بلا حقل Contact');
  const exp = sec.match(/^Expires:\\s*(.+)$/m);
  if (!exp || !(new Date(exp[1]) > new Date())) fail('حقل Expires في security.txt مفقود أو منتهٍ');
  if (/YOUR-USERNAME/.test(sec)) warn('security.txt ما زال يحتوي YOUR-USERNAME: استبدله باسم حسابك على GitHub');
}

// 6) رقم إصدار واحد في Service Worker والتطبيق وHTML.
const vSw = sw.match(/const VERSION = '([^']+)'/)?.[1];
const appSrc = read('app.js');
const vApp = appSrc.match(/const APP_VERSION = '([^']+)'/)?.[1];
const vHtml = html.match(/name="app-version" content="([^"]+)"/)?.[1];
if (!vSw || vSw !== vApp || vSw !== vHtml) fail(`أرقام الإصدار غير متطابقة: sw.js=${vSw} app.js=${vApp} index.html=${vHtml}`);
if (vSw !== 'v1.0.6') fail(`الإصدار المتوقع لهذا الإصدار هو v1.0.6 وليس ${vSw}`);

// 7) فحوص إمكانية الوصول الأساسية.
const viewport = html.match(/<meta\\s+name="viewport"\\s+content="([^"]+)"/i)?.[1] || '';
if (/user-scalable\\s*=\\s*no|maximum-scale\\s*=\\s*[01](?:\\D|$)/i.test(viewport)) fail('إعداد viewport يمنع تكبير الصفحة');
if (/gesture(?:start|change|end)[\\s\\S]{0,180}preventDefault|preventDefault[\\s\\S]{0,180}gesture(?:start|change|end)/i.test(appSrc)) fail('يوجد معالج يمنع تكبير الصفحة بالإيماءات');
for (const match of html.matchAll(/<button\\b([^>]*)>([\\s\\S]*?)<\\/button>/gi)) {
  const attrs = match[1], body = match[2].replace(/<svg[\\s\\S]*?<\\/svg>/gi, '').replace(/<[^>]+>/g, '').trim();
  if (!/\\baria-label\\s*=/.test(attrs) && !body) fail('زر بلا اسم متاح لقارئات الشاشة: ' + attrs.slice(0, 90));
}
for (const match of html.matchAll(/<(?:input|select|textarea)\\b([^>]*)>/gi)) {
  const attrs = match[1];
  if (/\\btype="hidden"/i.test(attrs)) continue;
  const id = attrs.match(/\\bid="([^"]+)"/i)?.[1];
  const labelled = /\\baria-label\\s*=|\\baria-labelledby\\s*=/.test(attrs) ||
    (id && new RegExp('<label[^>]*\\\\bfor="' + id.replace(/[.*+?^${}()|[\\]\\\\]/g, '\\\\$&') + '"', 'i').test(html)) ||
    /<label[^>]*>\\s*<input[^>]*>/.test(html);
  if (!labelled) fail('حقل إدخال بلا تسمية واضحة: ' + attrs.slice(0, 100));
}
if (!/aria-live="polite"/.test(html)) warn('يُفضّل توفير منطقة aria-live لإعلان الحالات الديناميكية');

// 8) اكتمال الترجمات: النصوص المستخدمة لها مقابل إنجليزي وفرنسي.
const I18n = vm.runInNewContext(read('i18n.js') + '\\n;I18n', {});
const keys = new Set();
for (const m of appSrc.matchAll(/(?<![\\w$])_\\('((?:[^'\\\\\\n]|\\\\.)*)'/g)) keys.add(m[1]);
for (const m of html.matchAll(/<[^>]*\\bdata-i18n(?=[\\s>])[^>]*>([^<]*)</g)) if (m[1].trim()) keys.add(m[1].trim());
for (const tag of html.match(/<[^>]*data-i18n-attr="[^"]*"[^>]*>/g) || []) {
  for (const a of tag.match(/data-i18n-attr="([^"]+)"/)[1].split(',')) {
    const v = tag.match(new RegExp('\\\\s' + a.trim() + '="([^"]*)"'));
    if (v) keys.add(v[1]);
  }
}
const vars = s => (s.match(/\\{\\w+\\}/g) || []).sort().join();
for (const lang of ['en', 'fr']) {
  const dict = I18n.DICT[lang];
  for (const key of keys) {
    if (!dict[key]) fail(`ترجمة ${lang} ناقصة: ${key.slice(0, 50)}`);
    else if (vars(key) !== vars(dict[key])) fail(`متغيرات الترجمة ${lang} لا تطابق الأصل: ${key.slice(0, 50)}`);
  }
  for (const key of Object.keys(dict)) if (!keys.has(key)) warn(`مفتاح ترجمة غير مستخدم (${lang}): ${key.slice(0, 40)}`);
}

if (!/const COMMUNITY_URL = 'https:\\/\\/chat\\.whatsapp\\.com\\//.test(appSrc)) warn('رابط مجتمع واتساب غير مضاف بعد (COMMUNITY_URL في أول app.js)');
warnings.forEach(message => console.log(`::warning::${message}`));
errors.forEach(message => console.log(`::error::${message}`));
console.log(errors.length ? `فشل الفحص: ${errors.length} خطأ` : `نجح الفحص (${root})`);
process.exit(errors.length ? 1 : 0);
