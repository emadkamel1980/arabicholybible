/*
 * The text and its tashkeel, read from the same files as the Windows program (src\BibleData.cs):
 *   bible.tsv.gz:    "#B id OT|NT short full deutero chapters", "#T book chapter title", "book chapter verse text"
 *   tashkeel.tsv.gz: "book chapter verse text", "#T book chapter title"
 * Both arrive as base64 in data/bible.js and data/tashkeel.js (see tools/build_web.py).
 */
"use strict";

class Book {
  constructor() { this.chapters = []; }
  get chapterCount() { return this.chapters.length; }
  get isPsalms() { return this.shortName === "المزامير"; }
  /** "" (protocanonical), "full" (deuterocanonical book) or "additions" (has deuterocanonical additions). */
  get tag() { return this.deutero === "full" ? "قانوني ثانٍ" : this.deutero === "additions" ? "به تتمة" : null; }
  get tagToolTip() {
    return this.deutero === "full" ? "من الأسفار القانونية الثانية"
      : this.deutero === "additions" ? "يتضمن تتمة من الأسفار القانونية الثانية" : null;
  }
}

class Chapter {
  constructor(book, number) { this.book = book; this.number = number; this.title = null; this.vowelledTitle = null; this.verses = []; }
  /** The title as shown: with tashkeel when that is on and available. */
  get shownTitle() { return BibleData.showTashkeel && this.vowelledTitle ? this.vowelledTitle : this.title; }
}

class Verse {
  constructor(chapter, number, text) { this.chapter = chapter; this.number = number; this.text = text; this.vowelled = null; }
  /** The text as shown: with tashkeel when that is on and available. */
  get shown() { return BibleData.showTashkeel && this.vowelled ? this.vowelled : this.text; }
  get reference() { return this.chapter.book.shortName + " " + this.chapter.number + ":" + this.number; }
}

const BibleData = {
  books: [],
  allChapters: [],
  allVerses: [],
  showTashkeel: true,
  vowelledCount: 0,
  indexed: false,

  async gunzipBase64(b64) {
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"));
    return await new Response(stream).text();
  },

  /** Loads the text and its tashkeel; progress (if given) receives 0-1 now and then. */
  async load(progress) {
    const report = f => { if (progress) progress(f); };
    const pause = () => new Promise(r => setTimeout(r, 0));
    const books = [], byId = new Map(), verses = [];

    const text = await BibleData.gunzipBase64(window.BIBLE_GZ);
    report(0.15);
    await pause();
    const lines = text.split("\n");
    for (let n = 0; n < lines.length; n++) {
      if (n % 6000 === 0 && n > 0) { report(0.15 + 0.5 * n / lines.length); await pause(); }
      const line = lines[n].replace(/\r$/, "");
      if (line.length === 0) continue;
      if (line.startsWith("#B\t")) {
        const p = line.split("\t");
        const b = new Book();
        b.id = +p[1]; b.isOld = p[2] === "OT"; b.shortName = p[3]; b.fullName = p[4]; b.deutero = p[5];
        const count = +p[6];
        for (let c = 1; c <= count; c++) b.chapters.push(new Chapter(b, c));
        books.push(b);
        byId.set(b.id, b);
      } else if (line.startsWith("#T\t")) {
        const p = split4(line);
        byId.get(+p[1]).chapters[+p[2] - 1].title = p[3];
      } else {
        const p = split4(line);
        const ch = byId.get(+p[0]).chapters[+p[1] - 1];
        const v = new Verse(ch, +p[2], p[3]);
        ch.verses.push(v);
        verses.push(v);
      }
    }

    const chapters = [];
    let oldN = 0, newN = 0;
    for (const b of books) {
      b.numberInTestament = b.isOld ? ++oldN : ++newN;
      for (const c of b.chapters) { c.globalIndex = chapters.length; chapters.push(c); }
    }
    BibleData.books = books;
    BibleData.allChapters = chapters;
    BibleData.allVerses = verses;
    BibleData.byId = byId;
    report(0.65);
    await pause();
    await BibleData.loadTashkeel(byId, f => report(0.65 + 0.35 * f));
    report(1);
  },

  async loadTashkeel(byId, progress) {
    if (!window.TASHKEEL_GZ) return;
    const text = await BibleData.gunzipBase64(window.TASHKEEL_GZ);
    progress(0.3);
    const lines = text.split("\n");
    let count = 0;
    for (let n = 0; n < lines.length; n++) {
      if (n % 6000 === 0 && n > 0) { progress(0.3 + 0.7 * n / lines.length); await new Promise(r => setTimeout(r, 0)); }
      const line = lines[n].replace(/\r$/, "");
      if (line.length === 0) continue;
      const p = split4(line);
      if (p.length < 4) continue;
      if (p[0] === "#T") {
        const tb = byId.get(+p[1]), tc = +p[2];
        if (tb && tc >= 1 && tc <= tb.chapters.length) tb.chapters[tc - 1].vowelledTitle = p[3];
        continue;
      }
      const b = byId.get(+p[0]);
      const c = +p[1], v = +p[2];
      if (!b || c < 1 || c > b.chapters.length) continue;
      const ch = b.chapters[c - 1];
      if (v >= 1 && v <= ch.verses.length && ch.verses[v - 1].number === v) {
        ch.verses[v - 1].vowelled = p[3];
        count++;
      }
    }
    BibleData.vowelledCount = count;
  },

  /** Builds the normalized search text once (after start-up, or at the first search). */
  ensureIndex() {
    if (BibleData.indexed) return;
    for (const v of BibleData.allVerses) {
      if (v.normWords !== undefined) continue;
      v.normJoined = ArabicText.normalize(v.text, true, null);
      v.normWords = ArabicText.normalize(v.text, false, null);
    }
    Vocabulary.build(BibleData.allVerses.map(v => v.text));
    BibleData.indexed = true;
  },

  /** The same as ensureIndex, in small steps so that the page keeps answering meanwhile. */
  ensureIndexAsync() {
    if (BibleData.indexed) return Promise.resolve();
    if (BibleData.indexing) return BibleData.indexing;
    BibleData.indexing = (async () => {
      const all = BibleData.allVerses;
      for (let i = 0; i < all.length; i++) {
        const v = all[i];
        if (v.normWords === undefined) {
          v.normJoined = ArabicText.normalize(v.text, true, null);
          v.normWords = ArabicText.normalize(v.text, false, null);
        }
        if (i % 2500 === 2499) await new Promise(r => setTimeout(r, 0));
        if (BibleData.indexed) return;    // a search finished the work meanwhile
      }
      BibleData.ensureIndex();
    })();
    return BibleData.indexing;
  },

  findChapter(bookId, chapter) {
    const b = BibleData.byId.get(bookId);
    if (!b) return null;
    return chapter >= 1 && chapter <= b.chapters.length ? b.chapters[chapter - 1] : b.chapters[0];
  },

  previous(c) { return c.globalIndex > 0 ? BibleData.allChapters[c.globalIndex - 1] : null; },
  next(c) { return c.globalIndex < BibleData.allChapters.length - 1 ? BibleData.allChapters[c.globalIndex + 1] : null; },
};

/** Splits "a\tb\tc\trest…" into at most four parts (the text itself may hold no tab, but stay safe). */
function split4(line) {
  const out = [];
  let start = 0;
  for (let k = 0; k < 3; k++) {
    const i = line.indexOf("\t", start);
    if (i < 0) break;
    out.push(line.slice(start, i));
    start = i + 1;
  }
  out.push(line.slice(start));
  return out;
}
