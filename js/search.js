/*
 * Search: the same rules as the Windows program (src\SearchEngine.cs: Vocabulary, SearchEngine, BookFinder).
 */
"use strict";

/** Every distinct word of the text, with its spelling as printed, for suggestions. */
const Vocabulary = {
  words: null,       // norm → {norm, count, display}
  bySkeleton: null,  // skeleton → [entry]
  keys: null,

  build(texts) {
    if (Vocabulary.words) return;
    const all = new Map();
    for (const text of texts) {
      let start = -1;
      for (let i = 0; i <= text.length; i++) {
        const c = i < text.length ? text.charCodeAt(i) : 32;
        if (ArabicText.isLetter(c) || ArabicText.isDiacritic(c)) { if (start < 0) start = i; continue; }
        if (start < 0) continue;
        const original = text.slice(start, i);
        start = -1;
        const norm = ArabicText.normalize(original, false, null);
        if (norm.length === 0) continue;
        let e = all.get(norm);
        if (!e) { e = { norm, count: 0, forms: new Map() }; all.set(norm, e); }
        e.count++;
        e.forms.set(original, (e.forms.get(original) || 0) + 1);
      }
    }
    const skel = new Map();
    for (const e of all.values()) {
      let best = null, bestN = -1;
      for (const [form, n] of e.forms) if (n > bestN) { best = form; bestN = n; }
      e.display = best;
      e.forms = null;
      const s = ArabicText.skeleton(e.norm);
      if (s.length === 0) continue;
      if (!skel.has(s)) skel.set(s, []);
      skel.get(s).push(e);
    }
    Vocabulary.keys = [...all.keys()];
    Vocabulary.bySkeleton = skel;
    Vocabulary.words = all;
  },

  contains(variants, wholeWord) {
    for (const v of variants) {
      if (wholeWord) { if (Vocabulary.words.has(v)) return true; continue; }
      for (const k of Vocabulary.keys) if (k.includes(v)) return true;
    }
    return false;
  },

  /** Words of the text spelled like norm apart from ا و ي ء. */
  similar(norm, original, max) {
    const s = ArabicText.skeleton(norm);
    const bucket = s.length ? Vocabulary.bySkeleton.get(s) : null;
    if (!bucket) return [];
    const limit = Math.max(2, Math.floor(norm.length / 3));
    return bucket
      .map(e => ({ e, d: ArabicText.editDistance(norm, e.norm) }))
      .filter(x => x.d > 0 && x.d <= limit)
      .sort((a, b) => a.d - b.d || b.e.count - a.e.count)
      .slice(0, max)
      .map(x => ({ original, word: x.e.display, count: x.e.count }));
  },
};

const SearchScope = { All: "all", Old: "old", New: "new", Book: "book" };

const SearchEngine = {
  /**
   * Every word of the query must appear in the verse (in any order).
   * A query in quotes ("..." or «...») is searched as one exact phrase.
   */
  search(o) {
    BibleData.ensureIndex();
    const outcome = { options: o, results: [], terms: [], groups: [], bookCount: 0, tooShort: false, wordsExistApart: false, suggestions: [] };
    const primary = SearchEngine.parseQuery(o.query, o.wholeWord);
    if (primary.length === 0 || primary.reduce((n, t) => n + t.length, 0) < 2) {
      outcome.tooShort = true;
      return outcome;
    }
    outcome.groups = primary.map(ArabicText.variants);
    outcome.terms = [...new Set(outcome.groups.flat())].sort((a, b) => b.length - a.length);

    const books = new Set();
    for (const v of BibleData.allVerses) {
      const b = v.chapter.book;
      if (o.scope === SearchScope.Old && !b.isOld) continue;
      if (o.scope === SearchScope.New && b.isOld) continue;
      if (o.scope === SearchScope.Book && b !== o.currentBook) continue;
      const hay = o.wholeWord ? v.normWords : v.normJoined;
      let all = true;
      for (const group of outcome.groups) {
        if (!SearchEngine.matchesAny(hay, group, o.wholeWord)) { all = false; break; }
      }
      if (!all) continue;
      outcome.results.push(v);
      books.add(b);
    }
    outcome.bookCount = books.size;
    if (outcome.results.length === 0) SearchEngine.addSuggestions(outcome);
    return outcome;
  },

  matchesAny(hay, variants, wholeWord) {
    for (const t of variants) if (SearchEngine.indexOf(hay, t, 0, wholeWord) >= 0) return true;
    return false;
  },

  stripQuotes(q) { return (q || "").replace(/["«»“”]/g, " "); },

  parseQuery(query, wholeWord) {
    let q = ArabicText.cleanQuery(query).trim();
    let phrase = false;
    if (q.length >= 2 && ((q[0] === '"' && q[q.length - 1] === '"') || (q[0] === "«" && q[q.length - 1] === "»")
                          || (q[0] === "“" && q[q.length - 1] === "”"))) {
      phrase = true;
      q = q.slice(1, -1);
    }
    const norm = ArabicText.normalize(SearchEngine.stripQuotes(q), !wholeWord, null).trim();
    if (norm.length === 0) return [];
    const terms = phrase ? [norm] : norm.split(" ").filter(t => t.length > 0);
    return [...new Set(terms)].sort((a, b) => b.length - a.length);
  },

  /** For each typed word that the text does not contain, offers the closest words it does. */
  addSuggestions(outcome) {
    let allExist = true;
    const seen = new Set();
    const typed = SearchEngine.stripQuotes(ArabicText.cleanQuery(outcome.options.query)).split(/[ \t\r\n]+/).filter(Boolean);
    for (const raw of typed) {
      const norm = ArabicText.normalize(raw, false, null).trim();
      if (norm.length < 2 || seen.has(norm)) continue;
      seen.add(norm);
      if (Vocabulary.contains(ArabicText.variants(norm), outcome.options.wholeWord)) continue;
      allExist = false;
      for (const s of Vocabulary.similar(norm, raw, 5))
        if (outcome.suggestions.length < 8 && !outcome.suggestions.some(x => x.word === s.word)) outcome.suggestions.push(s);
    }
    outcome.wordsExistApart = allExist && seen.size > 1;
  },

  indexOf(hay, term, start, wholeWord) {
    let i = start;
    while (true) {
      i = hay.indexOf(term, i);
      if (i < 0) return -1;
      if (!wholeWord || SearchEngine.isBoundary(hay, i, term.length)) return i;
      i++;
    }
  },

  isBoundary(s, start, length) {
    const end = start + length;
    const before = start === 0 || !ArabicText.isWordChar(s[start - 1]);
    const after = end >= s.length || !ArabicText.isWordChar(s[end]);
    return before && after;
  },

  /** Moves the end of a match past the tashkeel of its last letter (a letter and its marks stay together). */
  endWithMarks(s, end) {
    while (end < s.length && (ArabicText.isDiacritic(s.charCodeAt(end)) || ArabicText.isFormatMark(s.charCodeAt(end)))) end++;
    return end;
  },

  /** Splits the original text into plain and matching segments for display: [{text, match}]. */
  highlight(original, terms, wholeWord) {
    if (!terms || terms.length === 0) return [{ text: original, match: false }];
    const map = [];
    const norm = ArabicText.normalize(original, !wholeWord, map);
    const ranges = [];
    for (const t of terms) {
      if (t.length === 0) continue;
      let i = 0;
      while ((i = SearchEngine.indexOf(norm, t, i, wholeWord)) >= 0) {
        ranges.push([map[i], SearchEngine.endWithMarks(original, map[i + t.length - 1] + 1)]);
        i += t.length;
      }
      // The text with tashkeel joins "و" to its word (وَقَالَ) where the plain text has "و قال":
      // a whole word found after a joined "و" is still that word.
      if (wholeWord) {
        i = 0;
        while ((i = norm.indexOf(t, i)) >= 0) {
          const end = i + t.length;
          const afterWaw = i >= 1 && norm[i - 1] === "و" && (i === 1 || !ArabicText.isWordChar(norm[i - 2]));
          if (afterWaw && (end >= norm.length || !ArabicText.isWordChar(norm[end])))
            ranges.push([map[i], SearchEngine.endWithMarks(original, map[end - 1] + 1)]);
          i = end;
        }
      }
    }
    if (ranges.length === 0) return [{ text: original, match: false }];

    ranges.sort((a, b) => a[0] - b[0]);
    const segments = [];
    let pos = 0, curStart = ranges[0][0], curEnd = ranges[0][1];
    for (let k = 1; k <= ranges.length; k++) {
      if (k < ranges.length && ranges[k][0] <= curEnd) { curEnd = Math.max(curEnd, ranges[k][1]); continue; }
      if (curStart > pos) segments.push({ text: original.slice(pos, curStart), match: false });
      segments.push({ text: original.slice(curStart, curEnd), match: true });
      pos = curEnd;
      if (k < ranges.length) { curStart = ranges[k][0]; curEnd = ranges[k][1]; }
    }
    if (pos < original.length) segments.push({ text: original.slice(pos), match: false });
    return segments;
  },
};

/** Finds books by name, with the same spelling tolerance as the text search. */
const BookFinder = {
  reference: /^(?<name>.*?[^\d\s:.,،\-])\s*(?:(?<ch>\d+)\s*(?:[:.,،\-\s]\s*(?<v>\d+))?)?\s*$/,
  names: null,

  norm(s) { return ArabicText.normalize(ArabicText.cleanQuery(s), false, null).trim(); },

  namesOf(b) {
    if (!BookFinder.names) {
      BookFinder.names = new Map();
      for (const x of BibleData.books) BookFinder.names.set(x, [BookFinder.norm(x.shortName), BookFinder.norm(x.fullName)]);
    }
    return BookFinder.names.get(b);
  },

  // Usual Arabic abbreviations of the book names (keys already normalized: أ→ا، ؤ→ء، ة→ه، ى→ي).
  abbreviations: new Map(Object.entries({
    "تك": 1, "خر": 2, "لا": 3, "عد": 4, "تث": 5, "يش": 6, "قض": 7, "را": 8,
    "عز": 15, "نح": 16, "طو": 17, "يهو": 18, "اس": 19, "اي": 20, "مز": 21, "مزمور": 21,
    "ام": 22, "جا": 23, "نش": 24, "حك": 25, "سي": 26, "يشوع بن سيراخ": 26, "ابن سيراخ": 26,
    "اش": 27, "ار": 28, "مرا": 29, "با": 30, "حز": 31, "دا": 32, "هو": 33, "يء": 34,
    "عا": 35, "عو": 36, "يون": 37, "مي": 38, "نا": 39, "حب": 40, "صف": 41, "حج": 42,
    "زك": 43, "ملا": 44, "مت": 47, "مر": 48, "لو": 49, "يو": 50, "اع": 51, "رو": 52,
    "غل": 55, "اف": 56, "في": 57, "كو": 58, "تي": 63, "فل": 64, "عب": 65, "يع": 66,
    "يه": 72, "رء": 73,
  })),

  // Numbered books: "1 صم"، "2مل"، "1 كو"، "3 يو" …
  numbered: new Map(Object.entries({
    "صم": [9, 10], "مل": [11, 12], "اخ": [13, 14], "مك": [45, 46],
    "كو": [53, 54], "تس": [59, 60], "تي": [61, 62], "بط": [67, 68], "يو": [69, 70, 71],
  })),

  ordinals: [["الاول", "الاولي"], ["الثاني", "الثانيه"], ["الثالث", "الثالثه"]],

  byId(id) { return BibleData.byId.get(id) || null; },

  /**
   * Books named by the text: an abbreviation (تك، يو، 1 كو), a numbered name (1 يوحنا) or part of a name.
   * With fuzzy, a spelling that differs only in ا و ي ء (صموييل) is also accepted.
   */
  findBooks(text, fuzzy = true) {
    const q = BookFinder.norm(Numerals.toLatin(text || "")).replace(/\s+/g, " ");
    if (q.length === 0) return [];
    const om = /^([123])\s*(\D.*)$/.exec(q);
    if (om) {
      const n = +om[1];
      const rest = om[2].trim();
      const ids = BookFinder.numbered.get(rest);
      if (ids) return n <= ids.length ? [BookFinder.byId(ids[n - 1])] : [];
      const ordinal = BookFinder.ordinals[n - 1];
      return BookFinder.findBooks(rest, fuzzy).filter(b => BookFinder.namesOf(b)[0].split(" ").some(w => ordinal.includes(w)));
    }
    const result = [];
    const id = BookFinder.abbreviations.get(q);
    if (id) result.push(BookFinder.byId(id));
    for (const b of BookFinder.findPlain(q, fuzzy)) if (!result.includes(b)) result.push(b);
    return result;
  },

  findPlain(q, fuzzy) {
    let found = BookFinder.find(q);
    // "سفر التكوين" / "رسالة رومية" / "الرؤيا": try without the leading word or the article.
    if (found.length === 0 && (q.startsWith("سفر ") || q.startsWith("رساله ") || q.startsWith("انجيل ")))
      found = BookFinder.find(q.slice(q.indexOf(" ") + 1));
    if (found.length === 0 && q.startsWith("ال") && q.length > 3) found = BookFinder.find(q.slice(2));
    if (found.length === 0 && fuzzy) {
      const sk = BookFinder.skeleton(q);
      if (sk.length >= 3) found = BibleData.books.filter(b => BookFinder.namesOf(b).some(n => BookFinder.skeleton(n).includes(sk)));
    }
    return found;
  },

  /** Exact name first, then names that start with the text, then the rest (in book order). */
  find(q) {
    if (q.length === 0) return [];
    if (q.length <= 2)   // one or two letters: names (or one of their words) that start with them
      return BibleData.books.filter(b => BookFinder.namesOf(b)[0].split(" ").some(w => w.startsWith(q) || w.startsWith("ال" + q)));
    return BibleData.books
      .map(b => ({ b, n: BookFinder.namesOf(b) }))
      .filter(x => x.n[0].includes(q) || x.n[1].includes(q))
      .map(x => ({ b: x.b, rank: x.n[0] === q || x.n[1] === q ? 0 : x.n[0].startsWith(q) || x.n[0].startsWith("ال" + q) ? 1 : 2 }))
      .sort((a, b) => a.rank - b.rank || a.b.id - b.b.id)
      .map(x => x.b);
  },

  /** The book an abbreviation such as "تك"، "يو" or "1 كو" stands for, or null. */
  abbreviated(text) {
    const q = BookFinder.norm(Numerals.toLatin(text || "")).replace(/\s+/g, " ");
    const id = BookFinder.abbreviations.get(q);
    if (id) return BookFinder.byId(id);
    const om = /^([123])\s*(\D+)$/.exec(q);
    const ids = om ? BookFinder.numbered.get(om[2].trim()) : null;
    if (ids) {
      const n = +om[1];
      return n <= ids.length ? BookFinder.byId(ids[n - 1]) : null;
    }
    return null;
  },

  /** The name without ا و ي ء and spaces (spellings of hamza and long vowels differ). */
  skeleton(s) { return [...s].filter(c => c !== "ا" && c !== "و" && c !== "ي" && c !== "ء" && c !== " ").join(""); },

  /** Reads "يوحنا"، "يوحنا 3" or "يوحنا 3:16" (Arabic or English digits): [{book, chapter, verse, isReference, label, toolTip}]. */
  match(query, max) {
    const list = [];
    const s = Numerals.toLatin(ArabicText.cleanQuery(query || "")).trim().replace(/^"+|"+$/g, "");
    const m = BookFinder.reference.exec(s);
    if (!m) return list;
    const hasChapter = m.groups.ch !== undefined;
    const ch = hasChapter ? +m.groups.ch : 0;
    const v = m.groups.v !== undefined ? +m.groups.v : 0;
    const name = m.groups.name;
    // Without a chapter, two letters are too common in the text ("لا"، "في") to stand for a book.
    if (BookFinder.norm(name).length < (hasChapter ? 2 : 3)) return list;
    // An abbreviation names one book. Otherwise a misspelled name is only guessed when a
    // chapter follows ("صموييل 3"), so that ordinary words in the search box don't turn into books.
    const abbreviated = BookFinder.abbreviated(name);
    const books = abbreviated && hasChapter ? [abbreviated] : BookFinder.findBooks(name, hasChapter);
    for (const b of books) {
      if (list.length >= max) break;
      const bm = { book: b, chapter: b.chapters[0], verse: null, isReference: hasChapter };
      if (hasChapter) {
        if (ch < 1 || ch > b.chapterCount) continue;
        bm.chapter = b.chapters[ch - 1];
        if (v >= 1 && v <= bm.chapter.verses.length) bm.verse = bm.chapter.verses[v - 1];
        bm.label = b.shortName + " " + Numerals.n(ch) + (bm.verse ? ":" + Numerals.n(v) : "");
        bm.toolTip = "افتح " + (b.isPsalms ? "المزمور " : "الأصحاح ") + Numerals.n(ch)
                   + (bm.verse ? " عند الآية " + Numerals.n(v) : "") + " من " + (b.fullName || b.shortName);
      } else {
        bm.label = b.shortName;
        bm.toolTip = "افتح " + (b.fullName || b.shortName) + " — " + (b.isOld ? "العهد القديم" : "العهد الجديد");
      }
      list.push(bm);
    }
    return list;
  },
};
