'use strict';
/* مشغل القرآن الكريم — اللغات: العربية (الأصل) والإنجليزية والفرنسية
   النص العربي هو المفتاح: _('نص عربي') يعيد ترجمته بلغة الواجهة، والعربية تُعاد كما هي.
   لإضافة لغة: أضف إدخالاً في LANGS وقاموساً بنفس المفاتيح (يتحقق tools/check.mjs من اكتماله). */

const I18n = (() => {
  const LANGS = {
    // api = رمز اللغة في MP3Quran | tr = نسخة الترجمة في AlQuran Cloud | trLang = لغة الترجمة
    ar: { name: 'العربية', dir: 'rtl', locale: 'ar-EG', api: 'ar', tr: 'en.sahih', trLang: 'en', sep: '، ' },
    en: { name: 'English', dir: 'ltr', locale: 'en', api: 'eng', tr: 'en.sahih', trLang: 'en', sep: ', ' },
    fr: { name: 'Français', dir: 'ltr', locale: 'fr', api: 'fr', tr: 'fr.hamidullah', trLang: 'fr', sep: ', ' }
  };
  const STORE = 'qp:lang';

  const EN = {
    'مشغل القرآن الكريم': 'Holy Quran Player',
    'مشغل القرآن الكريم: استمع إلى تلاوات أكثر من 200 قارئ، واقرأ النص العثماني والترجمة، وحمّل السور للاستماع دون إنترنت.':
      'Holy Quran Player: listen to recitations by 200+ reciters, read the Uthmani text with translation, and download surahs to listen offline.',
    'تثبيت': 'Install', 'التطبيق': 'app', 'على جهازك': 'on your device',
    'بحث في آيات القرآن الكريم': 'Search the Quran', 'بحث في الآيات': 'Search verses',
    'اللغة': 'Language',
    'مجتمع واتساب لمناقشة الإضافات وتحسين الموقع': 'WhatsApp community for suggestions and site improvements',
    'مجتمع واتساب': 'WhatsApp community',
    'القارئ': 'Reciter', 'القرّاء': 'Reciters', 'السورة': 'Surah',
    'قارئ وسورة عشوائيان': 'Random reciter & surah',
    'الترجمة الإنجليزية': 'English translation', 'إظهار الترجمة': 'Show translation', 'الإنجليزية': 'English', 'الفرنسية': 'French', 'لغة الترجمة': 'Translation language',
    'رواية النص': 'Text riwaya', 'رواية النص: تلقائي': 'Text riwaya: automatic',
    'حفص عن عاصم': 'Hafs ‘an ‘Asim', 'ورش عن نافع': 'Warsh ‘an Nafi‘',
    'المشغل': 'Player', 'الصورة: ويكيبيديا': 'Image: Wikipedia',
    'السور المحفوظة للاستماع دون إنترنت': 'Surahs saved for offline listening',
    'موضع التشغيل': 'Playback position',
    'تكرار السورة': 'Repeat surah', 'السورة السابقة': 'Previous surah', 'السورة التالية': 'Next surah',
    'تحميل السورة': 'Download surahs',
    'إلغاء': 'Cancel', 'إغلاق': 'Close',
    'اكتب جزءاً من الآية…': 'Type part of the verse…', 'نص البحث': 'Search text',
    'اختر آية لبدء التلاوة منها بصوت القارئ الحالي. الانتقال دقيق للقرّاء الذين لهم توقيت رسمي في MP3Quran، وتقريبي لغيرهم.':
      'Pick a verse to start the recitation from it with the current reciter. Jumping is exact for reciters with official timing on MP3Quran, and approximate for the others.',
    'تنزيل السور': 'Download surahs',
    'ملفات MP3 على جهازي': 'MP3 files on my device',
    'حفظ داخل التطبيق (للاستماع دون إنترنت)': 'Save inside the app (listen offline)',
    'ابحث في السور…': 'Search surahs…', 'بحث في السور': 'Search in surahs',
    'تحديد الكل': 'Select all', 'إلغاء التحديد': 'Clear selection',
    'عند البحث يحدّد «تحديد الكل» نتائج البحث فقط. وقد يطلب المتصفح السماح بتنزيل ملفات متعددة.':
      'While searching, “Select all” selects only the results. Your browser may ask permission to download multiple files.',
    'ابدأ التنزيل': 'Start download',
    'المحفوظات للاستماع دون إنترنت': 'Saved for offline listening', 'حذف الكل': 'Delete all',
    'لمناقشة الإضافات والنقائص وتحسين الموقع': 'To discuss features, shortcomings and how to improve the site',
    'انضم إلى مجتمعنا على واتساب': 'Join our WhatsApp community',
    'حجم خط القرآن': 'Quran text size', 'تصغير الخط': 'Smaller text', 'تكبير الخط': 'Larger text', 'إعادة الضبط': 'Reset',

    'لا يوجد قارئ بهذا الاسم': 'No reciter with this name',
    'ابحث عن قارئ أو اختره من القائمة': 'Search for a reciter or pick from the list',
    'اختر السورة': 'Choose a surah', 'إيقاف مؤقت': 'Pause', 'تشغيل': 'Play',
    'اختر قارئاً': 'Choose a reciter', 'اختر سورة': 'Choose a surah',
    'سورة {name}': 'Surah {name}', 'مكية': 'Meccan', 'مدنية': 'Medinan', 'ترتيبها {n}': 'No. {n}',
    'التحميل بطيء من خادم هذا القارئ. إن استمر البطء جرّب قارئاً آخر.': 'Loading is slow from this reciter’s server. If it continues, try another reciter.',
    'اضغط زر التشغيل للبدء.': 'Press the play button to start.',
    'تعذّر تشغيل الصوت. جرّب سورة أو قارئاً آخر.': 'The audio could not be played. Try another surah or reciter.',
    'نص {name}': 'Text: {name}',
    '(رواية القارئ غير متوفرة نصاً)': '(the reciter’s riwaya text is not available)',
    'إعادة المحاولة': 'Retry',
    'آية واحدة': '1 ayah', '{n} آيات': '{n} ayahs',
    'جارٍ تحميل النص…': 'Loading text…',
    'تعذّر تحميل نص ورش، عُرض نص حفص.': 'Could not load the Warsh text; showing Hafs.',
    'تعذّر تحميل نص السورة.': 'Could not load the surah text.',
    'لا يوجد اتصال بالإنترنت.': 'No internet connection.',
    'الترجمة بترقيم حفص ولا تطابق عدد آيات هذه السورة في الرواية المعروضة.':
      'The translation follows Hafs numbering and does not match this surah’s verse count in the displayed riwaya.',
    'تعذّر تحميل الترجمة.': 'Could not load the translation.',
    'اختر سورة أولاً.': 'Choose a surah first.',
    'القرآن الكريم': 'The Holy Quran',
    'م.ب': 'MB',
    'حذف السورة من المحفوظات': 'Remove surah from saved',
    'حفظ السورة للاستماع دون إنترنت': 'Save surah for offline listening',
    'محفوظة للاستماع دون إنترنت: اضغط للحذف': 'Saved for offline: tap to remove',
    'حفظ للاستماع دون إنترنت': 'Save for offline listening',
    '٪': '%',
    'هناك تنزيل جارٍ. انتظر انتهاءه أو ألغِه.': 'A download is in progress. Wait for it to finish or cancel it.',
    'أُلغي التنزيل.': 'Download cancelled.',
    'مساحة التخزين ممتلئة. احذف بعض المحفوظات ثم أعد المحاولة.': 'Storage is full. Delete some saved surahs and try again.',
    'تعذّر التنزيل: لم يسمح الخادم بالتنزيل من هذا الموقع.': 'Download failed: the server does not allow downloads from this site.',
    'تعذّر إكمال التنزيل. أعد المحاولة.': 'The download could not be completed. Try again.',
    'اكتمل تنزيل {n} سورة قبل التوقف.': '{n} surah(s) were downloaded before stopping.',
    'الحفظ دون إنترنت يتطلب فتح الموقع عبر HTTPS.': 'Offline saving requires opening the site over HTTPS.',
    'حُذفت السورة من المحفوظات.': 'Surah removed from saved.',
    'حُفظت السورة. ستعمل دون إنترنت.': 'Surah saved. It will work offline.',
    '{n} سورة محفوظة، {size}': '{n} saved surah(s), {size}',
    '. المتاح في المتصفح: {size}': '. Available in the browser: {size}',
    'تعذّر العثور على القارئ في القائمة.': 'Reciter not found in the list.',
    'حذف': 'Delete',
    'تُحفظ ملفات MP3 في مجلد التنزيلات الافتراضي لجهازك.': 'MP3 files are saved to your device’s default Downloads folder.',
    'مجلد تنزيل ملفات MP3: {name}': 'MP3 download folder: {name}',
    'ملفات MP3 تُحفظ في مجلد التنزيلات. يمكنك اختيار مجلد خاص:': 'MP3 files are saved to Downloads. You can choose a custom folder:',
    'تغيير المجلد': 'Change folder', 'اختيار مجلد': 'Choose folder', 'إلغاء المجلد': 'Remove folder',
    'اختر القارئ أولاً، ثم اختر الآية.': 'Choose a reciter first, then pick the verse.',
    'هذه السورة غير متاحة لدى القارئ الحالي. اختر قارئاً آخر.': 'This surah is not available for the current reciter. Choose another reciter.',
    'اكتب حرفين على الأقل.': 'Type at least two letters.',
    'اكتب جزءاً من الآية. لا يلزم التشكيل ولا دقة الهمزات.': 'Type part of the verse. Diacritics and exact hamza forms are not required.',
    'لا نتائج. جرّب كلمة أقصر.': 'No results. Try a shorter word.',
    '{n} نتيجة': '{n} result(s)',
    '(تُعرض أول {n})': '(showing the first {n})',
    '{name} — الآية {n}': '{name} — verse {n}',
    'تعذّر فتح نافذة البحث. حدّث الصفحة ثم أعد المحاولة.': 'Could not open the search window. Refresh the page and try again.',
    'جارٍ تجهيز فهرس البحث (يُحمَّل مرة واحدة ثم يُحفظ على جهازك)…': 'Preparing the search index (downloaded once, then kept on your device)…',
    'تعذّر تحميل فهرس البحث. أعد المحاولة بعد قليل.': 'Could not load the search index. Try again shortly.',
    'يحتاج البحث إلى اتصال بالإنترنت في أول استخدام فقط.': 'Search needs an internet connection the first time only.',
    '{n} سورة محددة من {total}': '{n} of {total} surahs selected',
    'لم تُحدَّد أي سورة.': 'No surah selected.',
    'اختر قارئاً أولاً.': 'Choose a reciter first.',
    'القارئ: {name}': 'Reciter: {name}',
    'محفوظة': 'Saved',
    'لم يسمح الخادم بالتنزيل المباشر. فُتح الملف في تبويب جديد لتحفظه منه.': 'The server does not allow direct download. The file opened in a new tab so you can save it from there.',
    'اكتمل تنزيل {ok} من {total}': 'Downloaded {ok} of {total}',
    '. تعذّر: {list}.': '. Failed: {list}.',
    '. المجلد: {name}': '. Folder: {name}',
    'الحفظ داخل التطبيق يتطلب فتح الموقع عبر HTTPS.': 'Saving inside the app requires opening the site over HTTPS.',
    'ستُنزَّل {n} سورة، وقد يتجاوز حجمها عدة غيغابايتات. المتابعة؟': '{n} surahs will be downloaded; the size may exceed several gigabytes. Continue?',
    'ق': 'Q',
    'هذه السورة غير متاحة لهذا القارئ. اختر سورة أخرى.': 'This surah is not available for this reciter. Choose another surah.',
    'اختر قارئاً وسورة، أو اضغط «قارئ وسورة عشوائيان».': 'Choose a reciter and a surah, or press “Random reciter & surah”.',
    'تعذّر تحميل الملف الصوتي. جرّب سورة أو قارئاً آخر.': 'The audio file could not be loaded. Try another surah or reciter.',
    'حذف كل السور المحفوظة للاستماع دون إنترنت؟': 'Delete all surahs saved for offline listening?',
    'يتوفر إصدار جديد من التطبيق. أعد تحميل الصفحة بعد انتهاء التلاوة.': 'A new version is available. Reload the page after the recitation ends.',
    'إصدار التطبيق: {v}': 'App version: {v}',
    'انقطع الاتصال. يعمل التطبيق بما هو محفوظ على جهازك.': 'Connection lost. The app works with what is saved on your device.',
    'عاد الاتصال بالإنترنت.': 'Back online.',
    'جارٍ تحميل القرّاء…': 'Loading reciters…',
    'تعذّر تحميل القرّاء': 'Could not load reciters',
    'تعذّر تحميل قائمة القرّاء. أعد تحميل الصفحة بعد قليل.': 'Could not load the reciters list. Reload the page shortly.',
    'اختر قارئاً وسورة للبدء': 'Choose a reciter and a surah to begin',
    'أقسام المنصة': 'Platform sections',
    'القرآن الكريم': 'Quran',
    'البث المباشر': 'Live radio',
    'الدروس': 'Lessons',
    'الحلقات': 'Episodes',
    'المكتبة الصوتية': 'Audio library',
    'منصة صوتية إسلامية': 'Islamic audio platform',
    'استمع وتعلّم': 'Listen and learn',
    'مصادر صوتية في واجهة موحّدة': 'Audio resources in one unified interface',
    'اختر قسماً للبدء': 'Choose a section to begin',
    'محطات البث المباشر': 'Live radio stations',
    'استمع إلى إذاعات القرآن المتاحة عبر الإنترنت': 'Listen to Quran radio stations online',
    'تحديث': 'Refresh',
    'الدروس والتفاسير': 'Lessons and tafsir',
    'محتوى تعليمي صوتي من فهرس MP3Quran': 'Educational audio from the MP3Quran catalogue',
    'الحلقات الصوتية': 'Audio episodes',
    'سلاسل وبرامج صوتية متاحة للاستماع': 'Audio series and programmes',
    'تلاوات مرتّبة حسب القارئ والرواية': 'Recitations organised by reciter and riwayah',
    'ابحث عن قارئ أو رواية…': 'Search for a reciter or riwayah…',
    'البحث في المكتبة الصوتية': 'Search the audio library',
    'مشغل المنصة الصوتية': 'Platform audio player',
    'لم يتم اختيار مقطع صوتي': 'No audio selected',
    'اختر محطة أو درساً أو حلقة أو تلاوة': 'Choose a station, lesson, episode or recitation',
    'تشغيل': 'Play',
    'استمع الآن': 'Listen now',
    'عرض المحتوى': 'Browse content',
    'لا توجد عناصر متاحة حالياً.': 'No items are currently available.',
    'جارٍ تحميل المحتوى الصوتي…': 'Loading audio content…',
    'تعذّر تحميل المحتوى. تحقق من الاتصال ثم أعد المحاولة.': 'Could not load content. Check your connection and try again.',
    'البث غير متاح أو لا يدعم المتصفح هذا النوع من الصوت.': 'The stream is unavailable or this audio format is not supported.',
    'جارٍ تحميل عناصر السلسلة…': 'Loading series items…',
    'لا توجد حلقات مسجلة لهذه السلسلة.': 'No recorded items are available for this series.',
    'جارٍ تحميل السور المتاحة…': 'Loading available surahs…',
    'السورة': 'Surah',
    'المصدر: MP3Quran': 'Source: MP3Quran',
    'لم يتم العثور على نتائج.': 'No results found.',
    'تعذر تشغيل هذا المقطع. اختر عنصراً آخر.': 'Could not play this item. Choose another one.',
    'محطة إذاعية': 'Radio station',
    'درس صوتي': 'Audio lesson',
    'حلقة صوتية': 'Audio episode',
    'تلاوة': 'Recitation',
    'محتوى صوتي': 'Audio content',
    'إيقاف': 'Stop',
    'الرجوع 10 ثوانٍ': 'Back 10 seconds',
    'التقديم 10 ثوانٍ': 'Forward 10 seconds'
  };

  const FR = {
    'مشغل القرآن الكريم': 'Lecteur du Saint Coran',
    'مشغل القرآن الكريم: استمع إلى تلاوات أكثر من 200 قارئ، واقرأ النص العثماني والترجمة، وحمّل السور للاستماع دون إنترنت.':
      'Lecteur du Saint Coran : écoutez les récitations de plus de 200 récitateurs, lisez le texte othmanien avec sa traduction et téléchargez les sourates pour les écouter hors ligne.',
    'تثبيت': 'Installer', 'التطبيق': 'l’application', 'على جهازك': 'sur votre appareil',
    'بحث في آيات القرآن الكريم': 'Rechercher dans le Coran', 'بحث في الآيات': 'Rechercher des versets',
    'اللغة': 'Langue',
    'مجتمع واتساب لمناقشة الإضافات وتحسين الموقع': 'Communauté WhatsApp pour les suggestions et l’amélioration du site',
    'مجتمع واتساب': 'Communauté WhatsApp',
    'القارئ': 'Récitateur', 'القرّاء': 'Récitateurs', 'السورة': 'Sourate',
    'قارئ وسورة عشوائيان': 'Récitateur et sourate au hasard',
    'الترجمة الإنجليزية': 'Traduction française', 'إظهار الترجمة': 'Afficher la traduction', 'الإنجليزية': 'Anglais', 'الفرنسية': 'Français', 'لغة الترجمة': 'Langue de traduction',
    'رواية النص': 'Riwaya du texte', 'رواية النص: تلقائي': 'Riwaya du texte : automatique',
    'حفص عن عاصم': 'Hafs ‘an ‘Asim', 'ورش عن نافع': 'Warsh ‘an Nafi‘',
    'المشغل': 'Lecteur', 'الصورة: ويكيبيديا': 'Image : Wikipédia',
    'السور المحفوظة للاستماع دون إنترنت': 'Sourates enregistrées pour l’écoute hors ligne',
    'موضع التشغيل': 'Position de lecture',
    'تكرار السورة': 'Répéter la sourate', 'السورة السابقة': 'Sourate précédente', 'السورة التالية': 'Sourate suivante',
    'تحميل السورة': 'Télécharger des sourates',
    'إلغاء': 'Annuler', 'إغلاق': 'Fermer',
    'اكتب جزءاً من الآية…': 'Saisissez une partie du verset…', 'نص البحث': 'Texte à rechercher',
    'اختر آية لبدء التلاوة منها بصوت القارئ الحالي. الانتقال دقيق للقرّاء الذين لهم توقيت رسمي في MP3Quran، وتقريبي لغيرهم.':
      'Choisissez un verset pour lancer la récitation à partir de celui-ci avec le récitateur actuel. Le saut est exact pour les récitateurs disposant d’un minutage officiel sur MP3Quran, et approximatif pour les autres.',
    'تنزيل السور': 'Télécharger des sourates',
    'ملفات MP3 على جهازي': 'Fichiers MP3 sur mon appareil',
    'حفظ داخل التطبيق (للاستماع دون إنترنت)': 'Enregistrer dans l’application (écoute hors ligne)',
    'ابحث في السور…': 'Rechercher une sourate…', 'بحث في السور': 'Rechercher dans les sourates',
    'تحديد الكل': 'Tout sélectionner', 'إلغاء التحديد': 'Tout désélectionner',
    'عند البحث يحدّد «تحديد الكل» نتائج البحث فقط. وقد يطلب المتصفح السماح بتنزيل ملفات متعددة.':
      'Pendant une recherche, « Tout sélectionner » ne sélectionne que les résultats. Votre navigateur peut demander l’autorisation de télécharger plusieurs fichiers.',
    'ابدأ التنزيل': 'Lancer le téléchargement',
    'المحفوظات للاستماع دون إنترنت': 'Enregistrées pour l’écoute hors ligne', 'حذف الكل': 'Tout supprimer',
    'لمناقشة الإضافات والنقائص وتحسين الموقع': 'Pour discuter des ajouts, des manques et de l’amélioration du site',
    'انضم إلى مجتمعنا على واتساب': 'Rejoignez notre communauté WhatsApp',
    'حجم خط القرآن': 'Taille du texte coranique', 'تصغير الخط': 'Réduire le texte', 'تكبير الخط': 'Agrandir le texte', 'إعادة الضبط': 'Réinitialiser',

    'لا يوجد قارئ بهذا الاسم': 'Aucun récitateur de ce nom',
    'ابحث عن قارئ أو اختره من القائمة': 'Recherchez un récitateur ou choisissez-le dans la liste',
    'اختر السورة': 'Choisir une sourate', 'إيقاف مؤقت': 'Pause', 'تشغيل': 'Lecture',
    'اختر قارئاً': 'Choisir un récitateur', 'اختر سورة': 'Choisir une sourate',
    'سورة {name}': 'Sourate {name}', 'مكية': 'Mecquoise', 'مدنية': 'Médinoise', 'ترتيبها {n}': 'n° {n}',
    'التحميل بطيء من خادم هذا القارئ. إن استمر البطء جرّب قارئاً آخر.': 'Chargement lent depuis le serveur de ce récitateur. Si cela persiste, essayez un autre récitateur.',
    'اضغط زر التشغيل للبدء.': 'Appuyez sur Lecture pour commencer.',
    'تعذّر تشغيل الصوت. جرّب سورة أو قارئاً آخر.': 'Impossible de lire l’audio. Essayez une autre sourate ou un autre récitateur.',
    'نص {name}': 'Texte : {name}',
    '(رواية القارئ غير متوفرة نصاً)': '(texte de la riwaya du récitateur indisponible)',
    'إعادة المحاولة': 'Réessayer',
    'آية واحدة': '1 verset', '{n} آيات': '{n} versets',
    'جارٍ تحميل النص…': 'Chargement du texte…',
    'تعذّر تحميل نص ورش، عُرض نص حفص.': 'Impossible de charger le texte de Warsh ; le texte de Hafs est affiché.',
    'تعذّر تحميل نص السورة.': 'Impossible de charger le texte de la sourate.',
    'لا يوجد اتصال بالإنترنت.': 'Pas de connexion Internet.',
    'الترجمة بترقيم حفص ولا تطابق عدد آيات هذه السورة في الرواية المعروضة.':
      'La traduction suit la numérotation de Hafs et ne correspond pas au nombre de versets de cette sourate dans la riwaya affichée.',
    'تعذّر تحميل الترجمة.': 'Impossible de charger la traduction.',
    'اختر سورة أولاً.': 'Choisissez d’abord une sourate.',
    'القرآن الكريم': 'Le Saint Coran',
    'م.ب': 'Mo',
    'حذف السورة من المحفوظات': 'Retirer la sourate des enregistrées',
    'حفظ السورة للاستماع دون إنترنت': 'Enregistrer la sourate pour l’écoute hors ligne',
    'محفوظة للاستماع دون إنترنت: اضغط للحذف': 'Enregistrée hors ligne : appuyez pour retirer',
    'حفظ للاستماع دون إنترنت': 'Enregistrer pour l’écoute hors ligne',
    '٪': '%',
    'هناك تنزيل جارٍ. انتظر انتهاءه أو ألغِه.': 'Un téléchargement est en cours. Attendez sa fin ou annulez-le.',
    'أُلغي التنزيل.': 'Téléchargement annulé.',
    'مساحة التخزين ممتلئة. احذف بعض المحفوظات ثم أعد المحاولة.': 'Stockage plein. Supprimez des sourates enregistrées puis réessayez.',
    'تعذّر التنزيل: لم يسمح الخادم بالتنزيل من هذا الموقع.': 'Échec du téléchargement : le serveur n’autorise pas les téléchargements depuis ce site.',
    'تعذّر إكمال التنزيل. أعد المحاولة.': 'Le téléchargement n’a pas pu aboutir. Réessayez.',
    'اكتمل تنزيل {n} سورة قبل التوقف.': '{n} sourate(s) téléchargée(s) avant l’arrêt.',
    'الحفظ دون إنترنت يتطلب فتح الموقع عبر HTTPS.': 'L’enregistrement hors ligne nécessite d’ouvrir le site en HTTPS.',
    'حُذفت السورة من المحفوظات.': 'Sourate retirée des enregistrées.',
    'حُفظت السورة. ستعمل دون إنترنت.': 'Sourate enregistrée. Elle fonctionnera hors ligne.',
    '{n} سورة محفوظة، {size}': '{n} sourate(s) enregistrée(s), {size}',
    '. المتاح في المتصفح: {size}': '. Disponible dans le navigateur : {size}',
    'تعذّر العثور على القارئ في القائمة.': 'Récitateur introuvable dans la liste.',
    'حذف': 'Supprimer',
    'تُحفظ ملفات MP3 في مجلد التنزيلات الافتراضي لجهازك.': 'Les fichiers MP3 sont enregistrés dans le dossier Téléchargements par défaut de votre appareil.',
    'مجلد تنزيل ملفات MP3: {name}': 'Dossier de téléchargement des MP3 : {name}',
    'ملفات MP3 تُحفظ في مجلد التنزيلات. يمكنك اختيار مجلد خاص:': 'Les fichiers MP3 sont enregistrés dans Téléchargements. Vous pouvez choisir un dossier dédié :',
    'تغيير المجلد': 'Changer de dossier', 'اختيار مجلد': 'Choisir un dossier', 'إلغاء المجلد': 'Retirer le dossier',
    'اختر القارئ أولاً، ثم اختر الآية.': 'Choisissez d’abord un récitateur, puis le verset.',
    'هذه السورة غير متاحة لدى القارئ الحالي. اختر قارئاً آخر.': 'Cette sourate n’est pas disponible chez ce récitateur. Choisissez-en un autre.',
    'اكتب حرفين على الأقل.': 'Saisissez au moins deux lettres.',
    'اكتب جزءاً من الآية. لا يلزم التشكيل ولا دقة الهمزات.': 'Saisissez une partie du verset. Les voyelles et la forme exacte du hamza ne sont pas nécessaires.',
    'لا نتائج. جرّب كلمة أقصر.': 'Aucun résultat. Essayez un mot plus court.',
    '{n} نتيجة': '{n} résultat(s)',
    '(تُعرض أول {n})': '(affichage des {n} premiers)',
    '{name} — الآية {n}': '{name} — verset {n}',
    'تعذّر فتح نافذة البحث. حدّث الصفحة ثم أعد المحاولة.': 'Impossible d’ouvrir la recherche. Actualisez la page puis réessayez.',
    'جارٍ تجهيز فهرس البحث (يُحمَّل مرة واحدة ثم يُحفظ على جهازك)…': 'Préparation de l’index de recherche (téléchargé une seule fois puis conservé sur votre appareil)…',
    'تعذّر تحميل فهرس البحث. أعد المحاولة بعد قليل.': 'Impossible de charger l’index de recherche. Réessayez dans un instant.',
    'يحتاج البحث إلى اتصال بالإنترنت في أول استخدام فقط.': 'La recherche nécessite une connexion Internet à la première utilisation seulement.',
    '{n} سورة محددة من {total}': '{n} sourate(s) sélectionnée(s) sur {total}',
    'لم تُحدَّد أي سورة.': 'Aucune sourate sélectionnée.',
    'اختر قارئاً أولاً.': 'Choisissez d’abord un récitateur.',
    'القارئ: {name}': 'Récitateur : {name}',
    'محفوظة': 'Enregistrée',
    'لم يسمح الخادم بالتنزيل المباشر. فُتح الملف في تبويب جديد لتحفظه منه.': 'Le serveur n’autorise pas le téléchargement direct. Le fichier s’est ouvert dans un nouvel onglet pour que vous l’enregistriez.',
    'اكتمل تنزيل {ok} من {total}': '{ok} sur {total} téléchargée(s)',
    '. تعذّر: {list}.': '. Échec : {list}.',
    '. المجلد: {name}': '. Dossier : {name}',
    'الحفظ داخل التطبيق يتطلب فتح الموقع عبر HTTPS.': 'L’enregistrement dans l’application nécessite d’ouvrir le site en HTTPS.',
    'ستُنزَّل {n} سورة، وقد يتجاوز حجمها عدة غيغابايتات. المتابعة؟': '{n} sourates vont être téléchargées ; la taille peut dépasser plusieurs Go. Continuer ?',
    'ق': 'Q',
    'هذه السورة غير متاحة لهذا القارئ. اختر سورة أخرى.': 'Cette sourate n’est pas disponible pour ce récitateur. Choisissez une autre sourate.',
    'اختر قارئاً وسورة، أو اضغط «قارئ وسورة عشوائيان».': 'Choisissez un récitateur et une sourate, ou appuyez sur « Récitateur et sourate au hasard ».',
    'تعذّر تحميل الملف الصوتي. جرّب سورة أو قارئاً آخر.': 'Impossible de charger le fichier audio. Essayez une autre sourate ou un autre récitateur.',
    'حذف كل السور المحفوظة للاستماع دون إنترنت؟': 'Supprimer toutes les sourates enregistrées pour l’écoute hors ligne ?',
    'يتوفر إصدار جديد من التطبيق. أعد تحميل الصفحة بعد انتهاء التلاوة.': 'Une nouvelle version est disponible. Rechargez la page après la fin de la récitation.',
    'إصدار التطبيق: {v}': 'Version de l’application : {v}',
    'انقطع الاتصال. يعمل التطبيق بما هو محفوظ على جهازك.': 'Connexion perdue. L’application fonctionne avec ce qui est enregistré sur votre appareil.',
    'عاد الاتصال بالإنترنت.': 'Connexion rétablie.',
    'جارٍ تحميل القرّاء…': 'Chargement des récitateurs…',
    'تعذّر تحميل القرّاء': 'Récitateurs indisponibles',
    'تعذّر تحميل قائمة القرّاء. أعد تحميل الصفحة بعد قليل.': 'Impossible de charger la liste des récitateurs. Rechargez la page dans un instant.',
    'اختر قارئاً وسورة للبدء': 'Choisissez un récitateur et une sourate pour commencer',
    'أقسام المنصة': 'Sections de la plateforme',
    'القرآن الكريم': 'Coran',
    'البث المباشر': 'Radio en direct',
    'الدروس': 'Cours',
    'الحلقات': 'Épisodes',
    'المكتبة الصوتية': 'Bibliothèque audio',
    'منصة صوتية إسلامية': 'Plateforme audio islamique',
    'استمع وتعلّم': 'Écouter et apprendre',
    'مصادر صوتية في واجهة موحّدة': 'Des ressources audio dans une interface unifiée',
    'اختر قسماً للبدء': 'Choisissez une rubrique pour commencer',
    'محطات البث المباشر': 'Stations de radio en direct',
    'استمع إلى إذاعات القرآن المتاحة عبر الإنترنت': 'Écoutez les radios coraniques en ligne',
    'تحديث': 'Actualiser',
    'الدروس والتفاسير': 'Cours et exégèses',
    'محتوى تعليمي صوتي من فهرس MP3Quran': 'Contenu éducatif audio du catalogue MP3Quran',
    'الحلقات الصوتية': 'Épisodes audio',
    'سلاسل وبرامج صوتية متاحة للاستماع': 'Séries et émissions audio',
    'تلاوات مرتّبة حسب القارئ والرواية': 'Récitations classées par récitant et lecture',
    'ابحث عن قارئ أو رواية…': 'Rechercher un récitant ou une lecture…',
    'البحث في المكتبة الصوتية': 'Rechercher dans la bibliothèque audio',
    'مشغل المنصة الصوتية': 'Lecteur audio de la plateforme',
    'لم يتم اختيار مقطع صوتي': 'Aucun audio sélectionné',
    'اختر محطة أو درساً أو حلقة أو تلاوة': 'Choisissez une radio, un cours, un épisode ou une récitation',
    'تشغيل': 'Lire',
    'استمع الآن': 'Écouter',
    'عرض المحتوى': 'Voir le contenu',
    'لا توجد عناصر متاحة حالياً.': 'Aucun élément disponible pour le moment.',
    'جارٍ تحميل المحتوى الصوتي…': 'Chargement du contenu audio…',
    'تعذّر تحميل المحتوى. تحقق من الاتصال ثم أعد المحاولة.': 'Impossible de charger le contenu. Vérifiez votre connexion et réessayez.',
    'البث غير متاح أو لا يدعم المتصفح هذا النوع من الصوت.': 'Le flux est indisponible ou ce format audio n’est pas pris en charge.',
    'جارٍ تحميل عناصر السلسلة…': 'Chargement des éléments de la série…',
    'لا توجد حلقات مسجلة لهذه السلسلة.': 'Aucun élément enregistré pour cette série.',
    'جارٍ تحميل السور المتاحة…': 'Chargement des sourates disponibles…',
    'السورة': 'Sourate',
    'المصدر: MP3Quran': 'Source : MP3Quran',
    'لم يتم العثور على نتائج.': 'Aucun résultat trouvé.',
    'تعذر تشغيل هذا المقطع. اختر عنصراً آخر.': 'Impossible de lire cet élément. Choisissez-en un autre.',
    'محطة إذاعية': 'Station de radio',
    'درس صوتي': 'Cours audio',
    'حلقة صوتية': 'Épisode audio',
    'تلاوة': 'Récitation',
    'محتوى صوتي': 'Contenu audio',
    'إيقاف': 'Arrêter',
    'الرجوع 10 ثوانٍ': 'Reculer de 10 secondes',
    'التقديم 10 ثوانٍ': 'Avancer de 10 secondes'
  };

  const DICT = { en: EN, fr: FR };

  function detect() {
    try { const s = localStorage.getItem(STORE); if (LANGS[s]) return s; } catch { /* تجاهل */ }
    return 'ar';
  }
  let lang = detect();
  const listeners = [];

  function t(msg, vars) {
    let s = lang === 'ar' ? msg : (DICT[lang][msg] !== undefined ? DICT[lang][msg] : msg);
    if (vars) s = s.replace(/\{(\w+)\}/g, (m, k) => (vars[k] !== undefined ? vars[k] : m));
    return s;
  }
  const num = n => Number(n).toLocaleString(LANGS[lang].locale);

  // ترجمة العناصر الثابتة في الصفحة: data-i18n (النص) وdata-i18n-attr (خصائص مثل aria-label وplaceholder)
  function applyStatic(root = document) {
    root.querySelectorAll('[data-i18n]').forEach(e => {
      if (e._src === undefined) e._src = e.textContent.trim();
      e.textContent = t(e._src);
    });
    root.querySelectorAll('[data-i18n-attr]').forEach(e => {
      if (!e._attrSrc) {
        e._attrSrc = {};
        e.dataset.i18nAttr.split(',').map(a => a.trim()).forEach(a => { e._attrSrc[a] = e.getAttribute(a); });
      }
      Object.keys(e._attrSrc).forEach(a => e.setAttribute(a, t(e._attrSrc[a])));
    });
  }

  function applyDir() {
    document.documentElement.lang = lang;
    document.documentElement.dir = LANGS[lang].dir;
  }

  function setLang(code) {
    if (!LANGS[code]) return;
    lang = code;
    try { localStorage.setItem(STORE, code); } catch { /* تجاهل */ }
    applyDir();
    applyStatic();
    listeners.forEach(f => f(code));
  }

  return {
    LANGS, DICT, t, num, applyStatic, setLang,
    init() { applyDir(); applyStatic(); },
    onChange(f) { listeners.push(f); },
    get lang() { return lang; },
    get info() { return LANGS[lang]; },
    get sep() { return LANGS[lang].sep; },
    localeOf(api) { const l = Object.values(LANGS).find(x => x.api === api); return l ? l.locale : 'ar'; }
  };
})();
