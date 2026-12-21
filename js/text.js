/*
 * Arabic text rules shared by the reader and the search: the same rules as the Windows program
 * (src\SearchEngine.cs: ArabicText, src\Helpers.cs: Numerals, ArabicCount).
 *
 * This edition writes alef without hamza (الارض، الى، انا), distinguishes ى from ي at word ends
 * (على / عليّ), and writes hamza on ya/waw regularly (شيء، رؤوس، مئة) with a few variants
 * (خطية / خطيئة). Users type all of these in different ways, so:
 *   • normalize (applied to both sides) removes differences that never change the word:
 *     diacritics, tatweel, hidden direction marks; أ إ آ ٱ → ا; ى → ي; ة → ه;
 *     ؤ and ئ → ء (hamza seat), and a final ئ after a consonant → يء (شئ = شيء).
 *   • variants (applied to the query only) adds spellings that only some writers use:
 *     خطيئة ↔ خطية, مائة ↔ مئة, قايلا → قائلا.
 */
"use strict";

// Lookup tables for the character classes used in tight loops (built once from the Unicode classes).
const CharClass = (function () {
  const letter = new Uint8Array(65536), letterOrDigit = new Uint8Array(65536);
  const L = /\p{L}/u, LN = /[\p{L}\p{Nd}]/u;
  for (let c = 0; c < 65536; c++) {
    if (c >= 0xD800 && c <= 0xDFFF) continue;
    const s = String.fromCharCode(c);
    if (L.test(s)) letter[c] = 1;
    if (LN.test(s)) letterOrDigit[c] = 1;
  }
  return { letter, letterOrDigit };
})();

const ArabicText = {
  isDiacritic(c) {   // c: char code
    return (c >= 0x064B && c <= 0x065F) || c === 0x0670 || c === 0x0640;
  },

  /** Invisible marks that text copied from web pages, Word or PDF files often carries. */
  isFormatMark(c) {
    return (c >= 0x200B && c <= 0x200F) || (c >= 0x202A && c <= 0x202E) || (c >= 0x2066 && c <= 0x2069)
      || c === 0x061C || c === 0xFEFF || c === 0x00AD;
  },

  isWhiteSpace(c) {
    return c === 0x20 || (c >= 0x09 && c <= 0x0D) || c === 0xA0 || c === 0x85 || c === 0x1680
      || (c >= 0x2000 && c <= 0x200A) || c === 0x2028 || c === 0x2029 || c === 0x202F || c === 0x205F || c === 0x3000;
  },

  isLetter(c) { return CharClass.letter[c] === 1; },
  isWordChar(ch) { return CharClass.letterOrDigit[ch.charCodeAt(0)] === 1; },

  /** Old spellings and the one the text uses now (see TEXT_FIXES in tools\extract_bible.py). */
  aliases: [
    [/نبوكد\s*نصر/g, "نبوخذنصر"],
    [/نبوخذناصر/g, "نبوخذنصر"],
    [/نبوخذراصر/g, "نبوخذنصر"],
    [/مردكاي/g, "مردخاي"],
    [/[اأإآ]نطيوكس/g, "أنطيوخس"],
    [/يوناتان/g, "يوناثان"],
    [/متتيا/g, "متثيا"],
  ],

  /**
   * Query clean-up: presentation forms and ligatures (ﻻ ﷲ) become plain letters, and the spellings
   * of a name that the text has unified are searched as the text now writes it.
   */
  cleanQuery(s) {
    if (!s) return "";
    try { s = s.normalize("NFKC"); } catch (e) { /* keep as typed */ }
    for (const [re, to] of ArabicText.aliases) s = s.replace(re, to);
    return s;
  },

  nextIsLetter(s, i) {
    for (let k = i + 1; k < s.length; k++) {
      const c = s.charCodeAt(k);
      if (ArabicText.isDiacritic(c) || ArabicText.isFormatMark(c)) continue;
      return ArabicText.isLetter(c);
    }
    return false;
  },

  /**
   * Normalizes Arabic text for searching. With joinWaw, a standalone "و" is joined to the next word
   * (the source writes "و قال"), so "وقال" and "و قال" match. If map is given, map[i] receives the
   * index in the original text of output character i.
   */
  normalize(s, joinWaw, map) {
    const out = [];
    for (let i = 0; i < s.length; i++) {
      let c = s.charCodeAt(i);
      if (ArabicText.isDiacritic(c) || ArabicText.isFormatMark(c)) continue;
      switch (c) {
        case 0x0623: case 0x0625: case 0x0622: case 0x0671: case 0x0672: case 0x0673: case 0x0675: c = 0x0627; break; // أ إ آ ٱ ٲ ٳ ٵ → ا
        case 0x0649: case 0x06CC: case 0x06D0: c = 0x064A; break;                                                  // ى ی ې → ي
        case 0x0629: case 0x06C3: case 0x06D5: case 0x06C1: case 0x06C0: c = 0x0647; break;                        // ة ۃ ە ہ ۀ → ه
        case 0x06A9: c = 0x0643; break;                                                                            // ک → ك
        case 0x0624: c = 0x0621; break;                                                                            // ؤ → ء
        case 0x0626: {                                                                                             // ئ
          // A final ئ after a consonant is the common shorthand for يء: شئ = شيء, يجئ = يجيء.
          const n = out.length;
          if (n > 0 && out[n - 1] !== "ي" && out[n - 1] !== " " && !ArabicText.nextIsLetter(s, i)) {
            out.push("ي");
            if (map) map.push(i);
          }
          c = 0x0621;
          break;
        }
      }
      if (ArabicText.isWhiteSpace(c)) {
        c = 0x20;
        const n = out.length;
        if (n === 0 || out[n - 1] === " ") continue;
        if (joinWaw && out[n - 1] === "و" && (n === 1 || out[n - 2] === " ")) continue;
      }
      out.push(String.fromCharCode(c));
      if (map) map.push(i);
    }
    return out.join("");
  },

  /** The normalized term followed by the other spellings it should also find. */
  variants(term) {
    const MaxTermVariants = 12;
    const words = term.split(" ");
    let combos = [""];
    for (let w = 0; w < words.length; w++) {
      const forms = ArabicText.wordVariants(words[w]);
      const next = [];
      for (const prefix of combos) {
        for (const f of forms) {
          if (next.length >= MaxTermVariants) break;
          next.push(w === 0 ? f : prefix + " " + f);
        }
      }
      combos = next;
    }
    return [...new Set(combos)];
  },

  wordVariants(w) {
    const MaxWordVariants = 6;
    const list = [w];
    const add = v => { if (list.length < MaxWordVariants && !list.includes(v)) list.push(v); };
    const isTaHaAlef = c => c === "ه" || c === "ت" || c === "ا";
    for (let i = 0; i < w.length && list.length < MaxWordVariants; i++) {
      const c = w[i];
      const prev = i > 0 ? w[i - 1] : "\0";
      const next = i + 1 < w.length ? w[i + 1] : "\0";
      // خطيئة → خطية, رديئا → رديا (only when at least 4 letters remain, so سيئة does not become سيه).
      if (c === "ء" && prev === "ي" && isTaHaAlef(next) && w.length - 1 >= 4) add(w.slice(0, i) + w.slice(i + 1));
      // خطية → خطيئة, رديا → رديئا (adds a hamza, so it cannot match unrelated words).
      if (c === "ي" && i >= 2 && isTaHaAlef(next)) add(w.slice(0, i + 1) + "ء" + w.slice(i + 1));
      // مائة → مئة (alef before a medial hamza is optional).
      if (c === "ء" && prev === "ا" && i >= 2 && next !== "\0") add(w.slice(0, i - 1) + w.slice(i));
      // مئة → مائة.
      if (c === "ء" && i >= 1 && prev !== "ا" && prev !== "ي" && prev !== "و" && next !== "\0") add(w.slice(0, i) + "ا" + w.slice(i));
      // قايلا → قائلا, ملايكة → ملائكة, اسرايل → اسرائيل (ي written for ئ after alef).
      if (c === "ي" && prev === "ا" && i >= 2 && next !== "\0") {
        add(w.slice(0, i) + "ء" + w.slice(i + 1));
        add(w.slice(0, i) + "ء" + w.slice(i));
      }
    }
    return list;
  },

  /** Consonant skeleton used to find spellings close to a word: ا و ي ء removed. */
  skeleton(norm) {
    let s = "";
    for (const c of norm) if (c !== "ا" && c !== "و" && c !== "ي" && c !== "ء") s += c;
    return s;
  },

  editDistance(a, b) {
    let prev = new Array(b.length + 1), cur = new Array(b.length + 1);
    for (let j = 0; j <= b.length; j++) prev[j] = j;
    for (let i = 1; i <= a.length; i++) {
      cur[0] = i;
      for (let j = 1; j <= b.length; j++) {
        const cost = a[i - 1] === b[j - 1] ? 0 : 1;
        cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
      }
      const t = prev; prev = cur; cur = t;
    }
    return prev[b.length];
  },

  /** Removes the tashkeel (for the plain copy of a name, the spoken text and similar). */
  stripTashkeel(s) {
    let out = "";
    for (let i = 0; i < s.length; i++) if (!ArabicText.isDiacritic(s.charCodeAt(i))) out += s[i];
    return out;
  },
};

/** Arabic (٠١٢٣) or English (0123) digits, in everything the program shows or copies. */
const Numerals = {
  arabic: true,
  months: ["يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو", "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر"],

  /** Writes the digits of s in the chosen form (a decimal point between digits becomes "٫", a thousands comma "٬"). */
  apply(s) {
    if (!Numerals.arabic || s == null) return s;
    s = String(s);
    let out = "";
    for (let i = 0; i < s.length; i++) {
      const c = s[i];
      if (c >= "0" && c <= "9") out += String.fromCharCode(0x0660 + (c.charCodeAt(0) - 48));
      else if ((c === "." || c === ",") && i > 0 && i + 1 < s.length && /[0-9]/.test(s[i - 1]) && /[0-9]/.test(s[i + 1]))
        out += c === "." ? "\u066B" : "\u066C";
      else out += c;
    }
    return out;
  },

  n(num) { return Numerals.apply(String(num)); },

  /** Turns Arabic-Indic and Persian digits typed by the user into 0–9. */
  toLatin(s) {
    if (!s) return s;
    return s.replace(/[\u0660-\u0669]/g, d => String.fromCharCode(48 + d.charCodeAt(0) - 0x0660))
            .replace(/[\u06F0-\u06F9]/g, d => String.fromCharCode(48 + d.charCodeAt(0) - 0x06F0));
  },

  /** "20 ديسمبر 2026، الساعة 6:06 م" with the chosen digits, from "yyyy-MM-dd HH:mm". */
  date(stamp) {
    const m = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2})$/.exec(stamp || "");
    if (!m) return stamp;
    const hour = +m[4];
    let h = hour % 12;
    if (h === 0) h = 12;
    return Numerals.apply(+m[3] + " " + Numerals.months[+m[2] - 1] + " " + m[1] + "، الساعة " + h + ":" + m[5] + (hour < 12 ? " ص" : " م"));
  },
};

/** Arabic counted nouns: 1 → "أصحاح واحد", 2 → "أصحاحان", 3–10 → "5 أصحاحات", 11–99 → "50 أصحاحاً", 100 → "100 أصحاح". */
const ArabicCount = {
  format(n, one, two, plural, accusative, single) {
    if (n === 0) return "لا " + single;
    if (n === 1) return one;
    if (n === 2) return two;
    const r = n % 100;
    const num = Numerals.apply(n.toLocaleString("en-US"));
    if (r >= 3 && r <= 10) return num + " " + plural;
    if (r >= 11 && r <= 99) return num + " " + accusative;
    return num + " " + single;
  },
  chapters(n, psalms) {
    return psalms
      ? ArabicCount.format(n, "مزمور واحد", "مزموران", "مزامير", "مزموراً", "مزمور")
      : ArabicCount.format(n, "أصحاح واحد", "أصحاحان", "أصحاحات", "أصحاحاً", "أصحاح");
  },
  books(n) { return ArabicCount.format(n, "سفر واحد", "سفران", "أسفار", "سفراً", "سفر"); },
  results(n) { return ArabicCount.format(n, "نتيجة واحدة", "نتيجتان", "نتائج", "نتيجة", "نتيجة"); },
  verses(n) { return ArabicCount.format(n, "آية واحدة", "آيتان", "آيات", "آية", "آية"); },
  times(n) { return ArabicCount.format(n, "مرة واحدة", "مرتان", "مرات", "مرة", "مرة"); },
  fonts(n) { return ArabicCount.format(n, "خط واحد", "خطان", "خطوط", "خطاً", "خط"); },
};
