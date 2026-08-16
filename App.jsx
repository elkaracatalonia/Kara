import React, { useState, useEffect, useMemo, useCallback } from "react";
import {
  Sun, CalendarDays, Landmark, ArrowLeftRight, Search as SearchIcon, ListChecks,
  Settings as SettingsIcon, X, Star, Plus, Trash2, ChevronLeft, ChevronRight,
  Globe, Wifi, WifiOff, Printer, Clock, ScrollText, Bell, BellOff,
  Share2, Download,
} from "lucide-react";
import { storage } from "./lib/storage";
import { initNativeChrome, registerBackButton, watchNetwork, scheduleEventNotification, cancelEventNotification, shareText, exportJSONFile } from "./lib/native";

/* ============================================================================
   KARA — Karamci Calendar & Hausa Historical Archive
   Created by Yahaya Karamci Dawanau

   This build merges the original Kalandar Karamci app (visual system, nav
   structure: Yau / Kalandar / Canza / Bincike / Al'amura, tri-calendar
   Hausa/Gregorian/Hijri conversion, personal events with categories, Ranar
   Hausa countdown, print support) with the expanded Kara feature set: a
   historical archive (Tarihi), Hausa states, chronicles, worldwide search,
   offline-first storage, and a multi-language framework.

   OFFICIAL MONTH LENGTHS (per creator)
   Fari 30, Garkuwa 30, Kima 30, Albarka 30, Biyar 29 (30 leap), Karamci 30,
   Bakwai 30, Yalwa 31, Tara 31, Goma 31, Kariya 31, Nagarta 31, plus Ranar
   Hausa — one intercalary day between Nagarta and Fari. Normal year = 365
   days, leap year = 366, matching the Gregorian leap rule exactly.

   HIJRI DATES
   Computed with the standard tabular (arithmetic) Islamic calendar, the
   same civil approximation used by most software calendars. It is not
   based on local moon-sighting, so it may differ by a day from a given
   community's observed calendar — noted in the About screen.
   ========================================================================== */

const KARAMCI_MONTHS = [
  { name: "Fari", len: 30 },
  { name: "Garkuwa", len: 30 },
  { name: "Kima", len: 30 },
  { name: "Albarka", len: 30 },
  { name: "Biyar", len: 29 }, // 30 in leap years
  { name: "Karamci", len: 30 },
  { name: "Bakwai", len: 30 },
  { name: "Yalwa", len: 31 },
  { name: "Tara", len: 31 },
  { name: "Goma", len: 31 },
  { name: "Kariya", len: 31 },
  { name: "Nagarta", len: 31 },
];
const RANAR_HAUSA_INDEX = 12;
const WEEKDAYS_HAUSA = ["Lahadi", "Litinin", "Talata", "Laraba", "Alhamis", "Jumma'a", "Asabar"]; // index = JS getDay()
const ANCHOR = { karamciYear: 1614, karamciMonth: 11, karamciDay: 3, gYear: 2026, gMonth: 7, gDay: 28 };

/* ---------------------------- Calendar engine ---------------------------- */
function isLeapKaramci(year) {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}
function leapCountUpTo(n) {
  if (n <= 0) return 0;
  return Math.floor(n / 4) - Math.floor(n / 100) + Math.floor(n / 400);
}
function totalDaysBeforeYear(year) {
  const n = year - 1;
  const leaps = leapCountUpTo(n);
  return leaps * 366 + (n - leaps) * 365;
}
function monthLength(monthIndex, leap) {
  if (monthIndex === 4) return leap ? 30 : 29;
  return KARAMCI_MONTHS[monthIndex].len;
}
function totalDaysBeforeMonth(year, monthIndex) {
  const leap = isLeapKaramci(year);
  let sum = 0;
  for (let i = 0; i < monthIndex; i++) sum += monthLength(i, leap);
  return sum;
}
function karamciDayNumber(year, monthIndex, day) {
  const base = totalDaysBeforeYear(year);
  if (monthIndex === RANAR_HAUSA_INDEX) return base + totalDaysBeforeMonth(year, 12) + 1;
  return base + totalDaysBeforeMonth(year, monthIndex) + day;
}
function dayNumberToKaramci(dayNum) {
  let year = Math.max(1, Math.floor(dayNum / 365.2425) + 1);
  while (totalDaysBeforeYear(year) >= dayNum) year--;
  while (totalDaysBeforeYear(year + 1) < dayNum) year++;
  const dayOfYear = dayNum - totalDaysBeforeYear(year);
  const leap = isLeapKaramci(year);
  let remaining = dayOfYear;
  for (let i = 0; i < 12; i++) {
    const len = monthLength(i, leap);
    if (remaining <= len) return { year, monthIndex: i, day: remaining };
    remaining -= len;
  }
  return { year, monthIndex: RANAR_HAUSA_INDEX, day: 1 };
}
function gregorianToJDN(y, m, d) {
  const a = Math.floor((14 - m) / 12);
  const y2 = y + 4800 - a;
  const m2 = m + 12 * a - 3;
  return d + Math.floor((153 * m2 + 2) / 5) + 365 * y2 + Math.floor(y2 / 4) - Math.floor(y2 / 100) + Math.floor(y2 / 400) - 32045;
}
function jdnToGregorian(jdn) {
  const a = jdn + 32044;
  const b = Math.floor((4 * a + 3) / 146097);
  const c = a - Math.floor((146097 * b) / 4);
  const d2 = Math.floor((4 * c + 3) / 1461);
  const e = c - Math.floor((1461 * d2) / 4);
  const m2 = Math.floor((5 * e + 2) / 153);
  const day = e - Math.floor((153 * m2 + 2) / 5) + 1;
  const month = m2 + 3 - 12 * Math.floor(m2 / 10);
  const year = 100 * b + d2 - 4800 + Math.floor(m2 / 10);
  return { year, month, day };
}
const EPOCH_OFFSET =
  gregorianToJDN(ANCHOR.gYear, ANCHOR.gMonth, ANCHOR.gDay) -
  karamciDayNumber(ANCHOR.karamciYear, ANCHOR.karamciMonth, ANCHOR.karamciDay);

function gregorianToKaramci(y, m, d) {
  return dayNumberToKaramci(gregorianToJDN(y, m, d) - EPOCH_OFFSET);
}
function karamciToGregorian(year, monthIndex, day) {
  return jdnToGregorian(karamciDayNumber(year, monthIndex, day) + EPOCH_OFFSET);
}
function weekdayOf(y, m, d) {
  return WEEKDAYS_HAUSA[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
}
function formatKaramci(k) {
  if (k.monthIndex === RANAR_HAUSA_INDEX) return `Ranar Hausa ${k.year}`;
  return `${k.day} ${KARAMCI_MONTHS[k.monthIndex].name} ${k.year}`;
}

/* ---------------------------- Hijri (tabular) engine ---------------------------- */
const HIJRI_MONTHS = ["Muharram", "Safar", "Rabi'ul Awwal", "Rabi'ul Thani", "Jumada al-Ula", "Jumada al-Thani", "Rajab", "Sha'aban", "Ramadan", "Shawwal", "Zul Qi'dah", "Zul Hijjah"];
function islamicToJDN(y, m, d) {
  return d + Math.ceil(29.5 * (m - 1)) + (y - 1) * 354 + Math.floor((3 + 11 * y) / 30) + 1948440 - 1;
}
function jdnToIslamic(jdn) {
  let year = Math.floor((30 * (jdn - 1948440) + 10646) / 10631);
  while (islamicToJDN(year + 1, 1, 1) <= jdn) year++;
  while (islamicToJDN(year, 1, 1) > jdn) year--;
  let month = 1;
  while (month < 12 && islamicToJDN(year, month + 1, 1) <= jdn) month++;
  const day = jdn - islamicToJDN(year, month, 1) + 1;
  return { year, month, day };
}
function gregorianToHijri(y, m, d) {
  return jdnToIslamic(gregorianToJDN(y, m, d));
}
function hijriToGregorian(y, m, d) {
  return jdnToGregorian(islamicToJDN(y, m, d));
}
function formatHijri(h) {
  return `${h.day} ${HIJRI_MONTHS[h.month - 1]} ${h.year} AH`;
}

/* --------------------------------- i18n ----------------------------------- */
const LANGUAGES = [
  { code: "en", name: "English", flag: "🇬🇧", rtl: false, full: true },
  { code: "ha", name: "Hausa", flag: "🇳🇬", rtl: false, full: true },
  { code: "fr", name: "Français", flag: "🇫🇷", rtl: false, full: true },
  { code: "ar", name: "العربية", flag: "🇸🇦", rtl: true, full: true },
  { code: "es", name: "Español", flag: "🇪🇸", rtl: false, full: true },
  { code: "zh", name: "中文", flag: "🇨🇳", rtl: false, full: true },
  { code: "hi", name: "हिन्दी", flag: "🇮🇳", rtl: false, full: false },
  { code: "bn", name: "বাংলা", flag: "🇧🇩", rtl: false, full: false },
  { code: "pt", name: "Português", flag: "🇵🇹", rtl: false, full: false },
  { code: "ru", name: "Русский", flag: "🇷🇺", rtl: false, full: false },
  { code: "id", name: "Indonesia", flag: "🇮🇩", rtl: false, full: false },
  { code: "ur", name: "اردو", flag: "🇵🇰", rtl: true, full: false },
  { code: "de", name: "Deutsch", flag: "🇩🇪", rtl: false, full: false },
  { code: "ja", name: "日本語", flag: "🇯🇵", rtl: false, full: false },
  { code: "ko", name: "한국어", flag: "🇰🇷", rtl: false, full: false },
  { code: "it", name: "Italiano", flag: "🇮🇹", rtl: false, full: false },
  { code: "tr", name: "Türkçe", flag: "🇹🇷", rtl: false, full: false },
  { code: "vi", name: "Tiếng Việt", flag: "🇻🇳", rtl: false, full: false },
];

const T = {
  en: { appName: "Kara", navYau: "Today", navKalandar: "Calendar", navTarihi: "History", navCanza: "Convert", navBincike: "Search", navAlamura: "Events", today: "Yau", weekday: "Weekday", normalYear: "Normal year", leapYear: "Leap year", jumpToYear: "Jump to Year", switchToHausa: "Hausa", switchToHijri: "Hijri", switchToGregorian: "Gregorian", gregorianDate: "Gregorian Date", hausaDate: "Hausa Date", hijriDate: "Islamic (Hijri) Date", convertBtn: "Canza", countdown: "Countdown to Ranar Hausa", days: "days", today2: "Today is Ranar Hausa!", states: "Hausa States", chronicles: "Chronicles", timeline: "Timeline", timelineHint: "Drag to explore Hausa history across the centuries", searchPlaceholder: "Search people, states, events…", noResults: "Babu sakamako", myEvents: "My events", favoritesTab: "Favorites", addEvent: "Kara Al'amari", eventTitle: "Title", eventDate: "Date", category: "Iri", description: "Description (optional)", repeatsYearly: "Yana maimaituwa kowace shekara", notifyMe: "Sanar da ni", save: "Ajiye", cancel: "Soke", noEvents: "Babu al'amura tukuna", settings: "Settings", language: "Harshe", online: "Online — content synchronized", offline: "Offline — everything on your device", about: "Game da Mu", createdBy: "An kirkiro shi da", print: "Buga", source: "Source", confidence: "Confidence", hausaBakwai: "Hausa Bakwai", banzaBakwai: "Banza Bakwai", langComingSoon: "Full translation coming soon — showing English.", close: "Close", karamciYear: "Karamci year", share: "Share", exportData: "Export My Data" },
  ha: { appName: "Kara", navYau: "Yau", navKalandar: "Kalandar", navTarihi: "Tarihi", navCanza: "Canza", navBincike: "Bincike", navAlamura: "Al'amura", today: "Yau", weekday: "Ranar Mako", normalYear: "Shekara ta yau da kullun", leapYear: "Shekara mai tsalle", jumpToYear: "Tafi Shekara", switchToHausa: "Canza zuwa Hausa", switchToHijri: "Canza zuwa Hijira", switchToGregorian: "Canza zuwa Miladiyya", gregorianDate: "Ranar Miladiyya", hausaDate: "Ranar Hausa (Karamci)", hijriDate: "Ranar Musulunci (Hijira)", convertBtn: "Canza", countdown: "Kwanaki Zuwa Ranar Hausa", days: "kwanaki", today2: "Yau Ranar Hausa ce!", states: "Jihohin Hausa", chronicles: "Tarihai", timeline: "Layin Lokaci", timelineHint: "Ja don bincika tarihin Hausawa cikin ƙarnoni", searchPlaceholder: "Nemo mutane, jihohi, abubuwan da suka faru…", noResults: "Babu sakamako", myEvents: "Al'amurana", favoritesTab: "Abubuwan so", addEvent: "Kara Al'amari", eventTitle: "Suna", eventDate: "Kwanan wata", category: "Iri", description: "Bayani (ba dole ba)", repeatsYearly: "Yana maimaituwa kowace shekara", notifyMe: "Sanar da ni", save: "Ajiye", cancel: "Soke", noEvents: "Babu al'amura tukuna", settings: "Saituna", language: "Harshe", online: "Akwai layi — an sabunta bayanai", offline: "Ba layi — komai na na'urarka", about: "Game da Mu", createdBy: "An kirkiro shi da", print: "Buga", source: "Tushe", confidence: "Tabbaci", hausaBakwai: "Hausa Bakwai", banzaBakwai: "Banza Bakwai", langComingSoon: "Cikakkiyar fassara ba ta shirya ba tukuna.", close: "Rufe", karamciYear: "Shekarar Karamci", share: "Raba", exportData: "Fitar da Bayanana" },
  fr: { appName: "Kara", navYau: "Aujourd'hui", navKalandar: "Calendrier", navTarihi: "Histoire", navCanza: "Convertir", navBincike: "Recherche", navAlamura: "Événements", today: "Aujourd'hui", weekday: "Jour", normalYear: "Année normale", leapYear: "Année bissextile", jumpToYear: "Aller à l'année", switchToHausa: "Karamci", switchToHijri: "Hégirien", switchToGregorian: "Grégorien", gregorianDate: "Date grégorienne", hausaDate: "Date Karamci", hijriDate: "Date hégirienne", convertBtn: "Convertir", countdown: "Compte à rebours vers Ranar Hausa", days: "jours", today2: "C'est Ranar Hausa aujourd'hui !", states: "États haoussa", chronicles: "Chroniques", timeline: "Chronologie", timelineHint: "Faites glisser pour explorer l'histoire haoussa", searchPlaceholder: "Rechercher personnes, états, événements…", noResults: "Aucun résultat", myEvents: "Mes événements", favoritesTab: "Favoris", addEvent: "Ajouter un événement", eventTitle: "Titre", eventDate: "Date", category: "Catégorie", description: "Description (optionnel)", repeatsYearly: "Se répète chaque année", notifyMe: "Me notifier", save: "Enregistrer", cancel: "Annuler", noEvents: "Aucun événement pour l'instant", settings: "Paramètres", language: "Langue", online: "En ligne — contenu synchronisé", offline: "Hors ligne — tout sur votre appareil", about: "À propos", createdBy: "Créé par", print: "Imprimer", source: "Source", confidence: "Fiabilité", hausaBakwai: "Hausa Bakwai", banzaBakwai: "Banza Bakwai", langComingSoon: "Traduction complète bientôt disponible.", close: "Fermer", karamciYear: "Année Karamci", share: "Partager", exportData: "Exporter mes données" },
  ar: { appName: "كارا", navYau: "اليوم", navKalandar: "التقويم", navTarihi: "التاريخ", navCanza: "تحويل", navBincike: "بحث", navAlamura: "الأحداث", today: "اليوم", weekday: "اليوم", normalYear: "سنة عادية", leapYear: "سنة كبيسة", jumpToYear: "الانتقال إلى سنة", switchToHausa: "كارامتشي", switchToHijri: "هجري", switchToGregorian: "ميلادي", gregorianDate: "التاريخ الميلادي", hausaDate: "تاريخ كارامتشي", hijriDate: "التاريخ الهجري", convertBtn: "تحويل", countdown: "العد التنازلي لرنار هوسا", days: "أيام", today2: "اليوم هو رنار هوسا!", states: "ممالك الهوسا", chronicles: "السجلات", timeline: "الجدول الزمني", timelineHint: "اسحب لاستكشاف تاريخ الهوسا", searchPlaceholder: "ابحث عن أشخاص، ممالك، أحداث…", noResults: "لا توجد نتائج", myEvents: "أحداثي", favoritesTab: "المفضلة", addEvent: "إضافة حدث", eventTitle: "العنوان", eventDate: "التاريخ", category: "الفئة", description: "الوصف (اختياري)", repeatsYearly: "يتكرر كل سنة", notifyMe: "أعلمني", save: "حفظ", cancel: "إلغاء", noEvents: "لا توجد أحداث بعد", settings: "الإعدادات", language: "اللغة", online: "متصل — تمت المزامنة", offline: "غير متصل — كل شيء على جهازك", about: "حول", createdBy: "من إنشاء", print: "طباعة", source: "المصدر", confidence: "الموثوقية", hausaBakwai: "هوسا بكواي", banzaBakwai: "بانزا بكواي", langComingSoon: "الترجمة الكاملة قريبًا — معروضة بالإنجليزية.", close: "إغلاق", karamciYear: "سنة كارامتشي", share: "مشاركة", exportData: "تصدير بياناتي" },
  es: { appName: "Kara", navYau: "Hoy", navKalandar: "Calendario", navTarihi: "Historia", navCanza: "Convertir", navBincike: "Buscar", navAlamura: "Eventos", today: "Hoy", weekday: "Día", normalYear: "Año normal", leapYear: "Año bisiesto", jumpToYear: "Ir al año", switchToHausa: "Karamci", switchToHijri: "Hijri", switchToGregorian: "Gregoriano", gregorianDate: "Fecha gregoriana", hausaDate: "Fecha Karamci", hijriDate: "Fecha islámica (Hijri)", convertBtn: "Convertir", countdown: "Cuenta atrás para Ranar Hausa", days: "días", today2: "¡Hoy es Ranar Hausa!", states: "Estados hausa", chronicles: "Crónicas", timeline: "Cronología", timelineHint: "Desliza para explorar la historia hausa", searchPlaceholder: "Buscar personas, estados, eventos…", noResults: "Sin resultados", myEvents: "Mis eventos", favoritesTab: "Favoritos", addEvent: "Añadir evento", eventTitle: "Título", eventDate: "Fecha", category: "Categoría", description: "Descripción (opcional)", repeatsYearly: "Se repite cada año", notifyMe: "Notificarme", save: "Guardar", cancel: "Cancelar", noEvents: "Aún no hay eventos", settings: "Ajustes", language: "Idioma", online: "En línea — contenido sincronizado", offline: "Sin conexión — todo en tu dispositivo", about: "Acerca de", createdBy: "Creado por", print: "Imprimir", source: "Fuente", confidence: "Confianza", hausaBakwai: "Hausa Bakwai", banzaBakwai: "Banza Bakwai", langComingSoon: "Traducción completa próximamente.", close: "Cerrar", karamciYear: "Año Karamci", share: "Compartir", exportData: "Exportar mis datos" },
  zh: { appName: "Kara", navYau: "今天", navKalandar: "日历", navTarihi: "历史", navCanza: "换算", navBincike: "搜索", navAlamura: "事件", today: "今天", weekday: "星期", normalYear: "平年", leapYear: "闰年", jumpToYear: "跳转到年份", switchToHausa: "卡拉姆奇历", switchToHijri: "伊斯兰历", switchToGregorian: "公历", gregorianDate: "公历日期", hausaDate: "卡拉姆奇历日期", hijriDate: "伊斯兰历（希吉拉）日期", convertBtn: "转换", countdown: "距离豪萨日倒计时", days: "天", today2: "今天是豪萨日！", states: "豪萨诸邦", chronicles: "编年史", timeline: "时间线", timelineHint: "拖动以探索豪萨历史", searchPlaceholder: "搜索人物、邦国、事件…", noResults: "未找到结果", myEvents: "我的事件", favoritesTab: "收藏", addEvent: "添加事件", eventTitle: "标题", eventDate: "日期", category: "类别", description: "描述（可选）", repeatsYearly: "每年重复", notifyMe: "提醒我", save: "保存", cancel: "取消", noEvents: "暂无事件", settings: "设置", language: "语言", online: "在线 — 内容已同步", offline: "离线 — 全部内容已存于设备", about: "关于", createdBy: "创建者", print: "打印", source: "来源", confidence: "可信度", hausaBakwai: "豪萨七邦", banzaBakwai: "班扎七邦", langComingSoon: "完整翻译即将推出，目前显示英文。", close: "关闭", karamciYear: "卡拉姆奇历年", share: "分享", exportData: "导出我的数据" },
};
function tr(lang, key) {
  const dict = T[lang] && T[lang][key] !== undefined ? T[lang] : T.en;
  return dict[key] ?? T.en[key] ?? key;
}

const CATEGORIES = [
  { id: "birthday", ha: "Ranar Haihuwa", en: "Birthday", icon: "🎂" },
  { id: "wedding", ha: "Aure", en: "Wedding", icon: "💍" },
  { id: "school", ha: "Makaranta", en: "School", icon: "📚" },
  { id: "meeting", ha: "Taro", en: "Meeting", icon: "🤝" },
  { id: "memo", ha: "Memo", en: "Memo", icon: "📝" },
];

const CONFIDENCE_STYLES = {
  exact: { label: { en: "Exact", ha: "Tabbatacce" }, color: "var(--gold)" },
  approximate: { label: { en: "Approximate", ha: "Kusan Daidai" }, color: "var(--terracotta)" },
  traditional: { label: { en: "Traditional", ha: "Gargajiya" }, color: "#B9BFD6" },
  disputed: { label: { en: "Disputed", ha: "Mai Sabani" }, color: "#C1602B" },
  archaeological: { label: { en: "Archaeological estimate", ha: "Kimar Kayan Tarihi" }, color: "#8FA6C9" },
};

/* -------------------------- Historical Events database -------------------------- */
const EVENTS = [
  { id: "bayajidda", title: "The Bayajidda legend & founding of Hausa Bakwai", titleHa: "Labarin Bayajidda da Kafuwar Hausa Bakwai", desc: "Oral tradition credits the hero Bayajidda, and the seven sons descended from him and Queen Daurama of Daura, with founding the seven true Hausa states.", descHa: "Al'adar baka ta ce jarumi Bayajidda, tare da 'ya'yansa bakwai daga gare shi da Sarauniya Daurama ta Daura, su ne suka kafa jihohin Hausa bakwai na gaskiya.", gYear: 900, state: "Daura", location: "Daura", source: "Oral tradition; preface to the Kano Chronicle", confidence: "traditional", tags: ["Bayajidda", "Daura", "Hausa Bakwai", "legend"] },
  { id: "bagauda", title: "Bagauda becomes first King of Kano", titleHa: "Bagauda ya zama Sarkin Kano na farko", desc: "According to the Kano Chronicle, Bagauda (Daud dan Bawo), a grandson of Bayajidda, became the first king of Kano, founding a dynasty that ruled for over 800 years.", descHa: "A cewar Tarihin Kano, Bagauda (Daud dan Bawo), jikan Bayajidda, ya zama Sarkin Kano na farko, ya kafa daular da ta yi mulki fiye da shekaru 800.", gYear: 999, gYearEnd: 1063, state: "Kano", location: "Kano (Sheme)", source: "Kano Chronicle (Palmer translation, 1928)", confidence: "traditional", tags: ["Bagauda", "Kano", "Bagauda Dynasty"] },
  { id: "gajemasu", title: "Kano's capital moves to Dala Hill under Gajemasu", titleHa: "Babban birnin Kano ya koma Dala a zamanin Gajemasu", desc: "The seat of the Kano kingdom shifted from Sheme to the site of present-day Kano city during the reign of King Gajemasu.", descHa: "Mazaunin masarautar Kano ya koma daga Sheme zuwa wurin da yanzu ake kira birnin Kano a zamanin Sarki Gajemasu.", gYear: 1095, gYearEnd: 1134, state: "Kano", location: "Dala Hill, Kano", source: "Kano Chronicle", confidence: "traditional", tags: ["Kano", "Gajemasu", "Dala"] },
  { id: "yaji", title: "Yaji I proclaims the Sultanate of Kano", titleHa: "Yaji I ya kafa Daular Kano ta Musulunci", desc: "Aided by Wangara scholars from Mali, Yaji I formally established Islam in Kano and proclaimed it a sultanate, absorbing Rano into Kano's control.", descHa: "Da taimakon malaman Wangara daga Mali, Yaji I ya kafa Musulunci a Kano bisa hukuma tare da mayar da Kano zuwa daula, ya kuma haɗa Rano cikin ikon Kano.", gYear: 1349, gYearEnd: 1385, state: "Kano", location: "Kano", source: "Kano Chronicle; scholarly histories", confidence: "traditional", tags: ["Yaji", "Kano", "Islam", "Rano"] },
  { id: "kano-katsina-war", title: "Kano–Katsina War", titleHa: "Yakin Kano da Katsina", desc: "Kano and Katsina fought over control of trans-Saharan trade routes; Kano emerged dominant for the following two centuries.", descHa: "Kano da Katsina sun yi yaƙi kan ikon hanyoyin kasuwanci na Sahara; Kano ta yi nasara ta kasance babba na ƙarni biyu masu zuwa.", gYear: 1349, gYearEnd: 1350, state: "Katsina", location: "Kano–Katsina border", source: "Hausa historical accounts", confidence: "traditional", tags: ["Kano", "Katsina", "war"] },
  { id: "katsina-islam", title: "Islam introduced to Katsina; Muhammad Korau reigns", titleHa: "Musulunci ya shigo Katsina a zamanin Muhammad Korau", desc: "Islam reached Katsina and Muhammad Korau became its first Muslim king, positioning the city as a future center of Islamic scholarship.", descHa: "Musulunci ya shigo Katsina, Muhammad Korau kuma ya zama sarkin Musulunci na farko, wanda ya sanya birnin ya zama cibiyar ilimin Musulunci.", gYear: 1450, state: "Katsina", location: "Katsina", source: "Synthesized scholarly histories", confidence: "approximate", tags: ["Katsina", "Islam", "Muhammad Korau"] },
  { id: "rumfa", title: "Muhammad Rumfa's reign: palace and reform", titleHa: "Mulkin Muhammad Rumfa: fadar sarki da gyare-gyare", desc: "Muhammad Rumfa reformed Kano's government, expanded the Gidan Rumfa palace, and encouraged the further Islamization of the city's elite.", descHa: "Muhammad Rumfa ya gyara tsarin mulkin Kano, ya faɗaɗa Gidan Rumfa, kuma ya ƙarfafa yaɗuwar Musulunci a tsakanin manyan mutanen birnin.", gYear: 1463, gYearEnd: 1499, state: "Kano", location: "Kano", source: "Kano Chronicle; corroborating scholarship", confidence: "traditional", tags: ["Muhammad Rumfa", "Kano", "Gidan Rumfa"] },
  { id: "kano-zazzau-war", title: "Kano–Zazzau War", titleHa: "Yakin Kano da Zazzau", desc: "A prolonged conflict between Kano and Zazzau over territory and trade influence in central Hausaland.", descHa: "Rikici mai tsawo tsakanin Kano da Zazzau kan yankuna da ikon kasuwanci a tsakiyar ƙasar Hausa.", gYear: 1456, gYearEnd: 1472, state: "Zazzau", location: "Central Hausaland", source: "Hausa historical accounts", confidence: "traditional", tags: ["Kano", "Zazzau", "war"] },
  { id: "amina", title: "Queen Amina of Zazzau", titleHa: "Sarauniya Amina ta Zazzau", desc: "Remembered as a warrior queen who expanded Zazzau's territory and built defensive walls around Hausa towns; her exact dates are contested among historians.", descHa: "Ana tunawa da ita a matsayin sarauniya jarumar yaki wadda ta faɗaɗa yankin Zazzau tare da gina katanga a garuruwan Hausa; masana tarihi na sabani kan takamaiman shekarunta.", gYear: 1536, state: "Zazzau", location: "Zaria", source: "Oral tradition; contested by modern historians", confidence: "disputed", tags: ["Amina", "Zazzau", "Zaria"] },
  { id: "bagauda-dynasty-ends", title: "End of the Bagauda Dynasty", titleHa: "Ƙarshen Daular Bagauda", desc: "Muhammad Alwali II, the last ruler of the 800-year Bagauda lineage, was assassinated in exile during the Fulani War, ending the dynasty's rule in Kano.", descHa: "Muhammad Alwali II, sarki na ƙarshe na jerin sarakunan Bagauda masu shekaru 800, an kashe shi a gudun hijira lokacin Yaƙin Fulani, wanda ya kawo ƙarshen mulkin daular a Kano.", gYear: 1807, state: "Kano", location: "Kano", source: "Historical records of the Fulani War", confidence: "exact", tags: ["Bagauda Dynasty", "Kano", "Fulani War"] },
  { id: "gobir-jihad", title: "Fulani forces defeat Sultan Yunfa of Gobir", titleHa: "Sojojin Fulani sun ci Sarkin Gobir Yunfa", desc: "Fulani jihad forces defeated and killed Sultan Yunfa of Gobir, a turning point in the founding of the Sokoto Caliphate.", descHa: "Sojojin Jihadin Fulani sun ci Sarkin Gobir Yunfa da yaƙi har ya mutu, lamarin da ya zama muhimmin sauyi wajen kafa Daular Sakkwato.", gYear: 1808, state: "Gobir", location: "Gobir", source: "Historical synthesis of the Fulani War", confidence: "approximate", tags: ["Gobir", "Yunfa", "Sokoto", "jihad"] },
  { id: "chronicle-composed", title: "The Kano Chronicle is composed", titleHa: "An Rubuta Tarihin Kano", desc: "The surviving Kano Chronicle manuscript was compiled in Arabic, likely by Malam Barka, a court official under Emir Muhammad Bello of Kano.", descHa: "An tattara rubutun Tarihin Kano na yanzu da harshen Larabci, mai yiwuwa Malam Barka ne ya rubuta shi, wani hafsan fada a zamanin Sarkin Kano Muhammad Bello.", gYear: 1885, state: "Kano", location: "Kano", source: "Wikipedia/scholarly synthesis (Lovejoy 2018)", confidence: "approximate", tags: ["Kano Chronicle", "Muhammad Bello", "manuscript"] },
  { id: "british-capture", title: "British forces capture Kano", titleHa: "Turawan Ingila sun mamaye Kano", desc: "Kano fell to British colonial forces, beginning the steady reduction of the emirate's independent powers.", descHa: "Kano ta faɗi hannun turawan mulkin mallaka na Ingila, lamarin da ya fara raguwar ikon masarautar.", gYear: 1903, state: "Kano", location: "Kano", source: "Colonial-era historical records", confidence: "exact", tags: ["Kano", "colonial", "British"] },
  { id: "emirate-council", title: "Kano Emirate becomes the Kano Emirate Council", titleHa: "Masarautar Kano ta zama Majalisar Masarautar Kano", desc: "The historic emirate was preserved and integrated into the modern Nigerian state as the Kano Emirate Council.", descHa: "An adana tsohuwar masarautar aka haɗa ta cikin tsarin Najeriya ta zamani a matsayin Majalisar Masarautar Kano.", gYear: 1960, state: "Kano", location: "Kano", source: "Modern administrative records", confidence: "approximate", tags: ["Kano", "modern Nigeria", "emirate council"] },
  { id: "zamfara-banza", title: "Zamfara among the Banza Bakwai", titleHa: "Zamfara Cikin Banza Bakwai", desc: "Tradition places Zamfara among the Banza Bakwai — historically Hausa-speaking states distinguished from the Hausa Bakwai in the Bayajidda legend.", descHa: "Al'ada ta sanya Zamfara cikin Banza Bakwai — jihohin da ke magana da Hausa amma an bambanta su da Hausa Bakwai a labarin Bayajidda.", gYear: 1000, state: "Zamfara", location: "Zamfara", source: "Oral tradition", confidence: "traditional", tags: ["Zamfara", "Banza Bakwai"], online: true },
  { id: "daurama", title: "Queen Daurama and the serpent Sarki", titleHa: "Sarauniya Daurama da Macijin Sarki", desc: "Legend holds that Queen Daurama of Daura ruled a city whose well was guarded by a serpent named Sarki until Bayajidda slew it.", descHa: "Labari ya ce Sarauniya Daurama ta Daura tana mulkin birni wanda maciji mai suna Sarki ke tsaron rijiyarsa har sai Bayajidda ya kashe shi.", gYear: 880, state: "Daura", location: "Daura", source: "Oral tradition; Kano Chronicle preface", confidence: "traditional", tags: ["Daura", "Daurama", "legend"], online: true },
  { id: "gobir-martial", title: "Gobir's martial tradition", titleHa: "Al'adar Yaki ta Gobir", desc: "Gobir was known among the Hausa Bakwai for its warrior culture, guarding the northern military frontier of Hausaland.", descHa: "Gobir ta shahara a cikin Hausa Bakwai da al'adar yaki, tana tsaron iyakar soji ta arewacin ƙasar Hausa.", gYear: 1200, state: "Gobir", location: "Gobir", source: "Comparative studies of Hausa political structure", confidence: "traditional", tags: ["Gobir", "military"], online: true },
];

const STATES = [
  { id: "kano", name: "Kano", group: "hausaBakwai", desc: "Founded c. 999 by Bagauda; grew into Hausaland's dominant trade and scholarly power, ruled by the Bagauda Dynasty for over 800 years.", descHa: "An kafa ta a shekara ta 999 kimanin da Bagauda; ta girma zuwa babbar cibiyar kasuwanci da ilimi a ƙasar Hausa, karkashin Daular Bagauda fiye da shekaru 800.", modern: "Kano State, Nigeria" },
  { id: "katsina", name: "Katsina", group: "hausaBakwai", desc: "Long regarded as Hausaland's intellectual center; adopted Islam under Muhammad Korau in the 15th century.", descHa: "An daɗe ana ɗaukarta a matsayin cibiyar ilimi ta ƙasar Hausa; ta karɓi Musulunci a zamanin Muhammad Korau a ƙarni na 15.", modern: "Katsina State, Nigeria" },
  { id: "daura", name: "Daura", group: "hausaBakwai", desc: "Held as the spiritual and legendary point of origin of the Hausa Bakwai, tied to Queen Daurama and the Bayajidda legend.", descHa: "Ana ɗaukarta a matsayin asalin ruhaniya da na almara na Hausa Bakwai, mai alaƙa da Sarauniya Daurama da labarin Bayajidda.", modern: "Daura, Katsina State, Nigeria" },
  { id: "zazzau", name: "Zazzau (Zaria)", group: "hausaBakwai", desc: "Expanded southward into frontier territory; famed for Queen Amina, remembered as a warrior queen who built defensive town walls.", descHa: "Ta faɗaɗa zuwa yankin kudanci; sanannu ne saboda Sarauniya Amina, wadda ake tunawa da ita a matsayin jarumar yaki mai gina katanga.", modern: "Zaria, Kaduna State, Nigeria" },
  { id: "rano", name: "Rano", group: "hausaBakwai", desc: "Known with Kano as one of the 'Chiefs of Indigo' for cotton and dye production, before being absorbed into Kano under Yaji I.", descHa: "Tare da Kano, ana kiranta 'Shugabannin Baba' saboda auduga da rini, kafin a haɗa ta cikin Kano a zamanin Yaji I.", modern: "Part of Kano State, Nigeria" },
  { id: "gobir", name: "Gobir", group: "hausaBakwai", desc: "Known for its fierce military tradition, guarding Hausaland's northern frontier; central to the founding conflict of the Sokoto Caliphate.", descHa: "Sananniya da al'adar yaki mai ƙarfi, tana tsaron iyakar arewacin ƙasar Hausa; ta kasance a tsakiyar rikicin kafuwar Daular Sakkwato.", modern: "Sokoto State, Nigeria / border areas of Niger" },
  { id: "biram", name: "Biram", group: "hausaBakwai", desc: "Associated with Hadejia, remembered as the eastern link between the Hausa Bakwai and the Bornu empire.", descHa: "Tana da alaƙa da Hadejia, ana tunawa da ita a matsayin haɗin gabas tsakanin Hausa Bakwai da Daular Borno.", modern: "Hadejia, Jigawa State, Nigeria" },
  { id: "zamfara", name: "Zamfara", group: "banzaBakwai", desc: "A historically Hausa-speaking state placed among the Banza Bakwai in the Bayajidda legend, distinct from the Hausa Bakwai lineage.", descHa: "Jiha ce ta Hausawa a tarihi, wadda labarin Bayajidda ya sanya cikin Banza Bakwai, dabam da zuriyar Hausa Bakwai.", modern: "Zamfara State, Nigeria" },
];

/* --------------------------------- helpers -------------------------------- */
function ConfidenceBadge({ level, lang }) {
  const c = CONFIDENCE_STYLES[level] || CONFIDENCE_STYLES.traditional;
  const label = c.label[lang] || c.label.en;
  return (
    <span className="badge" style={{ color: c.color, borderColor: c.color + "55" }}>
      <span className="badge-dot" style={{ background: c.color }} />{label}
    </span>
  );
}
function yearRangeLabel(ev) {
  return ev.gYearEnd ? `${ev.gYear}–${ev.gYearEnd} CE` : `c. ${ev.gYear} CE`;
}
function karamciYearForEvent(ev) {
  try { return gregorianToKaramci(ev.gYear, 7, 1).year; } catch { return "—"; }
}
function Icon({ children }) { return <span className="icon-wrap">{children}</span>; }

/* ==================================== App =================================== */
export default function KaraApp() {
  const [lang, setLang] = useState("ha");
  const [tab, setTab] = useState("yau");
  const [tarihiSub, setTarihiSub] = useState("timeline");
  const [alamuraSub, setAlamuraSub] = useState("mine");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [online, setOnline] = useState(typeof navigator !== "undefined" ? navigator.onLine : true);
  const [favorites, setFavorites] = useState([]);
  const [personalEvents, setPersonalEvents] = useState([]);
  const [storageReady, setStorageReady] = useState(false);

  const language = LANGUAGES.find((l) => l.code === lang) || LANGUAGES[0];
  const t = (key) => tr(lang, key);

  // Native chrome: status bar style + hide splash screen once painted (no-op on web)
  useEffect(() => {
    initNativeChrome();
  }, []);

  // Connectivity: native Network plugin when running in the Android shell,
  // browser online/offline events otherwise
  useEffect(() => {
    const cleanup = watchNetwork(setOnline);
    return cleanup;
  }, []);

  // Android hardware/gesture back button: close Settings, then go Home, then exit
  useEffect(() => {
    const cleanup = registerBackButton(() => {
      if (settingsOpen) { setSettingsOpen(false); return true; }
      if (tab !== "yau") { setTab("yau"); return true; }
      return false;
    });
    return cleanup;
  }, [settingsOpen, tab]);

  useEffect(() => {
    (async () => {
      try { const f = await storage.get("kara:favorites"); if (f) setFavorites(JSON.parse(f.value)); } catch {}
      try { const p = await storage.get("kara:personalEvents"); if (p) setPersonalEvents(JSON.parse(p.value)); } catch {}
      setStorageReady(true);
    })();
  }, []);

  const toggleFavorite = useCallback((id) => {
    setFavorites((prev) => {
      const next = prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id];
      storage.set("kara:favorites", JSON.stringify(next)).catch(() => {});
      return next;
    });
  }, []);
  const addPersonalEvent = useCallback((evt) => {
    setPersonalEvents((prev) => {
      const next = [...prev, evt];
      storage.set("kara:personalEvents", JSON.stringify(next)).catch(() => {});
      return next;
    });
    if (evt.notify) scheduleEventNotification(evt).catch(() => {});
  }, []);
  const removePersonalEvent = useCallback((id) => {
    setPersonalEvents((prev) => {
      const next = prev.filter((e) => e.id !== id);
      storage.set("kara:personalEvents", JSON.stringify(next)).catch(() => {});
      return next;
    });
    cancelEventNotification(id).catch(() => {});
  }, []);

  const visibleEvents = useMemo(() => EVENTS.filter((e) => !e.online || online), [online]);

  const now = new Date();
  const kToday = gregorianToKaramci(now.getFullYear(), now.getMonth() + 1, now.getDate());

  return (
    <div className="app-shell" dir={language.rtl ? "rtl" : "ltr"} lang={lang}>
      <GlobalStyle />
      <div className="app-inner">
        <header className="app-header">
          <div>
            <div className="app-title">{t("appName")}</div>
            <div className="app-year">{formatKaramci(kToday)}</div>
          </div>
          <div className="row gap-sm">
            <span className="net-pill" style={{ color: online ? "#8FDCB5" : "var(--gold)" }}>
              {online ? <Wifi size={12} /> : <WifiOff size={12} />}
            </span>
            <button className="round-btn" onClick={() => setSettingsOpen(true)} aria-label={t("settings")}>
              <SettingsIcon size={18} color="var(--ink)" />
            </button>
          </div>
        </header>

        {!language.full && <div className="lang-banner">{t("langComingSoon")}</div>}

        <main className="app-main">
          {tab === "yau" && <YauScreen t={t} lang={lang} kToday={kToday} setTab={setTab} online={online} />}
          {tab === "kalandar" && <KalandarScreen t={t} kToday={kToday} personalEvents={personalEvents} />}
          {tab === "tarihi" && (
            <TarihiScreen t={t} lang={lang} sub={tarihiSub} setSub={setTarihiSub} events={visibleEvents} favorites={favorites} toggleFavorite={toggleFavorite} />
          )}
          {tab === "canza" && <CanzaScreen t={t} />}
          {tab === "bincike" && (
            <BincikeScreen t={t} lang={lang} events={visibleEvents} states={STATES} favorites={favorites} toggleFavorite={toggleFavorite} />
          )}
          {tab === "alamura" && (
            <AlamuraScreen
              t={t} lang={lang} sub={alamuraSub} setSub={setAlamuraSub}
              personalEvents={personalEvents} addPersonalEvent={addPersonalEvent} removePersonalEvent={removePersonalEvent}
              favoriteEvents={visibleEvents.filter((e) => favorites.includes(e.id))} toggleFavorite={toggleFavorite}
              storageReady={storageReady}
            />
          )}
        </main>

        <nav className="app-nav">
          {[
            { id: "yau", icon: Sun, label: t("navYau") },
            { id: "kalandar", icon: CalendarDays, label: t("navKalandar") },
            { id: "tarihi", icon: Landmark, label: t("navTarihi") },
            { id: "canza", icon: ArrowLeftRight, label: t("navCanza") },
            { id: "bincike", icon: SearchIcon, label: t("navBincike") },
            { id: "alamura", icon: ListChecks, label: t("navAlamura") },
          ].map((item) => {
            const Ic = item.icon, active = tab === item.id;
            return (
              <button key={item.id} className="nav-btn" onClick={() => setTab(item.id)} style={{ color: active ? "var(--terracotta)" : "var(--ink-dim)" }}>
                <Ic size={19} strokeWidth={active ? 2.4 : 1.8} />
                <span style={{ fontWeight: active ? 700 : 500 }}>{item.label}</span>
              </button>
            );
          })}
        </nav>

        {settingsOpen && (
          <SettingsSheet t={t} lang={lang} setLang={setLang} language={language} online={online} favorites={favorites} personalEvents={personalEvents} onClose={() => setSettingsOpen(false)} />
        )}
      </div>
    </div>
  );
}

/* --------------------------------- Yau (Today) -------------------------------- */
function YauScreen({ t, lang, kToday, setTab, online }) {
  const leap = isLeapKaramci(kToday.year);
  const now = new Date();
  const wd = weekdayOf(now.getFullYear(), now.getMonth() + 1, now.getDate());
  const hToday = gregorianToHijri(now.getFullYear(), now.getMonth() + 1, now.getDate());

  const isRanarHausa = kToday.monthIndex === RANAR_HAUSA_INDEX;
  let daysToRanarHausa = 0;
  if (!isRanarHausa) {
    const thisYearRanar = karamciDayNumber(kToday.year, RANAR_HAUSA_INDEX, 1);
    const todayNum = karamciDayNumber(kToday.year, kToday.monthIndex, kToday.day);
    daysToRanarHausa = thisYearRanar >= todayNum ? thisYearRanar - todayNum : karamciDayNumber(kToday.year + 1, RANAR_HAUSA_INDEX, 1) - todayNum;
  }

  return (
    <div className="stack">
      <div className="hero">
        <div className="hero-bar" style={{ height: 6 }} />
        <div className="hero-body">
          <div className="eyebrow">{t("today")}</div>
          <div className="hero-date">{formatKaramci(kToday)}</div>
          <div className="hero-sub">{t("weekday")}: {wd} · {now.toLocaleDateString(undefined, { year: "numeric", month: "long", day: "numeric" })}</div>
          <div className="hero-hijri"><Icon><ScrollText size={13} /></Icon>{formatHijri(hToday)}</div>
        </div>
      </div>

      {isRanarHausa ? (
        <div className="celebration-banner">
          <div className="icon-badge gold"><Sun size={22} color="var(--gold)" /></div>
          <div className="celebration-text">{t("today2")}</div>
        </div>
      ) : (
        <div className="card row space-between">
          <div>
            <div className="mini-label">{t("countdown")}</div>
            <div className="mini-value">{daysToRanarHausa} {t("days")}</div>
          </div>
          <div className="icon-badge gold"><Clock size={20} color="var(--gold)" /></div>
        </div>
      )}

      <div className="quad-grid">
        <button className="quad-btn" onClick={() => setTab("kalandar")}><CalendarDays size={18} color="var(--gold)" /> {t("navKalandar")}</button>
        <button className="quad-btn" onClick={() => setTab("canza")}><ArrowLeftRight size={18} color="var(--gold)" /> {t("navCanza")}</button>
        <button className="quad-btn" onClick={() => setTab("tarihi")}><Landmark size={18} color="var(--gold)" /> {t("navTarihi")}</button>
        <button className="quad-btn" onClick={() => setTab("alamura")}><ListChecks size={18} color="var(--gold)" /> {t("navAlamura")}</button>
      </div>

      <div className="row gap-sm">
        <div className="card compact-card" style={{ flex: 1 }}>
          <div className="mini-label">{t("karamciYear")}</div>
          <div className="mini-value">{kToday.year}</div>
        </div>
        <div className="card compact-card" style={{ flex: 1 }}>
          <div className="mini-label">{leap ? t("leapYear") : t("normalYear")}</div>
          <div className="mini-value">{leap ? "🟡" : "🟢"}</div>
        </div>
      </div>

      <div className="net-note">
        {online ? <Wifi size={13} /> : <WifiOff size={13} />}
        <span>{online ? t("online") : t("offline")}</span>
      </div>
    </div>
  );
}

/* ---------------------------------- Kalandar ---------------------------------- */
function KalandarScreen({ t, kToday, personalEvents }) {
  const [viewYear, setViewYear] = useState(kToday.year);
  const [viewMonth, setViewMonth] = useState(kToday.monthIndex === RANAR_HAUSA_INDEX ? 11 : kToday.monthIndex);
  const [yearInput, setYearInput] = useState(String(kToday.year));

  const leap = isLeapKaramci(viewYear);
  const monthLen = viewMonth === RANAR_HAUSA_INDEX ? 1 : monthLength(viewMonth, leap);
  const firstGreg = karamciToGregorian(viewYear, viewMonth === RANAR_HAUSA_INDEX ? RANAR_HAUSA_INDEX : viewMonth, 1);
  const firstWd = new Date(Date.UTC(firstGreg.year, firstGreg.month - 1, firstGreg.day)).getUTCDay();

  const eventDaysInMonth = useMemo(() => {
    const set = new Set();
    personalEvents.forEach((pe) => {
      const [y, m, d] = pe.date.split("-").map(Number);
      if (!y) return;
      const k = gregorianToKaramci(y, m, d);
      if (k.monthIndex === viewMonth && (pe.repeatYearly || k.year === viewYear)) set.add(k.day);
    });
    return set;
  }, [personalEvents, viewMonth, viewYear]);

  const cells = [];
  if (viewMonth !== RANAR_HAUSA_INDEX) {
    for (let i = 0; i < firstWd; i++) cells.push(null);
    for (let d = 1; d <= monthLen; d++) cells.push(d);
  }

  function shift(delta) {
    let m = viewMonth === RANAR_HAUSA_INDEX ? 12 : viewMonth + delta;
    let y = viewYear;
    if (viewMonth !== RANAR_HAUSA_INDEX) m = viewMonth + delta;
    if (m > 11) { m = 0; y++; }
    if (m < 0) { m = 11; y--; }
    setViewMonth(m); setViewYear(y); setYearInput(String(y));
  }
  function jumpYear() {
    const y = parseInt(yearInput, 10);
    if (!isNaN(y) && y >= 1) setViewYear(y);
  }

  return (
    <div className="stack">
      <div className="year-jump">
        <span>{t("jumpToYear")}</span>
        <div className="field"><input className="field-input" value={yearInput} onChange={(e) => setYearInput(e.target.value)} onBlur={jumpYear} onKeyDown={(e) => e.key === "Enter" && jumpYear()} inputMode="numeric" /></div>
      </div>

      <div className="card">
        <div className="row space-between" style={{ marginBottom: 10 }}>
          <button className="icon-btn-flat" onClick={() => shift(-1)}><ChevronLeft size={18} color="var(--ink)" /></button>
          <div className="month-title">{viewMonth === RANAR_HAUSA_INDEX ? "Ranar Hausa" : KARAMCI_MONTHS[viewMonth].name} {viewYear}</div>
          <button className="icon-btn-flat" onClick={() => shift(1)}><ChevronRight size={18} color="var(--ink)" /></button>
        </div>

        {viewMonth === RANAR_HAUSA_INDEX ? (
          <div className="ranar-tile active" style={{ justifyContent: "center", padding: "22px 12px" }}>
            <Sun size={18} /> Ranar Hausa {viewYear}
          </div>
        ) : (
          <>
            <div className="grid7 weekday-row">
              {WEEKDAYS_HAUSA.map((d) => <div key={d} className="weekday-label">{d.slice(0, 2)}</div>)}
            </div>
            <div className="grid7">
              {cells.map((d, i) => {
                const isToday = d && viewYear === kToday.year && viewMonth === kToday.monthIndex && d === kToday.day;
                return (
                  <div key={i} className={`day-cell${isToday ? " today" : ""}`}>
                    {d || ""}
                    {d && eventDaysInMonth.has(d) && <span className="event-dot" />}
                  </div>
                );
              })}
            </div>
            <div className="leap-note">{leap ? t("leapYear") : t("normalYear")}</div>
            {viewMonth === 11 && (
              <button className="ranar-tile" style={{ width: "100%", justifyContent: "center", marginTop: 10 }} onClick={() => setViewMonth(RANAR_HAUSA_INDEX)}>
                <Sun size={14} /> Ranar Hausa {viewYear} <span className="small">→</span>
              </button>
            )}
          </>
        )}
      </div>
    </div>
  );
}

/* ----------------------------------- Canza ----------------------------------- */
function CanzaScreen({ t }) {
  const [mode, setMode] = useState("gregorian"); // 'gregorian' | 'hausa' | 'hijri'
  const today = new Date();
  const [gDate, setGDate] = useState(today.toISOString().slice(0, 10));
  const [kY, setKY] = useState(1614), [kM, setKM] = useState(11), [kD, setKD] = useState(3);
  const [hY, setHY] = useState(1447), [hM, setHM] = useState(1), [hD, setHD] = useState(1);

  const jdn = useMemo(() => {
    if (mode === "gregorian") { const [y, m, d] = gDate.split("-").map(Number); return y ? gregorianToJDN(y, m, d) : null; }
    if (mode === "hausa") { const maxDay = kM === RANAR_HAUSA_INDEX ? 1 : monthLength(kM, isLeapKaramci(kY)); return karamciDayNumber(kY, kM, Math.min(kD, maxDay)) + EPOCH_OFFSET; }
    return islamicToJDN(hY, hM, hD);
  }, [mode, gDate, kY, kM, kD, hY, hM, hD]);

  const results = useMemo(() => {
    if (!jdn) return null;
    const g = jdnToGregorian(jdn);
    const k = dayNumberToKaramci(jdn - EPOCH_OFFSET);
    const h = jdnToIslamic(jdn);
    const wd = WEEKDAYS_HAUSA[new Date(Date.UTC(g.year, g.month - 1, g.day)).getUTCDay()];
    return { g, k, h, wd };
  }, [jdn]);

  return (
    <div className="stack">
      <div className="row gap-sm wrap">
        {[{ id: "hausa", label: t("switchToHausa") }, { id: "hijri", label: t("switchToHijri") }, { id: "gregorian", label: t("switchToGregorian") }].map((m) => (
          <button key={m.id} className={`btn-ghost${mode === m.id ? " active" : ""}`} onClick={() => setMode(m.id)}>{m.label}</button>
        ))}
      </div>

      <div className="card">
        {mode === "gregorian" && (
          <div className="field">
            <label className="field-label">{t("gregorianDate")}</label>
            <input type="date" className="field-input" value={gDate} onChange={(e) => setGDate(e.target.value)} />
          </div>
        )}
        {mode === "hausa" && (
          <div className="two-col">
            <div className="field"><label className="field-label">{t("jumpToYear")}</label><input className="field-input" value={kY} onChange={(e) => setKY(Number(e.target.value) || 1)} inputMode="numeric" /></div>
            <div className="field">
              <label className="field-label">Wata</label>
              <select className="field-input" value={kM} onChange={(e) => setKM(Number(e.target.value))}>
                {KARAMCI_MONTHS.map((m, i) => <option key={m.name} value={i}>{m.name}</option>)}
                <option value={RANAR_HAUSA_INDEX}>Ranar Hausa</option>
              </select>
            </div>
            <div className="field"><label className="field-label">Rana</label><input className="field-input" value={kD} disabled={kM === RANAR_HAUSA_INDEX} onChange={(e) => setKD(Number(e.target.value) || 1)} inputMode="numeric" /></div>
          </div>
        )}
        {mode === "hijri" && (
          <div className="two-col">
            <div className="field"><label className="field-label">{t("jumpToYear")}</label><input className="field-input" value={hY} onChange={(e) => setHY(Number(e.target.value) || 1)} inputMode="numeric" /></div>
            <div className="field">
              <label className="field-label">Wata</label>
              <select className="field-input" value={hM} onChange={(e) => setHM(Number(e.target.value))}>
                {HIJRI_MONTHS.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}
              </select>
            </div>
            <div className="field"><label className="field-label">Rana</label><input className="field-input" value={hD} onChange={(e) => setHD(Number(e.target.value) || 1)} inputMode="numeric" /></div>
          </div>
        )}
      </div>

      {results && (
        <div className="result-banner">
          <div className="result-weekday">{results.wd}</div>
          <div className="result-rows">
            <div className="result-row"><span>{t("hausaDate")}</span><strong>{formatKaramci(results.k)}</strong></div>
            <div className="result-row"><span>{t("gregorianDate")}</span><strong>{new Date(Date.UTC(results.g.year, results.g.month - 1, results.g.day)).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric", timeZone: "UTC" })}</strong></div>
            <div className="result-row"><span>{t("hijriDate")}</span><strong>{formatHijri(results.h)}</strong></div>
          </div>
        </div>
      )}
    </div>
  );
}

/* ---------------------------------- Tarihi (History) --------------------------------- */
function TarihiScreen({ t, lang, sub, setSub, events, favorites, toggleFavorite }) {
  const [year, setYear] = useState(1614);
  const landmarks = [1, 100, 500, 900, 1000, 1200, 1500, 1614, 1800, 2026];
  const nearby = useMemo(() => events.map((e) => ({ e, dist: Math.abs(e.gYear - (year - 412)) })).sort((a, b) => a.dist - b.dist).slice(0, 6).map((x) => x.e), [events, year]);

  return (
    <div className="stack">
      <div className="row gap-sm">
        {[{ id: "timeline", label: t("timeline"), Ic: Clock }, { id: "states", label: t("states"), Ic: Landmark }, { id: "chronicles", label: t("chronicles"), Ic: ScrollText }].map((s) => (
          <button key={s.id} className={`btn-ghost${sub === s.id ? " active" : ""}`} onClick={() => setSub(s.id)} style={{ flex: 1, justifyContent: "center" }}>
            <s.Ic size={14} /> {s.label}
          </button>
        ))}
      </div>

      {sub === "timeline" && (
        <>
          <div className="card">
            <div className="empty-note" style={{ marginBottom: 8 }}>{t("timelineHint")}</div>
            <div className="month-title" style={{ textAlign: "center", fontSize: 26 }}>{year}</div>
            <input type="range" min={1} max={2026} value={year} onChange={(e) => setYear(Number(e.target.value))} className="kara-range" />
            <div className="row wrap gap-sm" style={{ marginTop: 10 }}>
              {landmarks.map((y) => (
                <button key={y} className={`btn-ghost${year === y ? " active" : ""}`} onClick={() => setYear(y)} style={{ fontSize: 11, padding: "5px 9px" }}>{y}</button>
              ))}
            </div>
          </div>
          {nearby.map((ev) => <EventCard key={ev.id} ev={ev} lang={lang} t={t} isFav={favorites.includes(ev.id)} onFav={() => toggleFavorite(ev.id)} />)}
        </>
      )}

      {sub === "states" && (
        <div className="stack-sm">
          {STATES.map((s) => (
            <div key={s.id} className="card compact-card">
              <div className="row space-between">
                <div className="month-mini-title">{s.name}</div>
                <ConfidenceBadge level={s.group === "hausaBakwai" ? "exact" : "traditional"} lang={lang} />
              </div>
              <p className="body-text" style={{ marginTop: 4 }}>{lang === "ha" ? s.descHa : s.desc}</p>
              <div className="empty-note">📍 {s.modern}</div>
            </div>
          ))}
        </div>
      )}

      {sub === "chronicles" && (
        <div className="stack-sm">
          <div className="card compact-card karamci-card">
            <div className="karamci-title">The Kano Chronicle</div>
            <p className="body-text" style={{ marginTop: 6 }}>The surviving Kano Chronicle is an Arabic-language manuscript listing the rulers of Kano from Bagauda onward, most likely compiled in the 1880s. The earliest rulers are known almost exclusively from this one source, so scholars continue to debate its authorship and early chronology.</p>
            <div className="empty-note" style={{ marginTop: 6 }}>{t("source")}: H.R. Palmer’s 1928 translation; Lovejoy (2018)</div>
          </div>
          <div className="card compact-card">
            <div className="karamci-title" style={{ color: "var(--ink)" }}>Layers of evidence</div>
            <ul className="body-text" style={{ marginTop: 6, paddingLeft: 18 }}>
              <li>Traditional history — the Bayajidda legend and king lists via the Kano Chronicle</li>
              <li>Documented history — reigns corroborated across written sources</li>
              <li>Archaeological evidence — settlement layers predating the recorded kingdoms</li>
              <li>Modern scholarship — academic analysis that does not always agree with tradition</li>
            </ul>
          </div>
          <div className="empty-note" style={{ padding: "0 4px" }}>RULERS IN THE ARCHIVE</div>
          {events.filter((e) => e.state === "Kano").sort((a, b) => a.gYear - b.gYear).map((ev) => (
            <EventCard key={ev.id} ev={ev} lang={lang} t={t} isFav={favorites.includes(ev.id)} onFav={() => toggleFavorite(ev.id)} />
          ))}
        </div>
      )}
    </div>
  );
}

/* --------------------------------- Bincike (Search) -------------------------------- */
function BincikeScreen({ t, lang, events, states, favorites, toggleFavorite }) {
  const [q, setQ] = useState("");
  const results = useMemo(() => {
    if (!q.trim()) return { events: [], states: [] };
    const query = q.trim().toLowerCase();
    return {
      events: events.filter((e) => [e.title, e.titleHa, e.desc, e.descHa, e.location, e.state, ...(e.tags || [])].join(" ").toLowerCase().includes(query)),
      states: states.filter((s) => [s.name, s.desc, s.descHa, s.modern].join(" ").toLowerCase().includes(query)),
    };
  }, [q, events, states]);

  return (
    <div className="stack">
      <div className="field">
        <input className="field-input" placeholder={t("searchPlaceholder")} value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      {q && results.events.length === 0 && results.states.length === 0 && <div className="empty-note center">{t("noResults")}</div>}
      {results.states.length > 0 && (
        <div className="stack-sm">
          {results.states.map((s) => (
            <div key={s.id} className="card compact-card">
              <div className="month-mini-title">{s.name}</div>
              <p className="body-text" style={{ marginTop: 4 }}>{lang === "ha" ? s.descHa : s.desc}</p>
            </div>
          ))}
        </div>
      )}
      {results.events.map((ev) => <EventCard key={ev.id} ev={ev} lang={lang} t={t} isFav={favorites.includes(ev.id)} onFav={() => toggleFavorite(ev.id)} />)}
    </div>
  );
}

/* --------------------------------- Al'amura (Events) -------------------------------- */
function AlamuraScreen({ t, lang, sub, setSub, personalEvents, addPersonalEvent, removePersonalEvent, favoriteEvents, toggleFavorite, storageReady }) {
  const [showForm, setShowForm] = useState(false);
  const [title, setTitle] = useState("");
  const [date, setDate] = useState("");
  const [category, setCategory] = useState("memo");
  const [desc, setDesc] = useState("");
  const [repeatYearly, setRepeatYearly] = useState(false);
  const [notify, setNotify] = useState(false);

  function submit() {
    if (!title || !date) return;
    addPersonalEvent({ id: `p_${Date.now()}`, title, date, category, desc, repeatYearly, notify });
    setTitle(""); setDate(""); setDesc(""); setCategory("memo"); setRepeatYearly(false); setNotify(false); setShowForm(false);
  }

  return (
    <div className="stack">
      <div className="row gap-sm">
        <button className={`btn-ghost${sub === "mine" ? " active" : ""}`} style={{ flex: 1, justifyContent: "center" }} onClick={() => setSub("mine")}>{t("myEvents")}</button>
        <button className={`btn-ghost${sub === "favorites" ? " active" : ""}`} style={{ flex: 1, justifyContent: "center" }} onClick={() => setSub("favorites")}>{t("favoritesTab")}</button>
      </div>

      {sub === "mine" && (
        <>
          <button className="btn-primary" onClick={() => setShowForm((v) => !v)}><Plus size={16} /> {t("addEvent")}</button>

          {showForm && (
            <div className="card stack-sm">
              <div className="form-title">{t("addEvent")}</div>
              <div className="field"><label className="field-label">{t("eventTitle")}</label><input className="field-input" value={title} onChange={(e) => setTitle(e.target.value)} /></div>
              <div className="field"><label className="field-label">{t("eventDate")}</label><input type="date" className="field-input" value={date} onChange={(e) => setDate(e.target.value)} /></div>
              <div className="field">
                <label className="field-label">{t("category")}</label>
                <select className="field-input" value={category} onChange={(e) => setCategory(e.target.value)}>
                  {CATEGORIES.map((c) => <option key={c.id} value={c.id}>{c.icon} {lang === "ha" ? c.ha : c.en}</option>)}
                </select>
              </div>
              <div className="field"><label className="field-label">{t("description")}</label><input className="field-input" value={desc} onChange={(e) => setDesc(e.target.value)} /></div>
              <label className="checkbox-row"><input type="checkbox" checked={repeatYearly} onChange={(e) => setRepeatYearly(e.target.checked)} /> {t("repeatsYearly")}</label>
              <label className="checkbox-row"><input type="checkbox" checked={notify} onChange={(e) => setNotify(e.target.checked)} /> {notify ? <Bell size={13} /> : <BellOff size={13} />} {t("notifyMe")}</label>
              <div className="row gap-sm">
                <button className="btn-primary" style={{ flex: 1 }} onClick={submit}>{t("save")}</button>
                <button className="btn-ghost" style={{ flex: 1, justifyContent: "center" }} onClick={() => setShowForm(false)}>{t("cancel")}</button>
              </div>
            </div>
          )}

          {!storageReady ? null : personalEvents.length === 0 ? (
            <div className="empty-note center">{t("noEvents")}</div>
          ) : (
            personalEvents.map((pe) => {
              const cat = CATEGORIES.find((c) => c.id === pe.category) || CATEGORIES[4];
              const [y, m, d] = pe.date.split("-").map(Number);
              const k = y ? gregorianToKaramci(y, m, d) : null;
              return (
                <div key={pe.id} className="card event-row row space-between">
                  <div className="row gap-sm">
                    <span style={{ fontSize: 20 }}>{cat.icon}</span>
                    <div className="event-info">
                      <div className="event-title">{pe.title}</div>
                      <div className="event-date">{k ? formatKaramci(k) : ""} · {pe.date}{pe.repeatYearly ? " · ↻" : ""}{pe.notify ? " · 🔔" : ""}</div>
                    </div>
                  </div>
                  <button className="icon-btn-flat" onClick={() => removePersonalEvent(pe.id)}><Trash2 size={15} color="#C1602B" /></button>
                </div>
              );
            })
          )}
        </>
      )}

      {sub === "favorites" && (
        favoriteEvents.length === 0
          ? <div className="empty-note center">{t("noEvents")}</div>
          : favoriteEvents.map((ev) => <EventCard key={ev.id} ev={ev} lang={lang} t={t} isFav toggleFavorite={toggleFavorite} onFav={() => toggleFavorite(ev.id)} />)
      )}
    </div>
  );
}

/* ------------------------------- Settings sheet ------------------------------- */
function SettingsSheet({ t, lang, setLang, language, online, favorites, personalEvents, onClose }) {
  const [exportMsg, setExportMsg] = useState("");

  async function handleShare() {
    const result = await shareText("Kara — Karamci Calendar", "Kara — Karamci Calendar & Hausa Historical Archive, created by Yahaya Karamci Dawanau.");
    setExportMsg(result === "copied" ? "✓ copied" : result ? "✓ shared" : "");
    if (result) setTimeout(() => setExportMsg(""), 2000);
  }
  async function handleExport() {
    const result = await exportJSONFile("kara-my-data.json", { favorites, personalEvents, exportedAt: new Date().toISOString() });
    setExportMsg(result.ok ? "✓ exported" : "✗ failed");
    setTimeout(() => setExportMsg(""), 2000);
  }

  return (
    <div className="sheet-overlay" onClick={onClose}>
      <div className="sheet" onClick={(e) => e.stopPropagation()}>
        <div className="row space-between" style={{ marginBottom: 10 }}>
          <div className="form-title">{t("settings")}</div>
          <button className="icon-btn-flat" onClick={onClose}><X size={18} color="var(--ink)" /></button>
        </div>

        <div className="stack-sm" style={{ maxHeight: "40vh", overflowY: "auto" }}>
          <div className="mini-label">{t("language")}</div>
          {LANGUAGES.map((l) => (
            <button key={l.code} className={`btn-ghost${l.code === lang ? " active" : ""}`} style={{ width: "100%", justifyContent: "space-between" }} onClick={() => setLang(l.code)}>
              <span className="row gap-sm"><span>{l.flag}</span><span>{l.name}</span></span>
              {!l.full && <span style={{ fontSize: 10, opacity: 0.7 }}>β</span>}
            </button>
          ))}
        </div>

        <div className="net-note" style={{ margin: "14px 0" }}>
          {online ? <Wifi size={13} /> : <WifiOff size={13} />}
          <span>{online ? t("online") : t("offline")}</span>
        </div>

        <div className="about-header">
          <div className="about-icon"><Globe size={30} color="#FFF8EE" /></div>
          <div className="about-title">KARA</div>
          <div className="about-sub">Karamci Calendar & Hausa Historical Archive</div>
          <div className="empty-note" style={{ marginTop: 4 }}>{t("createdBy")} Yahaya Karamci Dawanau</div>
        </div>

        <p className="body-text">The Karamci Calendar provides a Hausa-centered chronological framework for recording, studying, and presenting the history of Hausaland — twelve months, a seven-day week of Hausa weekday names, and Ranar Hausa, one intercalary day between Nagarta and Fari.</p>
        <p className="body-text">Reference point: 3 Nagarta 1614 = 28 July 2026. Leap years follow the Gregorian rule exactly. Hijri dates use the standard tabular (arithmetic) Islamic calendar, which may differ by a day from local moon-sighting.</p>
        <p className="body-text">All calendar calculations and the bundled historical archive work fully offline. When connected, Kara can synchronize an extended archive and additional language content.</p>

        <div className="row gap-sm" style={{ marginTop: 10 }}>
          <button className="btn-ghost" style={{ flex: 1, justifyContent: "center" }} onClick={handleShare}>
            <Share2 size={14} /> {t("share")}
          </button>
          <button className="btn-ghost" style={{ flex: 1, justifyContent: "center" }} onClick={handleExport}>
            <Download size={14} /> {t("exportData")}
          </button>
        </div>
        <button className="btn-ghost" style={{ width: "100%", justifyContent: "center", marginTop: 8 }} onClick={() => window.print()}>
          <Printer size={14} /> {t("print")}
        </button>
        {exportMsg && <div className="empty-note center" style={{ marginTop: 6 }}>{exportMsg}</div>}
      </div>
    </div>
  );
}

/* --------------------------------- Event card --------------------------------- */
function EventCard({ ev, lang, t, isFav, onFav }) {
  const kYear = karamciYearForEvent(ev);
  return (
    <div className="card compact-card">
      <div className="row space-between">
        <div className="month-mini-title" style={{ flex: 1, marginBottom: 0 }}>{lang === "ha" ? ev.titleHa : ev.title}</div>
        <button className="icon-btn-flat" onClick={onFav}><Star size={16} color={isFav ? "var(--gold)" : "var(--ink-dim)"} fill={isFav ? "var(--gold)" : "none"} /></button>
      </div>
      <p className="body-text" style={{ marginTop: 4 }}>{lang === "ha" ? ev.descHa : ev.desc}</p>
      <div className="row wrap gap-sm" style={{ marginTop: 8 }}>
        <span className="badge" style={{ color: "var(--ink-dim)", borderColor: "var(--border)" }}>{yearRangeLabel(ev)}</span>
        <span className="badge" style={{ color: "var(--gold)", borderColor: "var(--gold)55" }}>Karamci ≈ {kYear}</span>
        <ConfidenceBadge level={ev.confidence} lang={lang} />
      </div>
      <div className="empty-note" style={{ marginTop: 6 }}>📍 {ev.location} · {t("source")}: {ev.source}</div>
    </div>
  );
}

/* ---------------------------------- Global CSS --------------------------------- */
function GlobalStyle() {
  return (
    <style>{`
@import url('https://fonts.googleapis.com/css2?family=Noto+Sans+Arabic:wght@500;600;700&display=swap');
:root {
  --bg: #161C2E;
  --surface: #1F2A44;
  --border: #33406655;
  --ink: #F3ECD9;
  --ink-dim: #B9BFD6;
  --terracotta: #C1602B;
  --terracotta-dark: #8F4620;
  --gold: #DDA843;
}
* { box-sizing: border-box; }
.app-shell { min-height: 100vh; background: var(--bg); font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; color: var(--ink); -webkit-font-smoothing: antialiased; }
.app-shell[lang="ar"], .app-shell[lang="ur"] { font-family: 'Noto Sans Arabic', -apple-system, sans-serif; }
button { font-family: inherit; cursor: pointer; }
input, select { font-family: inherit; }
.app-inner { max-width: 480px; margin: 0 auto; min-height: 100vh; display: flex; flex-direction: column; position: relative; }
.app-header { padding: 20px 20px 8px; display: flex; align-items: center; justify-content: space-between; }
.app-title { font-family: Georgia, serif; font-weight: 700; font-size: 21px; color: var(--ink); }
.app-year { font-family: monospace; font-size: 12px; color: var(--ink-dim); margin-top: 2px; }
.round-btn { background: var(--surface); border: none; border-radius: 999px; padding: 8px; display: flex; align-items: center; justify-content: center; }
.net-pill { display: flex; align-items: center; }
.lang-banner { text-align: center; font-size: 12px; padding: 6px 20px; background: #DDA84322; color: var(--gold); }
.app-main { flex: 1; padding: 8px 20px 100px; overflow-y: auto; }
.app-nav { position: fixed; bottom: 0; left: 50%; transform: translateX(-50%); width: 100%; max-width: 480px; background: var(--surface); border-top: 1px solid var(--border); display: flex; align-items: center; justify-content: space-around; padding: 8px 4px; }
.nav-btn { background: none; border: none; display: flex; flex-direction: column; align-items: center; gap: 4px; padding: 4px 6px; min-width: 46px; }
.nav-btn span { font-size: 9.5px; }
.stack { display: flex; flex-direction: column; gap: 16px; }
.stack-sm { display: flex; flex-direction: column; gap: 8px; }
.row { display: flex; align-items: center; gap: 12px; }
.row.gap-sm { gap: 8px; }
.row.wrap { flex-wrap: wrap; }
.row.space-between { justify-content: space-between; }
.card { background: var(--surface); border: 1px solid var(--border); border-radius: 16px; padding: 20px; }
.card.compact-card { padding: 12px; }
.card.event-row { padding: 12px; }
.btn-primary { width: 100%; border: none; border-radius: 12px; padding: 13px 16px; background: var(--terracotta); color: #FFF8EE; font-weight: 600; font-size: 15px; display: flex; align-items: center; justify-content: center; gap: 8px; }
.btn-primary:disabled { opacity: 0.4; }
.btn-primary:active { opacity: 0.8; }
.btn-ghost { border-radius: 12px; padding: 8px 12px; font-size: 13px; background: transparent; color: var(--ink-dim); border: 1px solid var(--border); display: inline-flex; align-items: center; gap: 6px; }
.btn-ghost.active { background: var(--terracotta); color: #FFF8EE; border-color: var(--terracotta); }
.field { display: block; }
.field-label { display: block; font-size: 12px; color: var(--ink-dim); margin-bottom: 4px; }
.field-input { width: 100%; border-radius: 8px; padding: 9px 12px; background: #131A2C; color: var(--ink); border: 1px solid var(--border); outline: none; font-size: 14px; }
.field-input:focus { border-color: var(--terracotta); }
.icon-btn-flat { background: none; border: none; display: flex; align-items: center; justify-content: center; padding: 2px; }
.icon-wrap { display: inline-flex; }
.hero { border-radius: 22px 22px 16px 16px; overflow: hidden; border: 1px solid var(--border); }
.hero-bar { background: var(--terracotta-dark); }
.hero-body { background: var(--surface); padding: 24px; }
.eyebrow { font-size: 11px; letter-spacing: 0.12em; text-transform: uppercase; color: var(--ink-dim); }
.hero-date { font-family: Georgia, serif; font-weight: 700; font-size: 30px; color: var(--ink); margin-top: 4px; }
.hero-sub { font-size: 14px; color: var(--ink-dim); margin-top: 8px; }
.hero-hijri { display: flex; align-items: center; gap: 6px; margin-top: 10px; padding-top: 10px; border-top: 1px dashed var(--border); font-size: 13px; color: var(--gold); font-family: monospace; }
.celebration-banner { border-radius: 18px; padding: 20px; display: flex; align-items: center; gap: 12px; background: linear-gradient(135deg, var(--gold), var(--terracotta)); }
.celebration-text { font-family: Georgia, serif; font-weight: 700; font-size: 18px; color: #241C12; }
.icon-badge { width: 48px; height: 48px; border-radius: 999px; display: flex; align-items: center; justify-content: center; flex-shrink: 0; }
.icon-badge.gold { background: #2A2416; }
.mini-label { font-size: 12px; color: var(--ink-dim); }
.mini-value { font-family: Georgia, serif; font-weight: 700; font-size: 17px; color: var(--ink); margin-top: 2px; }
.quad-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; }
.quad-btn { background: var(--surface); border: 1px solid var(--border); border-radius: 16px; padding: 14px 6px; display: flex; flex-direction: column; align-items: center; gap: 8px; font-size: 11px; font-weight: 600; color: var(--ink); }
.year-jump { flex: 1; background: var(--surface); border: 1px solid var(--border); border-radius: 12px; padding: 8px 12px; display: flex; align-items: center; gap: 8px; }
.year-jump span { font-size: 12px; color: var(--ink-dim); flex-shrink: 0; }
.year-jump .field { flex: 1; }
.year-jump .field-input { background: transparent; border: none; padding: 0; font-family: monospace; font-weight: 700; color: var(--gold); font-size: 14px; }
.month-title { font-family: Georgia, serif; font-weight: 700; font-size: 18px; color: var(--ink); }
.leap-note { text-align: center; font-size: 12px; color: var(--ink-dim); margin-top: 10px; }
.month-mini-title { font-family: Georgia, serif; font-weight: 700; font-size: 13px; color: var(--ink); margin-bottom: 4px; }
.result-banner { border-radius: 18px; padding: 20px; background: var(--terracotta); }
.result-weekday { text-align: center; font-family: Georgia, serif; font-weight: 700; font-size: 17px; color: #FFF8EE; margin-bottom: 12px; }
.result-rows { display: flex; flex-direction: column; gap: 8px; }
.result-row { display: flex; align-items: center; justify-content: space-between; background: rgba(0,0,0,0.15); border-radius: 10px; padding: 8px 12px; }
.result-row span { font-size: 11px; color: #FFF8EEbb; text-transform: uppercase; letter-spacing: 0.04em; }
.result-row strong { font-family: monospace; font-size: 13px; color: #FFF8EE; text-align: right; }
.karamci-card { border-color: #DDA84355; }
.karamci-title { font-family: Georgia, serif; font-weight: 700; font-size: 15px; color: var(--gold); }
.empty-note { color: var(--ink-dim); font-size: 12.5px; }
.empty-note.center { text-align: center; padding: 48px 0; }
.event-info { flex: 1; min-width: 0; }
.event-title { font-weight: 600; color: var(--ink); font-size: 14px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.event-date { font-family: monospace; font-size: 11px; color: var(--ink-dim); margin-top: 2px; }
.form-title { font-family: Georgia, serif; font-weight: 700; color: var(--ink); font-size: 16px; }
.checkbox-row { display: flex; align-items: center; gap: 8px; font-size: 13px; color: var(--ink-dim); }
.two-col { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
.body-text { font-size: 14px; line-height: 1.6; color: var(--ink); }
.about-header { display: flex; flex-direction: column; align-items: center; padding: 16px 0; }
.about-icon { width: 72px; height: 72px; border-radius: 999px; background: var(--terracotta); display: flex; align-items: center; justify-content: center; margin-bottom: 12px; }
.about-title { font-family: Georgia, serif; font-weight: 700; font-size: 20px; color: var(--ink); }
.about-sub { font-size: 13px; color: var(--ink-dim); margin-top: 4px; }
.grid7 { display: grid; grid-template-columns: repeat(7, 1fr); gap: 4px; }
.weekday-row { margin-bottom: 4px; }
.weekday-label { text-align: center; font-family: monospace; font-size: 11px; color: var(--ink-dim); }
.day-cell { height: 36px; border-radius: 10px; display: flex; align-items: center; justify-content: center; font-family: monospace; font-size: 13px; color: var(--ink); position: relative; }
.day-cell.today { background: var(--terracotta); color: #FFF8EE; font-weight: 700; }
.event-dot { position: absolute; bottom: 3px; width: 4px; height: 4px; border-radius: 999px; background: var(--gold); }
.ranar-tile { margin-top: 8px; border-radius: 10px; display: flex; align-items: center; gap: 8px; padding: 8px 12px; background: #2A2416; color: var(--gold); font-weight: 600; font-size: 13px; border: none; }
.ranar-tile.active { background: var(--gold); color: #241C12; }
.ranar-tile .small { font-size: 10px; }
.badge { display: inline-flex; align-items: center; gap: 5px; border: 1px solid; border-radius: 999px; padding: 2px 9px; font-size: 10.5px; font-weight: 600; }
.badge-dot { width: 5px; height: 5px; border-radius: 999px; }
.net-note { display: flex; align-items: center; gap: 6px; font-size: 11px; color: var(--ink-dim); justify-content: center; }
.sheet-overlay { position: fixed; inset: 0; background: rgba(0,0,0,0.5); display: flex; align-items: flex-end; justify-content: center; z-index: 40; }
.sheet { width: 100%; max-width: 480px; max-height: 85vh; overflow-y: auto; background: var(--bg); border-radius: 22px 22px 0 0; padding: 20px; border: 1px solid var(--border); border-bottom: none; }
input[type="range"].kara-range { -webkit-appearance: none; width: 100%; height: 4px; border-radius: 4px; background: #DDA84355; margin-top: 6px; }
input[type="range"].kara-range::-webkit-slider-thumb { -webkit-appearance: none; width: 18px; height: 18px; border-radius: 50%; background: var(--terracotta); border: 2px solid var(--bg); cursor: pointer; margin-top: -7px; }
@media print {
  .app-nav, .app-header, .icon-btn-flat, .btn-ghost, .btn-primary, .sheet-overlay { display: none !important; }
  body { background: white; color: black; }
  .app-main { padding-bottom: 0; }
  .card, .hero, .hero-body { border-color: #ccc !important; background: white !important; }
  .day-cell.today { background: #ddd !important; color: black !important; }
}
`}</style>
  );
}
