// فحص سريع للمشروع قبل النشر: node tools/check.mjs [مجلد]
// يعمل بلا أي اعتماديات، ويُستخدم أيضاً داخل GitHub Actions.
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';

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

warnings.forEach(w => console.log(`::warning::${w}`));
errors.forEach(e => console.log(`::error::${e}`));
console.log(errors.length ? `فشل الفحص: ${errors.length} خطأ` : `نجح الفحص (${root})`);
process.exit(errors.length ? 1 : 0);
