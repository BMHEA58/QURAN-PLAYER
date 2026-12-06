// فحص سريع للمشروع قبل النشر: node tools/check.mjs [مجلد]
// يعمل بلا أي اعتماديات، ويُستخدم أيضاً داخل GitHub Actions.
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

// 1) صياغة ملفات JavaScript
for (const f of readdirSync(root).filter(f => f.endsWith('.js'))) {
  try { execFileSync(process.execPath, ['--check', p(f)], { stdio: 'pipe' }); }
  catch (e) { errors.push(`خطأ صياغة في ${f}: ${String(e.stderr).split('\n').find(Boolean)}`); }
}

// 2) manifest.json وأيقوناته
let manifest = {};
try { manifest = JSON.parse(read('manifest.json')); } catch (e) { errors.push('manifest.json غير صالح: ' + e.message); }
for (const i of manifest.icons || []) if (!existsSync(p(i.src))) errors.push(`أيقونة مفقودة: ${i.src}`);

// 3) ملفات الـ Service Worker المحفوظة مسبقاً
const sw = read('sw.js');
const shell = (sw.match(/SHELL_FILES = \[([\s\S]*?)\]/)?.[1].match(/'([^']+)'/g) || []).map(s => s.slice(1, -1));
if (!shell.length) errors.push('تعذّر قراءة SHELL_FILES من sw.js');
for (const f of shell) if (f !== './' && !existsSync(p(f))) errors.push(`ملف في SHELL_FILES غير موجود: ${f}`);

// 4) كل ملف محلي تستدعيه الصفحة موجود ومحفوظ مسبقاً للعمل دون إنترنت
const html = read('index.html');
for (const m of html.matchAll(/<(?:script|link)\b[^>]*?(?:src|href)="([^"]+)"/g)) {
  const path = m[1];
  if (!LOCAL(path)) continue;
  if (!existsSync(p(path))) errors.push(`index.html يستدعي ملفاً غير موجود: ${path}`);
  else if (!shell.includes(path) && !/manifest|icons\//.test(path)) errors.push(`${path} غير مدرج في SHELL_FILES (لن يعمل دون إنترنت)`);
}

// 5) security.txt
const secPath = '.well-known/security.txt';
if (!existsSync(p(secPath))) errors.push('ملف .well-known/security.txt مفقود');
else {
  const sec = read(secPath);
  if (!/^Contact:/m.test(sec)) errors.push('security.txt بلا حقل Contact');
  const exp = sec.match(/^Expires:\s*(.+)$/m);
  if (!exp || !(new Date(exp[1]) > new Date())) errors.push('حقل Expires في security.txt مفقود أو منتهٍ');
  if (/YOUR-USERNAME/.test(sec)) warnings.push('security.txt ما زال يحتوي YOUR-USERNAME: استبدله باسم حسابك على GitHub');
}

// 6) رقم إصدار واحد في المواضع الثلاثة (sw.js وapp.js وmeta في index.html)
const vSw = sw.match(/const VERSION = '([^']+)'/)?.[1];
const vApp = read('app.js').match(/const APP_VERSION = '([^']+)'/)?.[1];
const vHtml = html.match(/name="app-version" content="([^"]+)"/)?.[1];
if (!vSw || vSw !== vApp || vSw !== vHtml) errors.push(`أرقام الإصدار غير متطابقة: sw.js=${vSw} app.js=${vApp} index.html=${vHtml}`);

// 7) اكتمال الترجمات: كل نص عربي يمر عبر _() أو data-i18n له ترجمة إنجليزية وفرنسية بنفس المتغيّرات
const I18n = vm.runInNewContext(read('i18n.js') + '\n;I18n', {});
const appSrc = read('app.js');
const keys = new Set();
for (const m of appSrc.matchAll(/(?<![\w$])_\('((?:[^'\\\n]|\\.)*)'/g)) keys.add(m[1]);
for (const m of html.matchAll(/<[^>]*\bdata-i18n(?=[\s>])[^>]*>([^<]*)</g)) if (m[1].trim()) keys.add(m[1].trim());
for (const tag of html.match(/<[^>]*data-i18n-attr="[^"]*"[^>]*>/g) || []) {
  for (const a of tag.match(/data-i18n-attr="([^"]+)"/)[1].split(',')) {
    const v = tag.match(new RegExp(`\\s${a.trim()}="([^"]*)"`));
    if (v) keys.add(v[1]);
  }
}
const vars = s => (s.match(/\{\w+\}/g) || []).sort().join();
for (const lang of ['en', 'fr']) {
  const d = I18n.DICT[lang];
  for (const k of keys) {
    if (!d[k]) errors.push(`ترجمة ${lang} ناقصة: ${k.slice(0, 50)}`);
    else if (vars(k) !== vars(d[k])) errors.push(`متغيرات الترجمة ${lang} لا تطابق الأصل: ${k.slice(0, 50)}`);
  }
  for (const k of Object.keys(d)) if (!keys.has(k)) warnings.push(`مفتاح ترجمة غير مستخدم (${lang}): ${k.slice(0, 40)}`);
}
if (!/const COMMUNITY_URL = 'https:\/\/chat\.whatsapp\.com\//.test(appSrc)) warnings.push('رابط مجتمع واتساب غير مضاف بعد (COMMUNITY_URL في أول app.js)');

warnings.forEach(w => console.log(`::warning::${w}`));
errors.forEach(e => console.log(`::error::${e}`));
console.log(errors.length ? `فشل الفحص: ${errors.length} خطأ` : `نجح الفحص (${root})`);
process.exit(errors.length ? 1 : 0);
