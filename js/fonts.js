/*
 * The reading fonts offered to the user (as src\FontCatalog.cs in the Windows program):
 *   • the free fonts that come with the program (Amiri, Scheherazade New, Noto Naskh Arabic), on every device;
 *   • well-known Arabic fonts (with Arabic names) that are installed on this device;
 *   • fonts the user adds from a file (kept in the browser, IndexedDB);
 *   • on request, every other installed font with Arabic letters (browsers that allow listing them: Edge, Chrome).
 */
"use strict";

const FontCatalog = {
  GroupNaskh: "خطوط النسخ والكتب",
  GroupModern: "خطوط حديثة",
  GroupCalligraphy: "خطوط الخط العربي",
  GroupImported: "خطوط أضفتها",
  GroupOther: "خطوط أخرى على الجهاز",
  Sample: "الكتاب المقدس",
  ArabicProbe: "ابتجدكلمنهويةى",

  /** Fonts carried with the program (fonts/*.woff2, SIL Open Font License 1.1). An installed copy is used first. */
  bundled: ["Amiri", "Scheherazade New", "Noto Naskh Arabic"],

  // family name, Arabic display name, group
  known: [
    ["Traditional Arabic", "الخط التقليدي", "naskh"],
    ["Simplified Arabic", "الخط المبسّط", "naskh"],
    ["Sakkal Majalla", "سكّال مجلة", "naskh"],
    ["Arabic Typesetting", "النسخ الطباعي", "naskh"],
    ["DecoType Naskh", "نسخ ديكوتايب", "naskh"],
    ["Amiri", "الأميري", "naskh"],
    ["Scheherazade New", "شهرزاد", "naskh"],
    ["Scheherazade", "شهرزاد", "naskh"],
    ["Noto Naskh Arabic", "نوتو نسخ", "naskh"],
    ["Lateef", "لطيف", "naskh"],
    ["Harmattan", "هرمتان", "naskh"],
    ["Markazi Text", "مركزي", "naskh"],
    ["KFGQPC Uthmanic Script HAFS", "الخط العثماني", "naskh"],
    ["Droid Arabic Naskh", "درويد نسخ", "naskh"],
    ["Adobe Arabic", "أدوبي عربي", "naskh"],
    ["Adobe Naskh", "أدوبي نسخ", "naskh"],
    ["Times New Roman", "تايمز نيو رومان", "naskh"],
    ["Akhbar MT", "خط الأخبار", "naskh"],
    ["Andalus", "الأندلس", "naskh"],
    ["Urdu Typesetting", "الأردو الطباعي", "naskh"],
    ["Microsoft Uighur", "الأويغوري", "naskh"],
    ["Simplified Arabic Fixed", "المبسّط ثابت العرض", "naskh"],
    ["Geeza Pro", "جيزة", "naskh"],
    ["Baghdad", "بغداد", "naskh"],
    ["Damascus", "دمشق", "modern"],

    ["Segoe UI", "سيجوي", "modern"],
    ["Dubai", "دبي", "modern"],
    ["Tahoma", "تاهوما", "modern"],
    ["Arial", "آريال", "modern"],
    ["Calibri", "كاليبري", "modern"],
    ["Microsoft Sans Serif", "مايكروسوفت سانس", "modern"],
    ["Cairo", "القاهرة", "modern"],
    ["Rubik", "روبيك", "modern"],
    ["Tajawal", "تجوال", "modern"],
    ["Almarai", "المراعي", "modern"],
    ["IBM Plex Sans Arabic", "آي بي إم بلكس", "modern"],
    ["Noto Sans Arabic", "نوتو سانس", "modern"],
    ["Changa", "تشانجا", "modern"],
    ["El Messiri", "المسيري", "modern"],
    ["Arial Unicode MS", "آريال يونيكود", "modern"],
    ["Courier New", "كوريير", "modern"],

    ["Aldhabi", "الذهبي", "calligraphy"],
    ["DecoType Thuluth", "الثلث", "calligraphy"],
    ["Diwani Letter", "الديواني", "calligraphy"],
    ["Diwani Bent", "الديواني المائل", "calligraphy"],
    ["Monotype Koufi", "الكوفي", "calligraphy"],
    ["Noto Kufi Arabic", "نوتو كوفي", "calligraphy"],
    ["Reem Kufi", "ريم كوفي", "calligraphy"],
    ["Aref Ruqaa", "رقعة عارف", "calligraphy"],
    ["Mudir MT", "خط المدير", "calligraphy"],
    ["Lalezar", "لاله‌زار", "calligraphy"],
    ["Farsi Simple", "الفارسي البسيط", "calligraphy"],
  ],

  // Outline, shaded and other display-only fonts are not usable for reading long text.
  decorative: /Outline|Shaded|Striped|Stars|Mirror|Separated|Ruled|Broken|Dusky|Swashes|Extensions|Variants|Special|Led Font|Jut Out|Indust|Antic|Art\b|Pat\b|PT Arch|Emoji|Symbol|Icons|MDL2|Wingdings|Webdings|Marlett/i,

  choices: [],
  imported: [],   // [{name, data: ArrayBuffer}]
  others: [],     // names found by listing the device's fonts
  ctx: null,

  groupName(g) {
    return { naskh: FontCatalog.GroupNaskh, modern: FontCatalog.GroupModern, calligraphy: FontCatalog.GroupCalligraphy,
             imported: FontCatalog.GroupImported, other: FontCatalog.GroupOther }[g];
  },
  groupOrder: ["naskh", "modern", "calligraphy", "imported", "other"],

  quote(name) { return '"' + String(name).replace(/["\\]/g, "") + '"'; },

  /** The CSS font-family for a font name, with fallbacks that still read well. */
  cssFamily(name) {
    return FontCatalog.quote(name) + ', "Amiri", "Traditional Arabic", "Noto Naskh Arabic", serif';
  },

  width(text, family) {
    if (!FontCatalog.ctx) FontCatalog.ctx = document.createElement("canvas").getContext("2d");
    FontCatalog.ctx.font = "40px " + family;
    return FontCatalog.ctx.measureText(text).width;
  },

  /** Whether a font is installed (or loaded) here: its text differs in width from the plain fallbacks. */
  isAvailable(name, text) {
    text = text || "الكتاب المقدس abcdefghijklmnop 0123";
    for (const fallback of ["monospace", "serif", "sans-serif"]) {
      if (Math.abs(FontCatalog.width(text, FontCatalog.quote(name) + ", " + fallback) - FontCatalog.width(text, fallback)) > 0.5) return true;
    }
    return false;
  },

  /** Whether a font draws the Arabic letters itself (not by falling back to another font). */
  supportsArabic(name) {
    for (const fallback of ["monospace", "serif"]) {
      if (Math.abs(FontCatalog.width(FontCatalog.ArabicProbe, FontCatalog.quote(name) + ", " + fallback) - FontCatalog.width(FontCatalog.ArabicProbe, fallback)) <= 0.5) return false;
    }
    return true;
  },

  /** Builds the list: bundled, known installed, imported, and others listed earlier. */
  build() {
    const list = [];
    const add = (name, display, group, family) => {
      const i = list.findIndex(c => c.name.toLowerCase() === name.toLowerCase());
      if (i >= 0) list.splice(i, 1);
      list.push({ name, display, group, family: family || FontCatalog.cssFamily(name) });
    };
    for (const [name, display, group] of FontCatalog.known) {
      if (FontCatalog.bundled.includes(name) || FontCatalog.isAvailable(name)) add(name, display, group);
    }
    for (const f of FontCatalog.imported) add(f.name, f.arabic ? FontCatalog.Sample : f.name, "imported");
    for (const name of FontCatalog.others) {
      if (!list.some(c => c.name.toLowerCase() === name.toLowerCase())) add(name, FontCatalog.Sample, "other");
    }
    const names = FontCatalog.known.map(k => k[0].toLowerCase());
    for (const c of list) {
      const known = names.indexOf(c.name.toLowerCase());
      c.order = FontCatalog.groupOrder.indexOf(c.group) * 1000 + (known >= 0 ? known : 500);
      c.groupName = FontCatalog.groupName(c.group);
    }
    list.sort((a, b) => a.order - b.order || a.name.localeCompare(b.name, "en", { sensitivity: "base" }));
    FontCatalog.choices = list;
    return list;
  },

  find(name) {
    return FontCatalog.choices.find(c => c.name.toLowerCase() === String(name).toLowerCase()) || null;
  },

  /** Whether the browser can list the device's fonts (Edge and Chrome on computers). */
  canListDevice() { return typeof window.queryLocalFonts === "function"; },

  /** Lists every installed font with Arabic letters (asks the user's permission first). */
  async listDevice() {
    const fonts = await window.queryLocalFonts();
    const families = [...new Set(fonts.map(f => f.family))];
    const found = [];
    for (const family of families) {
      if (FontCatalog.decorative.test(family)) continue;
      if (FontCatalog.known.some(k => k[0].toLowerCase() === family.toLowerCase())) continue;
      if (FontCatalog.supportsArabic(family)) found.push(family);
    }
    FontCatalog.others = found;
    return found.length;
  },

  // ------------------------------------------------------------------ fonts added from a file

  db() {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open("ArabicHolyBible", 1);
      req.onupgradeneeded = () => req.result.createObjectStore("fonts", { keyPath: "name" });
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  },

  async loadImported() {
    try {
      const db = await FontCatalog.db();
      const all = await new Promise((resolve, reject) => {
        const req = db.transaction("fonts").objectStore("fonts").getAll();
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
      for (const f of all) {
        try {
          const face = new FontFace(f.name, f.data);
          await face.load();
          document.fonts.add(face);
          FontCatalog.imported.push({ name: f.name, arabic: f.arabic });
        } catch (e) { /* a font that no longer loads is skipped */ }
      }
    } catch (e) {
      // No storage (private window): no added fonts.
    }
  },

  /** Reads the family name from a TrueType/OpenType file ("name" table: typographic family, else family). */
  familyName(buffer) {
    try {
      const v = new DataView(buffer);
      let offset = 0;
      if (v.getUint32(0) === 0x74746366) offset = v.getUint32(12);   // 'ttcf': the first font of a collection
      const numTables = v.getUint16(offset + 4);
      let nameOffset = -1;
      for (let i = 0; i < numTables; i++) {
        const rec = offset + 12 + i * 16;
        if (v.getUint32(rec) === 0x6E616D65) nameOffset = v.getUint32(rec + 8);   // 'name'
      }
      if (nameOffset < 0) return null;
      const count = v.getUint16(nameOffset + 2), strings = nameOffset + v.getUint16(nameOffset + 4);
      let best = null, bestScore = -1;
      for (let i = 0; i < count; i++) {
        const r = nameOffset + 6 + i * 12;
        const platform = v.getUint16(r), lang = v.getUint16(r + 4), id = v.getUint16(r + 6);
        const len = v.getUint16(r + 8), off = v.getUint16(r + 10);
        if (id !== 1 && id !== 16) continue;
        let text = "";
        if (platform === 3 || platform === 0) {
          for (let k = 0; k < len; k += 2) text += String.fromCharCode(v.getUint16(strings + off + k));
        } else if (platform === 1) {
          for (let k = 0; k < len; k++) text += String.fromCharCode(v.getUint8(strings + off + k));
        } else continue;
        const english = (platform === 3 && lang === 0x409) || (platform === 1 && lang === 0) || platform === 0;
        const score = (id === 16 ? 2 : 0) + (english ? 1 : 0);
        if (text.trim() && score > bestScore) { best = text.trim(); bestScore = score; }
      }
      return best;
    } catch (e) {
      return null;
    }
  },

  /** Adds a font file. Returns {name, message}: the family name (or null) and a note for the user (or null). */
  async importFile(file) {
    try {
      const data = await file.arrayBuffer();
      const name = FontCatalog.familyName(data) || file.name.replace(/\.[^.]+$/, "");
      if (!name) return { name: null, message: "تعذّر قراءة اسم الخط من الملف." };
      const face = new FontFace(name, data);
      await face.load();
      document.fonts.add(face);
      const arabic = FontCatalog.supportsArabic(name);
      try {
        const db = await FontCatalog.db();
        await new Promise((resolve, reject) => {
          const tx = db.transaction("fonts", "readwrite");
          tx.objectStore("fonts").put({ name, data, arabic });
          tx.oncomplete = resolve;
          tx.onerror = () => reject(tx.error);
        });
      } catch (e) { /* kept for this visit only */ }
      FontCatalog.imported = FontCatalog.imported.filter(f => f.name !== name).concat([{ name, arabic }]);
      return { name, message: arabic ? null : "أُضيف الخط «" + name + "»، لكنه لا يحتوي على الحروف العربية، فلن يغيّر شكل النص." };
    } catch (e) {
      return { name: null, message: "تعذّرت إضافة الخط «" + file.name + "»: الملف ليس خطاً يقرؤه المتصفح." };
    }
  },
};
