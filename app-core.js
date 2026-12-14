'use strict';

/* منصة المسلم — المرحلة 2: القرّاء والتشغيل */

const APP_VERSION = 'V2.7.0'; // رقم إصدار التطبيق.

const API = 'https://www.mp3quran.net/api/v3';

const CACHE_TTL = 7 * 864e5; // أسبوع: قوائم القرّاء والسور تُجلب مرة واحدة فقط لتوفير البيانات

const $ = id => document.getElementById(id);

const _ = I18n.t; // ترجمة: النص العربي هو المفتاح (انظر i18n.js)

const el = {
  reciterList: $('reciterList'), reciter: $('reciterInput'), surah: $('surahSelect'), random: $('randomBtn'),
  play: $('playBtn'), seek: $('seekBar'), cur: $('tCur'), dur: $('tDur'),
  nowSurah: $('nowSurah'), nowReciter: $('nowReciter'),
  title: $('surahTitle'), info: $('surahInfo'), ayahs: $('ayahsContainer'), toast: $('toast'),
  prev: $('prevBtn'), next: $('nextBtn'), repeat: $('repeatBtn'),
  trans: $('translationToggle'), reader: $('reader'), install: $('installBtn'),
  riwaya: $('riwayaSelect'), searchBtn: $('searchBtn'), searchDialog: $('searchDialog'),
  langBtn: $('langBtn'), fontBtn: $('fontBtn'), fontRange: $('fontRange'),
  download: $('downloadBtn'), offline: $('offlineBtn'), savedBtn: $('savedBtn'), saved: $('savedDialog'),
  avatar: $('avatar'), credit: $('avatarCredit'), creditLink: $('avatarLink'),
  dlDialog: $('dlDialog'), dlBox: $('dlBox'), dlBar: $('dlProgress'), dlText: $('dlText'), dlCancel: $('dlCancel'),
  player: document.querySelector('.player'), basmala: $('basmala')
};

const audio = PlayerCore.element; // عنصر الصوت الوحيد للتطبيق (player-core.js)

const state = { reciters: [], suwar: new Map(), reciter: null, avail: new Set(), surah: null };

const reciterBox = Combobox(el.reciter, el.reciterList, {
  onSelect: v => changeReciter(+v), emptyText: () => _('لا يوجد قارئ بهذا الاسم')
});