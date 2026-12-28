/*
 * The web version of the program: the same window as src\MainWindow.xaml.cs, AboutWindow and SplashWindow,
 * with the same behaviour (navigation, search, settings, colors, digits, tashkeel, copying, shortcuts).
 */
"use strict";

const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const sleep = ms => new Promise(r => setTimeout(r, ms));
/** Lets the page draw what changed (such as "جارٍ البحث…") before a long step; also works in a background tab. */
const nextFrame = () => new Promise(r => setTimeout(r, 16));

/** The start-up screen stays at least this long (as App.xaml.cs in the Windows program). */
const MinSplashMilliseconds = 5000;
const MaxTextWidth = 940;
const ResultsPage = 120;

const Developer = {
  arabic: "م. عماد كامل عبده إسكندر",
  english: "Eng. Emad Kamel Abdou Iskander",
  email: "eng.emadkamel@gmail.com",
  phone: "+201551157073",
  credit: "قام بتطوير النسخة البرمجية للكتاب المقدس مع الأسفار القانونية الثانية - باللغة العربية.",
};

// Color dots offered in the custom color editor, for each part being colored.
const BackgroundDots = ["#FFFFFF", "#FBF8F2", "#FAF3E3", "#F4EAD5", "#EFF4EA", "#EEF4FA", "#F3F0FA", "#FBEFF1", "#F4F4F4", "#E6E2DA",
  "#2B2C30", "#202227", "#15203A", "#16221B", "#2A2119", "#241A2C", "#121212", "#000000"];
const TextDots = ["#000000", "#1C1C1C", "#2A2420", "#3B2C1F", "#1E2A1B", "#172231", "#3A1F2B", "#4A4038",
  "#FFFFFF", "#F2F2F2", "#E8E4DA", "#ECDDC6", "#DCE8DC", "#E2E8F1", "#F3E6C8", "#D6D1C4"];
const AccentDots = ["#8C1D3D", "#B3261E", "#8A4A1C", "#B85C00", "#3B6B2C", "#00796B", "#1D5A96", "#3F4A8A", "#6A2C8E",
  "#DDB66E", "#F2C14E", "#E58F65", "#9BCF8A", "#6FD0C0", "#7FB2F0", "#B9A2F0", "#E58FA5"];

const App = {
  settings: null,
  current: null,
  targetVerse: null,
  highlightTerms: null,
  highlightWholeWord: false,
  oldBooks: [],
  newBooks: [],
  colorTarget: "bg",
  appliedDark: false,
  searchVersion: 0,
  searchTimer: 0,
  colorTimer: 0,
  saveTimer: 0,
  scope: "all",
  wholeWord: false,
  results: [],
  resultsShown: 0,
  resultsTerms: null,
  selectedResult: null,
  bookFilterFound: null,
  lastPointer: "mouse",
  wheelDelta: 0,
};

// ====================================================================== start-up

const Splash = {
  set(percent, status, ms) {
    if (status) $("splashStatus").textContent = status;
    percent = Math.max(0, Math.min(100, percent));
    const bar = $("splashBar");
    // Short steps ease out; the long last run to 100 moves at an even pace.
    bar.style.transition = ms > 0 ? `width ${ms}ms ${ms <= 1000 ? "cubic-bezier(.25,.46,.45,.94)" : "linear"}` : "none";
    bar.style.width = percent + "%";
    $("splash").setAttribute("aria-valuenow", String(Math.round(percent)));
  },
  close() {
    const s = $("splash");
    s.classList.add("closing");
    setTimeout(() => s.remove(), 260);
  },
};

/** Loads a data file; a dropped connection (common on phones) is tried again twice before giving up. */
function loadScript(src, attempt = 1) {
  return new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = attempt === 1 ? src : src + "?retry=" + attempt;
    s.onload = resolve;
    s.onerror = () => {
      s.remove();
      if (attempt >= 3) { reject(new Error(src)); return; }
      setTimeout(() => loadScript(src, attempt + 1).then(resolve, reject), 800 * attempt);
    };
    document.head.appendChild(s);
  });
}

async function start() {
  const t0 = performance.now();
  const firstRun = !hasSavedSettings();
  App.settings = AppSettings.load();
  // A phone's screen is narrow: the first run there starts at a smaller size (36 elsewhere, as in the Windows program).
  if (firstRun && window.innerWidth < 700) App.settings.fontSize = 26;
  Numerals.arabic = App.settings.digits !== "latin";
  const info = window.BUILD_INFO || { version: "1.0", build: 0 };
  $("splashVersion").textContent = "الإصدار " + Numerals.apply(info.version);
  ThemeManager.apply(App.settings.activeScheme());
  Splash.set(4, "جارٍ تحميل نص الكتاب المقدس…", 250);

  try {
    const scripts = Promise.all([loadScript("data/bible.js"), loadScript("data/tashkeel.js")]);
    const fontsReady = Promise.all([
      document.fonts.load('36px "Amiri"'), document.fonts.load('bold 28px "Amiri"'),
    ]).catch(() => null);
    await scripts;
    let tashkeelShown = false;
    await BibleData.load(f => {
      let status = null;
      if (f >= 0.65 && !tashkeelShown) { tashkeelShown = true; status = "جارٍ تحميل التشكيل…"; }
      Splash.set(4 + 46 * f, status, 180);
    });
    Splash.set(56, "جارٍ تجهيز الواجهة…", 200);
    await FontCatalog.loadImported();
    await Promise.race([fontsReady, sleep(2500)]);
    buildUi();
    $("app").hidden = false;
    openStartChapter();

    const left = Math.max(350, MinSplashMilliseconds - (performance.now() - t0));
    Splash.set(100, "جارٍ فتح البرنامج…", left);
    // The search index is built while the screen waits (in small steps, so the bar keeps moving).
    await Promise.all([sleep(left), BibleData.ensureIndexAsync()]);
    Splash.close();
    $("reader").focus({ preventScroll: true });
  } catch (e) {
    $("splashStatus").textContent = "تعذّر تحميل البرنامج: " + (e && e.message ? e.message : e);
    $("splashBar").style.background = "#B3261E";
  }
}

function hasSavedSettings() {
  try { return !!localStorage.getItem(AppSettings.Key); } catch (e) { return false; }
}

function buildUi() {
  const s = App.settings;
  App.oldBooks = BibleData.books.filter(b => b.isOld);
  App.newBooks = BibleData.books.filter(b => !b.isOld);

  FontCatalog.build();
  if (!FontCatalog.find(s.fontFamily) && !FontCatalog.isAvailable(s.fontFamily)) s.fontFamily = "Amiri";
  const sample = BibleData.findChapter(1, 1);
  if (sample) $("customPreviewVerse").textContent = sample.verses[0].text;

  BibleData.showTashkeel = s.tashkeel;
  wireEvents();
  wireAppStore();
  applyNumerals(false);
  applyDisplaySettings(false);
  applyColors(true);
  showColorDots();
  setScope("all", false);
  $("listDeviceFonts").hidden = !FontCatalog.canListDevice();

  if ("serviceWorker" in navigator && (location.protocol === "https:" || /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname))) {
    navigator.serviceWorker.register("sw.js").catch(() => { /* works without the offline copy */ });
  }
}

/** The chapter in the address (#b=50&c=3&v=16), else the last one read. */
function openStartChapter() {
  const fromLink = chapterFromHash();
  if (fromLink) { showChapter(fromLink.chapter, fromLink.verse); return; }
  const start = BibleData.findChapter(App.settings.bookId, App.settings.chapter) || BibleData.allChapters[0];
  App.homeChapter = start;
  showChapter(start, null);
}

function chapterFromHash() {
  const p = new URLSearchParams(location.hash.replace(/^#/, ""));
  const b = parseInt(p.get("b"), 10), c = parseInt(p.get("c"), 10), v = parseInt(p.get("v"), 10);
  if (!b || !BibleData.byId.has(b)) return null;
  const chapter = BibleData.findChapter(b, c || 1);
  const verse = v >= 1 && v <= chapter.verses.length ? chapter.verses[v - 1] : null;
  return { chapter, verse };
}

function updateHash() {
  if (!App.current) return;
  let h = "#b=" + App.current.book.id + "&c=" + App.current.number;
  if (App.targetVerse) h += "&v=" + App.targetVerse.number;
  if (location.hash !== h) {
    try { history.replaceState(null, "", h); } catch (e) { /* file:// in some browsers */ }
  }
}

function saveSoon() {
  clearTimeout(App.saveTimer);
  App.saveTimer = setTimeout(() => App.settings.save(), 300);
}

const isNarrow = () => window.matchMedia("(max-width: 1000px)").matches;
/** Below this width the results float over the reading area (and give way to it after a choice). */
const resultsFloat = () => window.matchMedia("(max-width: 1199px)").matches;

// ====================================================================== events

function wireEvents() {
  $("oldTestament").addEventListener("click", () => showTestament(true));
  $("newTestament").addEventListener("click", () => showTestament(false));
  $("bookList").addEventListener("click", e => {
    const item = e.target.closest(".book-item");
    if (item) selectBook(BibleData.byId.get(+item.dataset.id));
  });
  $("bookList").addEventListener("keydown", e => listArrows(e, ".book-item", el => selectBook(BibleData.byId.get(+el.dataset.id))));
  $("chapterList").addEventListener("click", e => {
    const item = e.target.closest(".chapter-item");
    if (!item) return;
    const ch = App.current.book.chapters[+item.dataset.n - 1];
    if (ch !== App.current) showChapter(ch, null);
    if (isNarrow()) closeDrawer();
  });
  $("chapterList").addEventListener("keydown", chapterArrows);
  $("prevButton").addEventListener("click", goPrevious);
  $("nextButton").addEventListener("click", goNext);

  const box = $("searchBox");
  if (window.ResizeObserver) new ResizeObserver(fitSearchHint).observe(box);
  box.addEventListener("input", onSearchInput);
  box.addEventListener("keydown", onSearchKeyDown);
  $("clearSearch").addEventListener("click", () => { box.value = ""; onSearchInput(); box.focus(); });
  $("closeResults").addEventListener("click", closeResults);
  $("resultsList").addEventListener("click", e => {
    const item = e.target.closest(".result-item");
    if (item) chooseResult(+item.dataset.i);
  });
  $("resultsList").addEventListener("keydown", e => listArrows(e, ".result-item", el => chooseResult(+el.dataset.i, true)));
  $("resultsList").addEventListener("scroll", () => {
    const l = $("resultsList");
    if (l.scrollTop + l.clientHeight > l.scrollHeight - 800) renderMoreResults();
  });
  document.querySelectorAll("[data-scope]").forEach(b => b.addEventListener("click", () => setScope(b.dataset.scope, true)));
  $("wholeWord").addEventListener("click", () => {
    App.wholeWord = !App.wholeWord;
    $("wholeWord").setAttribute("aria-pressed", String(App.wholeWord));
    startSearch();
  });
  $("bookMatchesList").addEventListener("click", e => {
    const b = e.target.closest("[data-match]");
    if (!b) return;
    const m = App.bookMatches[+b.dataset.match];
    if (m) { showChapter(m.chapter, m.verse); if (resultsFloat()) collapseResults(); }
  });
  $("suggestionsList").addEventListener("click", e => {
    const b = e.target.closest("[data-suggestion]");
    if (b) useSuggestion(App.suggestions[+b.dataset.suggestion]);
  });
  $("showResults").addEventListener("click", () => {
    $("resultsPanel").classList.remove("collapsed");
    $("showResults").hidden = true;
  });

  $("fontLarger").addEventListener("click", () => setFontSize(App.settings.fontSize + 2));
  $("fontSmaller").addEventListener("click", () => setFontSize(App.settings.fontSize - 2));
  $("fontSizeSlider").addEventListener("input", e => setFontSize(+e.target.value));
  $("fontList").addEventListener("click", e => {
    const item = e.target.closest(".font-item");
    if (!item || item.dataset.name.toLowerCase() === App.settings.fontFamily.toLowerCase()) return;
    App.settings.fontFamily = item.dataset.name;
    applyDisplaySettings(true);
  });
  $("fontFilter").addEventListener("input", renderFontList);
  $("addFontButton").addEventListener("click", () => $("fontFile").click());
  $("fontFile").addEventListener("change", addFontsFromFiles);
  $("listDeviceFonts").addEventListener("click", listDeviceFonts);
  document.querySelectorAll("[data-mode]").forEach(b => b.addEventListener("click", () => setMode(b.dataset.mode)));
  $("schemeList").addEventListener("click", e => {
    const item = e.target.closest(".scheme-item");
    if (!item) return;
    const dark = App.settings.effectiveDark();
    App.settings.setSchemeId(dark, item.dataset.id);
    applyColors(true);
    saveSoon();
  });
  $("customizeToggle").addEventListener("click", () => {
    const open = $("customizeToggle").getAttribute("aria-expanded") !== "true";
    $("customizeToggle").setAttribute("aria-expanded", String(open));
    $("customPanel").hidden = !open;
  });
  document.querySelectorAll("[data-target]").forEach(b => b.addEventListener("click", () => setColorTarget(b.dataset.target)));
  $("colorDots").addEventListener("click", e => {
    const dot = e.target.closest("[data-hex]");
    if (!dot) return;
    const c = ColorMath.hex(dot.dataset.hex);
    editCustom(s => setTarget(s, c), true);
  });
  for (const id of ["hueSlider", "satSlider", "lightSlider"]) $(id).addEventListener("input", onHslChanged);
  $("hexBox").addEventListener("input", onHexChanged);
  $("hexBox").addEventListener("blur", () => updateColorEditor(false));
  $("fixContrast").addEventListener("click", () => editCustom(s => { s.text = ColorMath.ensureContrast(s.text, s.background, 7.05); }, true));
  document.querySelectorAll("[data-layout]").forEach(b => b.addEventListener("click", () => setLayout(b.dataset.layout === "paragraph")));
  document.querySelectorAll("[data-tashkeel]").forEach(b => b.addEventListener("click", () => setTashkeel(b.dataset.tashkeel === "on")));
  document.querySelectorAll("[data-digits]").forEach(b => b.addEventListener("click", () => setDigits(b.dataset.digits)));
  $("aboutButton").addEventListener("click", showAbout);
  $("settingsButton").addEventListener("click", () => (settingsOpen() ? closeSettings() : openSettings()));

  $("bookFilter").addEventListener("input", applyBookFilter);
  $("bookFilter").addEventListener("keydown", onBookFilterKeyDown);
  $("clearBookFilter").addEventListener("click", () => { $("bookFilter").value = ""; applyBookFilter(); $("bookFilter").focus(); });

  $("menuButton").addEventListener("click", () => ($("sidebar").classList.contains("open") ? closeDrawer() : openDrawer()));
  $("sidebarScrim").addEventListener("click", closeDrawer);

  $("copyInfo").addEventListener("click", async () => {
    if (await copyText(aboutSummary())) $("copyInfoText").textContent = "نُسخت المعلومات";
  });
  $("closeAbout").addEventListener("click", () => $("aboutDialog").close());
  $("aboutDialog").addEventListener("click", e => { if (e.target === $("aboutDialog")) $("aboutDialog").close(); });

  const reader = $("reader");
  reader.addEventListener("wheel", onReaderWheel, { passive: false });
  reader.addEventListener("contextmenu", onReaderContextMenu);
  document.addEventListener("pointerdown", e => {
    App.lastPointer = e.pointerType || "mouse";
    if (!$("contextMenu").hidden && !e.target.closest("#contextMenu")) hideContextMenu();
    if (settingsOpen() && !e.target.closest("#settingsPanel") && !e.target.closest("#settingsButton")) closeSettings();
  }, true);
  $("contextMenu").addEventListener("click", e => {
    const b = e.target.closest("[data-cmd]");
    if (!b) return;
    hideContextMenu();
    if (b.dataset.cmd === "copy") copyText(window.getSelection().toString());
    else if (b.dataset.cmd === "selectAll") selectReader();
    else copyChapter();
  });
  window.addEventListener("keydown", onWindowKeyDown, true);
  window.addEventListener("resize", () => { if (settingsOpen()) positionSettings(); hideContextMenu(); });
  window.addEventListener("hashchange", () => {
    const link = chapterFromHash();
    if (link && (link.chapter !== App.current || link.verse !== App.targetVerse)) showChapter(link.chapter, link.verse);
  });
  window.addEventListener("pagehide", () => App.settings.save());
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") App.settings.save(); });
  if (window.matchMedia) {
    window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => {
      if (App.settings.mode === "system" && App.settings.effectiveDark() !== App.appliedDark) applyColors(true);
    });
  }
}

/** Up and down arrows move through a list and open the item, as in the Windows lists. */
function listArrows(e, selector, open) {
  if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
  const items = [...e.currentTarget.querySelectorAll(selector)];
  const i = items.indexOf(document.activeElement);
  const next = items[Math.max(0, Math.min(items.length - 1, i < 0 ? 0 : i + (e.key === "ArrowDown" ? 1 : -1)))];
  if (!next) return;
  e.preventDefault();
  next.focus();
  open(next);
}

function chapterArrows(e) {
  const items = [...$("chapterList").querySelectorAll(".chapter-item")];
  const i = items.indexOf(document.activeElement);
  if (i < 0) return;
  let j = i;
  const perRow = Math.max(1, items.filter(x => x.offsetTop === items[0].offsetTop).length);
  if (e.key === "ArrowLeft") j = i + 1;          // right to left: the next number is on the left
  else if (e.key === "ArrowRight") j = i - 1;
  else if (e.key === "ArrowDown") j = i + perRow;
  else if (e.key === "ArrowUp") j = i - perRow;
  else return;
  e.preventDefault();
  j = Math.max(0, Math.min(items.length - 1, j));
  items[j].focus();
  const ch = App.current.book.chapters[+items[j].dataset.n - 1];
  if (ch !== App.current) showChapter(ch, null, true);
}

// ====================================================================== navigation

function showTestament(old) {
  clearBookFilterQuietly();
  const list = old ? App.oldBooks : App.newBooks;
  renderBookList(list, App.current && App.current.book.isOld === old ? App.current.book : null);
  setChecked($("oldTestament"), old);
  setChecked($("newTestament"), !old);
  $("booksCount").textContent = ArabicCount.books(list.length);
  const sel = $("bookList").querySelector('[aria-selected="true"]') || $("bookList").firstElementChild;
  if (sel) scrollIntoList($("bookList"), sel, true);
}

function selectBook(book) {
  if (!book) return;
  if (!App.current || book !== App.current.book) showChapter(book.chapters[0], null);
  if (bookFilterActive()) setTimeout(() => { $("bookFilter").value = ""; applyBookFilter(); }, 0);
}

function goPrevious() {
  const p = App.current ? BibleData.previous(App.current) : null;
  if (p) showChapter(p, null);
}

function goNext() {
  const n = App.current ? BibleData.next(App.current) : null;
  if (n) showChapter(n, null);
}

function showChapter(ch, target, keepFocus) {
  App.current = ch;
  App.targetVerse = target || null;
  App.settings.bookId = ch.book.id;
  App.settings.chapter = ch.number;
  saveSoon();

  syncNavigation(keepFocus);
  const b = ch.book;
  $("bookTitle").textContent = b.shortName;
  $("chapterTitle").textContent = (b.isPsalms ? "المزمور " : "الأصحاح ") + Numerals.n(ch.number);
  const info = [];
  if (b.fullName !== b.shortName) info.push(b.fullName);
  info.push(b.isOld ? "العهد القديم" : "العهد الجديد");
  info.push(ArabicCount.chapters(b.chapterCount, b.isPsalms));
  if (b.tagToolTip) info.push(b.tagToolTip);
  $("bookInfo").textContent = info.join("  ·  ");
  $("bookInfo").title = info.join("  ·  ");
  updateWindowTitle();
  updateHash();

  $("prevButton").disabled = !BibleData.previous(ch);
  $("nextButton").disabled = !BibleData.next(ch);
  renderChapter(false);
}

function syncNavigation(keepFocus) {
  const cur = App.current, old = cur.book.isOld;
  setChecked($("oldTestament"), old && !bookFilterActive());
  setChecked($("newTestament"), !old && !bookFilterActive());
  if (!bookFilterActive()) {
    const list = old ? App.oldBooks : App.newBooks;
    renderBookList(list, cur.book);
    $("booksCount").textContent = ArabicCount.books(list.length);
    const sel = $("bookList").querySelector('[aria-selected="true"]');
    if (sel) scrollIntoList($("bookList"), sel, false);
  } else {
    $("bookList").querySelectorAll(".book-item").forEach(el => el.setAttribute("aria-selected", String(+el.dataset.id === cur.book.id)));
  }

  const chList = $("chapterList");
  if (chList.dataset.book !== String(cur.book.id) || chList.dataset.digits !== String(Numerals.arabic)) {
    chList.innerHTML = cur.book.chapters.map(c =>
      `<button class="chapter-item" type="button" role="option" data-n="${c.number}" aria-selected="false">${Numerals.n(c.number)}</button>`).join("");
    chList.dataset.book = String(cur.book.id);
    chList.dataset.digits = String(Numerals.arabic);
  }
  chList.querySelectorAll(".chapter-item").forEach(el => {
    const on = +el.dataset.n === cur.number;
    el.setAttribute("aria-selected", String(on));
    el.tabIndex = on ? 0 : -1;
  });
  const selCh = chList.querySelector('[aria-selected="true"]');
  if (selCh) {
    scrollIntoList(chList, selCh, false);
    if (keepFocus) selCh.focus();
  }
  $("chaptersHeader").textContent = cur.book.isPsalms ? "المزامير" : "الأصحاحات";
  $("chapterCount").textContent = ArabicCount.chapters(cur.book.chapterCount, cur.book.isPsalms);
}

function renderBookList(list, selected) {
  const el = $("bookList");
  el.innerHTML = list.map(b => {
    const tag = b.tag ? `<span class="book-tag" title="${esc(b.tagToolTip)}">${b.tag}</span>` : "<span></span>";
    const sel = b === selected;
    return `<button class="book-item" type="button" role="option" data-id="${b.id}" aria-selected="${sel}" tabindex="${sel ? 0 : -1}" title="${esc(b.fullName)}">`
      + `<span class="book-num">${Numerals.n(b.numberInTestament)}</span><span class="book-name">${esc(b.shortName)}</span>${tag}`
      + `<span class="book-chapters">${Numerals.n(b.chapterCount)}</span></button>`;
  }).join("");
  if (!selected && el.firstElementChild) el.firstElementChild.tabIndex = 0;
}

/** Scrolls a list so that an item is in view (centered when asked), without moving the page. */
function scrollIntoList(list, item, center) {
  const top = item.offsetTop - list.offsetTop, bottom = top + item.offsetHeight;
  if (center) { list.scrollTop = top - (list.clientHeight - item.offsetHeight) / 2; return; }
  if (top < list.scrollTop) list.scrollTop = top - 4;
  else if (bottom > list.scrollTop + list.clientHeight) list.scrollTop = bottom - list.clientHeight + 4;
}

function setChecked(el, on) { el.setAttribute("aria-checked", String(!!on)); }

function openDrawer() {
  $("sidebar").classList.add("open");
  $("sidebarScrim").hidden = false;
  $("menuButton").setAttribute("aria-expanded", "true");
  const sel = $("bookList").querySelector('[aria-selected="true"]');
  if (sel) scrollIntoList($("bookList"), sel, true);
}

function closeDrawer() {
  $("sidebar").classList.remove("open");
  $("sidebarScrim").hidden = true;
  $("menuButton").setAttribute("aria-expanded", "false");
}

// ====================================================================== reading area

/**
 * The App Store card (the website only): above the text when the site opens, and below it once another chapter is opened,
 * so it never stands between the reader and the next text. Closing it is remembered; its row in the settings stays.
 */
function wireAppStore() {
  const card = $("getApp"), row = $("appStoreLink");
  if (!card || !row) return;   // the phone apps are built from these files without it
  const android = /Android/i.test(navigator.userAgent);
  row.hidden = android;
  let closed = false;
  try { closed = localStorage.getItem("getAppClosed") === "1"; } catch (e) { /* private window */ }
  if (android || closed) { card.remove(); return; }
  $("closeGetApp").addEventListener("click", () => {
    card.remove();
    try { localStorage.setItem("getAppClosed", "1"); } catch (e) { /* private window */ }
    $("reader").focus({ preventScroll: true });
  });
}

function renderChapter(keepScrollPosition) {
  const cur = App.current;
  if (!cur) return;
  const reader = $("reader"), doc = $("doc"), card = $("getApp");
  if (card && App.firstShown && App.firstShown !== cur) doc.after(card);
  App.firstShown = App.firstShown || cur;
  const ratio = reader.scrollHeight > 0 ? reader.scrollTop / reader.scrollHeight : 0;
  const size = App.settings.fontSize;
  doc.style.setProperty("--reader-size", size + "px");
  doc.style.setProperty("--line-h", Math.round(size * 1.8) + "px");
  doc.style.setProperty("--para-gap", Math.round(size * 0.42) + "px");
  doc.style.setProperty("--vn-size", Math.max(11, Math.round(size * 0.52)) + "px");
  doc.style.setProperty("--title-size", Math.round(size * 0.78) + "px");
  doc.style.setProperty("--title-gap", Math.round(size * 0.9) + "px");
  doc.classList.toggle("continuous", App.settings.continuous);

  let html = "";
  if (cur.title) html += `<p class="ch-title">${esc(cur.shownTitle)}</p>`;
  const target = App.targetVerse;
  if (App.settings.continuous) {
    html += "<p>" + cur.verses.map(v =>
      `<span class="verse${v === target ? " target" : ""}" data-v="${v.number}"><sup class="vn">${Numerals.n(v.number)}</sup>&nbsp;${verseHtml(v)}</span>`).join(" ") + "</p>";
  } else {
    html += cur.verses.map(v =>
      `<p class="verse-line${v === target ? " target" : ""}" data-v="${v.number}"><sup class="vn">${Numerals.n(v.number)}</sup>&nbsp;${verseHtml(v)}</p>`).join("");
  }
  doc.innerHTML = html;

  const el = target ? doc.querySelector(`[data-v="${target.number}"]`) : null;
  if (el) {
    reader.scrollTop += el.getBoundingClientRect().top - reader.getBoundingClientRect().top - reader.clientHeight * 0.28;
  } else {
    reader.scrollTop = keepScrollPosition ? ratio * reader.scrollHeight : 0;
  }
}

function verseHtml(v) {
  if (!App.highlightTerms || App.highlightTerms.length === 0) return esc(v.shown);
  return segmentsHtml(SearchEngine.highlight(v.shown, App.highlightTerms, App.highlightWholeWord));
}

function segmentsHtml(segments) {
  return segments.map(s => (s.match ? `<mark>${esc(s.text)}</mark>` : esc(s.text))).join("");
}

function chapterLabel(ch) {
  return (ch.book.isPsalms ? "المزمور " : "الأصحاح ") + Numerals.n(ch.number);
}

function copyChapter() {
  const cur = App.current;
  if (!cur) return;
  const lines = [cur.book.shortName + " — " + chapterLabel(cur)];
  if (cur.title) lines.push(cur.shownTitle);
  for (const v of cur.verses) lines.push(Numerals.n(v.number) + " " + v.shown);
  copyText(lines.join("\r\n") + "\r\n").then(ok => { if (ok) toast("نُسخ " + chapterLabel(cur) + " من " + cur.book.shortName); });
}

async function copyText(text) {
  if (!text) return false;
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch (e) {
    const area = document.createElement("textarea");
    area.value = text;
    area.style.position = "fixed";
    area.style.opacity = "0";
    document.body.appendChild(area);
    area.select();
    let ok = false;
    try { ok = document.execCommand("copy"); } catch (e2) { /* nothing to do */ }
    area.remove();
    return ok;
  }
}

function selectReader() {
  const range = document.createRange();
  range.selectNodeContents($("doc"));
  const sel = window.getSelection();
  sel.removeAllRanges();
  sel.addRange(range);
}

function onReaderContextMenu(e) {
  if (App.lastPointer === "touch") return;     // a finger keeps the device's own menu
  e.preventDefault();
  const menu = $("contextMenu");
  const sel = window.getSelection();
  menu.querySelector('[data-cmd="copy"]').disabled = !(sel && sel.toString().trim() && $("doc").contains(sel.anchorNode));
  menu.hidden = false;
  const w = menu.offsetWidth, h = menu.offsetHeight;
  // Right to left: the menu opens toward the left of the pointer, as in the Windows program.
  menu.style.left = Math.max(4, Math.min(e.clientX - w, window.innerWidth - w - 4)) + "px";
  menu.style.top = Math.min(e.clientY, window.innerHeight - h - 4) + "px";
  menu.querySelector("button:not(:disabled)").focus({ preventScroll: true });
}

function hideContextMenu() { $("contextMenu").hidden = true; }

function toast(text) {
  const t = $("toast");
  t.textContent = text;
  t.hidden = false;
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => { t.hidden = true; }, Math.max(2200, text.length * 60));
}

// ====================================================================== search

/** The full hint when it fits the search box, a shorter one on narrow screens (rather than a cut-off one). */
const SearchHints = ["ابحث في جميع نصوص الكتاب المقدس…", "ابحث في الكتاب المقدس…", "ابحث في الآيات…", "ابحث…"];

function fitSearchHint() {
  const box = $("searchBox");
  const room = box.clientWidth - 4;
  if (room <= 0) return;
  const ctx = fitSearchHint.ctx || (fitSearchHint.ctx = document.createElement("canvas").getContext("2d"));
  const cs = getComputedStyle(box);
  ctx.font = cs.fontWeight + " " + cs.fontSize + " " + cs.fontFamily;
  const hint = SearchHints.find(h => ctx.measureText(h).width <= room) || SearchHints[SearchHints.length - 1];
  if (box.placeholder !== hint) box.placeholder = hint;
}

function onSearchInput() {
  const box = $("searchBox");
  $("clearSearch").hidden = box.value.length === 0;
  clearTimeout(App.searchTimer);
  if (box.value.trim().length === 0) { closeResults(); return; }
  App.searchTimer = setTimeout(startSearch, 450);
}

async function onSearchKeyDown(e) {
  if (e.key !== "Enter" || e.isComposing) return;
  e.preventDefault();
  const refs = BookFinder.match($("searchBox").value, 1);
  const jump = refs.length === 1 && refs[0].isReference;
  if (jump) showChapter(refs[0].chapter, refs[0].verse);
  clearTimeout(App.searchTimer);
  await startSearch();
  // A phone's keyboard hides half the screen: put it away once the search is done.
  if (App.lastPointer === "touch") $("searchBox").blur();
  if (jump && resultsFloat()) collapseResults();
}

async function startSearch() {
  const query = $("searchBox").value;
  if (query.trim().length === 0) { closeResults(); return; }
  const options = {
    query, scope: App.scope, wholeWord: App.wholeWord,
    currentBook: App.current ? App.current.book : null,
  };
  const version = ++App.searchVersion;
  if (!BibleData.indexed) {
    openResultsPanel();
    $("resultsSummary").textContent = "جارٍ البحث…";
    await BibleData.ensureIndexAsync();
  }
  await nextFrame();
  if (version !== App.searchVersion) return;
  const outcome = SearchEngine.search(options);
  if (version !== App.searchVersion) return;
  showResults(outcome);
}

function openResultsPanel() {
  const panel = $("resultsPanel");
  panel.hidden = false;
  panel.classList.remove("collapsed");
  $("showResults").hidden = true;
}

function showResults(outcome) {
  openResultsPanel();
  App.results = outcome.results;
  App.resultsTerms = outcome.terms;
  App.resultsWholeWord = outcome.options.wholeWord;
  App.resultsShown = 0;
  // The same search again (other digits, tashkeel or scope): the chosen verse stays chosen.
  if (!outcome.results.includes(App.selectedResult)) App.selectedResult = null;
  const list = $("resultsList");
  list.innerHTML = "";
  list.scrollTop = 0;
  renderMoreResults();

  let summary, noText = "لا توجد نتائج مطابقة";
  if (outcome.tooShort) {
    summary = "اكتب حرفين على الأقل للبحث";
    noText = "اكتب كلمة أطول للبحث";
  } else {
    let scope = "";
    if (outcome.options.scope === SearchScope.Old) scope = " في العهد القديم";
    else if (outcome.options.scope === SearchScope.New) scope = " في العهد الجديد";
    else if (outcome.options.scope === SearchScope.Book && outcome.options.currentBook) scope = " في سفر " + outcome.options.currentBook.shortName;
    summary = outcome.results.length === 0
      ? "لا توجد نتائج" + scope
      : ArabicCount.results(outcome.results.length) + " في " + ArabicCount.books(outcome.bookCount) + scope;
    noText = outcome.wordsExistApart
      ? "كل كلمة موجودة في النص، لكن لا توجد آية تجمعها معاً" + scope
      : outcome.suggestions.length > 0 ? "لم ترد هذه الكلمة بهذه الكتابة في النص" : "لا توجد نتائج مطابقة";
  }
  $("noResultsText").textContent = noText;
  let noResults = outcome.results.length === 0;

  const books = outcome.tooShort ? [] : BookFinder.match(outcome.options.query, 6);
  App.bookMatches = books;
  $("bookMatchesList").innerHTML = books.map((m, i) =>
    `<button class="chip-button" type="button" data-match="${i}" title="${esc(m.toolTip)}"><svg class="icon tiny"><use href="#i-book"/></svg><span class="label">${esc(m.label)}</span></button>`).join("");
  $("bookMatches").hidden = books.length === 0;
  const isReference = books.length > 0 && books[0].isReference;
  $("bookMatchesLabel").textContent = isReference ? "انتقل إلى" : books.length === 1 ? "سفر بهذا الاسم" : "أسفار بهذا الاسم";
  if (outcome.results.length === 0 && books.length > 0) {
    noResults = false;
    summary = isReference ? "انقر المرجع لفتحه، أو اضغط Enter" : "لم ترد في الآيات، لكن يوجد " + ArabicCount.books(books.length) + " بهذا الاسم";
  }
  $("resultsSummary").textContent = summary;
  $("noResults").hidden = !noResults;

  App.suggestions = outcome.suggestions;
  $("suggestionsList").innerHTML = outcome.suggestions.map((s, i) =>
    `<button class="chip-button" type="button" data-suggestion="${i}"><span class="chip-word">${esc(s.word)}</span><span class="chip-count">${esc(ArabicCount.times(s.count))}</span></button>`).join("");
  $("suggestions").hidden = outcome.suggestions.length === 0;

  // A reference ("يو 3:16") is not words to look for in the text: nothing to highlight.
  App.highlightTerms = outcome.tooShort || (isReference && outcome.results.length === 0) ? null : outcome.terms;
  App.highlightWholeWord = outcome.options.wholeWord;
  renderChapter(true);
  updateResultsChip();
}

function renderMoreResults() {
  const list = $("resultsList");
  if (App.resultsShown >= App.results.length) return;
  const end = Math.min(App.results.length, App.resultsShown + ResultsPage);
  let html = "";
  for (let i = App.resultsShown; i < end; i++) {
    const v = App.results[i];
    const sel = v === App.selectedResult;
    html += `<button class="result-item" type="button" role="option" data-i="${i}" aria-selected="${sel}" tabindex="${i === 0 ? 0 : -1}">`
      + `<div class="result-ref">${esc(Numerals.apply(v.reference))}</div>`
      + `<div class="result-text">${segmentsHtml(SearchEngine.highlight(v.shown, App.resultsTerms, App.resultsWholeWord))}</div></button>`;
  }
  list.insertAdjacentHTML("beforeend", html);
  App.resultsShown = end;
}

function chooseResult(i, byKeyboard) {
  const v = App.results[i];
  if (!v) return;
  App.selectedResult = v;
  $("resultsList").querySelectorAll(".result-item").forEach(el => {
    const on = +el.dataset.i === i;
    el.setAttribute("aria-selected", String(on));
    el.tabIndex = on ? 0 : -1;
  });
  showChapter(v.chapter, v);
  if (resultsFloat() && !byKeyboard) collapseResults();
}

/** Phones and smaller windows: the results make way for the reading, with a button to bring them back. */
function collapseResults() {
  $("resultsPanel").classList.add("collapsed");
  updateResultsChip();
}

function updateResultsChip() {
  const panel = $("resultsPanel");
  const show = !panel.hidden && panel.classList.contains("collapsed");
  $("showResults").hidden = !show;
  $("showResultsText").textContent = App.results.length > 0 ? "نتائج البحث (" + Numerals.n(App.results.length) + ")" : "نتائج البحث";
}

function useSuggestion(s) {
  if (!s) return;
  const box = $("searchBox");
  const text = box.value;
  const i = s.original ? text.indexOf(s.original) : -1;
  box.value = i >= 0 ? text.slice(0, i) + s.word + text.slice(i + s.original.length) : s.word;
  box.setSelectionRange(box.value.length, box.value.length);
  clearTimeout(App.searchTimer);
  startSearch();
}

function closeResults() {
  App.searchVersion++;
  clearTimeout(App.searchTimer);
  $("resultsPanel").hidden = true;
  $("resultsPanel").classList.remove("collapsed");
  $("showResults").hidden = true;
  $("resultsList").innerHTML = "";
  App.results = [];
  if (App.highlightTerms || App.targetVerse) {
    App.highlightTerms = null;
    App.targetVerse = null;
    renderChapter(true);
    updateHash();
  }
}

function setScope(scope, search) {
  App.scope = scope;
  document.querySelectorAll("[data-scope]").forEach(b => setChecked(b, b.dataset.scope === scope));
  if (search && !$("resultsPanel").hidden) startSearch();
}

// ====================================================================== book filter (sidebar)

const bookFilterActive = () => $("bookFilter").value.trim().length > 0;

function clearBookFilterQuietly() {
  if ($("bookFilter").value.length === 0) return;
  $("bookFilter").value = "";
  $("clearBookFilter").hidden = true;
  $("noBookMatch").hidden = true;
  $("booksHeader").textContent = "الأسفار";
}

function applyBookFilter() {
  $("clearBookFilter").hidden = !bookFilterActive();
  if (!bookFilterActive()) {
    $("noBookMatch").hidden = true;
    $("booksHeader").textContent = "الأسفار";
    if (App.current) syncNavigation();
    return;
  }
  const found = BookFinder.findBooks($("bookFilter").value);
  App.bookFilterFound = found;
  renderBookList(found, App.current && found.includes(App.current.book) ? App.current.book : null);
  setChecked($("oldTestament"), false);     // the matches come from both testaments
  setChecked($("newTestament"), false);
  $("booksHeader").textContent = "الأسفار المطابقة";
  $("booksCount").textContent = ArabicCount.books(found.length);
  $("noBookMatch").hidden = found.length > 0;
  $("bookList").scrollTop = 0;
}

function onBookFilterKeyDown(e) {
  const found = App.bookFilterFound;
  if (e.key === "Enter" && bookFilterActive() && found && found.length > 0) {
    selectBook(found[0]);     // opens it, then the filter clears
    e.preventDefault();
  } else if (e.key === "ArrowDown" && $("bookList").firstElementChild) {
    $("bookList").firstElementChild.focus();
    e.preventDefault();
  } else if (e.key === "Escape" && $("bookFilter").value.length > 0) {
    $("bookFilter").value = "";
    applyBookFilter();
    e.preventDefault();
    e.stopPropagation();
  }
}

// ====================================================================== display settings

function setFontSize(size) {
  size = Math.round(Math.max(AppSettings.MinFontSize, Math.min(AppSettings.MaxFontSize, size)));
  if (size === App.settings.fontSize) return;
  App.settings.fontSize = size;
  applyDisplaySettings(true);
  saveSoon();
}

function setLayout(continuous) {
  if (continuous === App.settings.continuous) return;
  App.settings.continuous = continuous;
  applyDisplaySettings(false);
  renderChapter(true);
  saveSoon();
}

function applyDisplaySettings(render) {
  const s = App.settings;
  const size = Numerals.n(s.fontSize);
  $("fontSizeLabel").textContent = size;
  $("fontSizeValue").textContent = size;
  const slider = $("fontSizeSlider");
  slider.value = s.fontSize;
  slider.style.setProperty("--fill", ((s.fontSize - AppSettings.MinFontSize) / (AppSettings.MaxFontSize - AppSettings.MinFontSize) * 100) + "%");
  $("fontLarger").disabled = s.fontSize >= AppSettings.MaxFontSize;
  $("fontSmaller").disabled = s.fontSize <= AppSettings.MinFontSize;
  document.querySelectorAll("[data-layout]").forEach(b => setChecked(b, (b.dataset.layout === "paragraph") === s.continuous));
  document.querySelectorAll("[data-tashkeel]").forEach(b => setChecked(b, (b.dataset.tashkeel === "on") === s.tashkeel));
  const choice = FontCatalog.find(s.fontFamily);
  const root = document.documentElement.style;
  root.setProperty("--reader-font", choice ? choice.family : FontCatalog.cssFamily(s.fontFamily));
  root.setProperty("--result-size", Math.max(17, Math.round(s.fontSize * 0.74)) + "px");
  renderFontList();
  if (render) renderChapter(true);
}

function setTashkeel(on) {
  if (on === App.settings.tashkeel) return;
  App.settings.tashkeel = on;
  BibleData.showTashkeel = on;
  applyDisplaySettings(false);
  renderChapter(true);
  if (!$("resultsPanel").hidden) startSearch();   // results show the same text
  saveSoon();
}

function setDigits(digits) {
  if (digits === App.settings.digits) return;
  App.settings.digits = digits;
  Numerals.arabic = digits !== "latin";
  applyNumerals(true);
  saveSoon();
}

/** Shows every number in the chosen digits. */
function applyNumerals(refresh) {
  document.querySelectorAll("[data-digits]").forEach(b => setChecked(b, (b.dataset.digits === "arabic") === Numerals.arabic));
  $("customPreviewNumber").textContent = Numerals.n(1);
  if (!refresh) return;
  applyDisplaySettings(false);
  refreshColorControls(false);
  if (App.current) {
    $("chapterTitle").textContent = chapterLabel(App.current);
    showTestamentCounts();
    syncNavigation();
    if (bookFilterActive()) applyBookFilter();
    updateWindowTitle();
    renderChapter(true);
  }
  if (!$("resultsPanel").hidden) startSearch();
  if ($("aboutDialog").open) fillAbout();
}

function showTestamentCounts() {
  const b = App.current.book;
  const info = [];
  if (b.fullName !== b.shortName) info.push(b.fullName);
  info.push(b.isOld ? "العهد القديم" : "العهد الجديد");
  info.push(ArabicCount.chapters(b.chapterCount, b.isPsalms));
  if (b.tagToolTip) info.push(b.tagToolTip);
  $("bookInfo").textContent = info.join("  ·  ");
}

/** "الكتاب المقدس باللغة العربية مع الأسفار القانونية الثانية - (العهد القديم - التكوين - الأصحاح ١)": the site's name first. */
function updateWindowTitle() {
  const cur = App.current;
  if (!cur) return;
  // Opened from the site's own address: the page keeps the site's title (the one search engines show) until another chapter is opened.
  if (App.homeChapter === cur) return;
  App.homeChapter = null;
  const b = cur.book;
  // The right-to-left marks keep the parts in order in the tab and the task bar.
  document.title = "\u200F" + "الكتاب المقدس باللغة العربية مع الأسفار القانونية الثانية - ("
    + (b.isOld ? "العهد القديم" : "العهد الجديد") + " - " + b.shortName + " - " + chapterLabel(cur) + ")" + "\u200F";
}

// ====================================================================== fonts

function renderFontList() {
  const q = $("fontFilter").value.trim();
  const ql = q.toLowerCase();
  const items = FontCatalog.choices.filter(f => q.length === 0
    || f.name.toLowerCase().includes(ql) || f.display.includes(q) || f.groupName.includes(q));
  let html = "", group = null;
  const current = App.settings.fontFamily.toLowerCase();
  for (const f of items) {
    if (f.groupName !== group) { group = f.groupName; html += `<div class="font-group" role="presentation">${esc(group)}</div>`; }
    const sel = f.name.toLowerCase() === current;
    html += `<button class="font-item" type="button" role="option" data-name="${esc(f.name)}" aria-selected="${sel}">`
      + `<span class="font-sample" style="font-family:${esc(f.family)}">${esc(f.display)}</span><span class="font-name">${esc(f.name)}</span></button>`;
  }
  $("fontList").innerHTML = html;
  $("noFontMatch").hidden = items.length > 0;
  $("fontCount").textContent = "(" + ArabicCount.fonts(FontCatalog.choices.length) + ")";
}

function scrollToSelectedFont() {
  const sel = $("fontList").querySelector('[aria-selected="true"]');
  if (sel) scrollIntoList($("fontList"), sel, true);
}

async function addFontsFromFiles(e) {
  const files = [...e.target.files];
  e.target.value = "";
  if (files.length === 0) return;
  let added = null;
  const messages = [];
  for (const f of files) {
    const r = await FontCatalog.importFile(f);
    if (r.name) added = r.name;
    if (r.message) messages.push(r.message);
  }
  FontCatalog.build();
  if (added) {
    $("fontFilter").value = "";
    App.settings.fontFamily = added;
    applyDisplaySettings(true);
    scrollToSelectedFont();
    saveSoon();
  } else {
    renderFontList();
  }
  if (messages.length > 0) toast(messages.join("  "));
}

async function listDeviceFonts() {
  try {
    const n = await FontCatalog.listDevice();
    FontCatalog.build();
    renderFontList();
    $("listDeviceFonts").hidden = true;
    toast(n > 0 ? "أُضيف إلى القائمة " + ArabicCount.fonts(n) + " من خطوط الجهاز" : "لا توجد على الجهاز خطوط عربية أخرى");
  } catch (e) {
    toast("لم يُسمح للمتصفح بعرض خطوط الجهاز.");
  }
}

// ====================================================================== settings panel

const settingsOpen = () => !$("settingsPanel").hidden;

function openSettings() {
  hideContextMenu();
  $("settingsPanel").hidden = false;
  $("settingsButton").setAttribute("aria-expanded", "true");
  positionSettings();
  scrollToSelectedFont();
}

function positionSettings() {
  const panel = $("settingsPanel"), r = $("settingsButton").getBoundingClientRect();
  const width = Math.min(424, window.innerWidth - 16);
  const top = r.bottom + 8;
  let left = r.left;
  left = Math.max(8, Math.min(left, window.innerWidth - width - 8));
  panel.style.top = top + "px";
  panel.style.left = left + "px";
  panel.style.maxHeight = Math.max(320, window.innerHeight - top - 16) + "px";
}

function closeSettings() {
  $("settingsPanel").hidden = true;
  $("settingsButton").setAttribute("aria-expanded", "false");
}

// ====================================================================== colors

/** Applies the active color scheme to the page; refresh also syncs the settings controls. */
function applyColors(refresh) {
  ThemeManager.apply(App.settings.activeScheme());
  App.appliedDark = App.settings.effectiveDark();
  refreshColorControls(refresh);
}

function setMode(mode) {
  if (mode === App.settings.mode) return;
  App.settings.mode = mode;
  applyColors(true);
  saveSoon();
}

function refreshColorControls(syncSliders) {
  const s = App.settings, dark = s.effectiveDark();
  const custom = s.custom(dark);
  const isCustom = s.schemeId(dark) === "custom";
  document.querySelectorAll("[data-mode]").forEach(b => setChecked(b, b.dataset.mode === s.mode));
  $("modeHint").textContent = s.mode === "system"
    ? "يتبع وضع الجهاز، وهو الآن " + (dark ? "داكن، فتُستخدم ألوان الليل." : "فاتح، فتُستخدم ألوان النهار.")
    : "لكلٍّ من النهار والليل ألوانه المحفوظة؛ اختر منها ما يريحك.";
  $("schemeLabel").textContent = dark ? "ألوان الوضع الليلي" : "ألوان الوضع النهاري";

  const presets = dark ? ThemeManager.nightPresets : ThemeManager.dayPresets;
  const selectedId = isCustom ? "custom" : ThemeManager.findPreset(s.schemeId(dark), dark).id;
  $("schemeList").innerHTML = presets.concat([custom]).map(c => {
    const id = c.isCustom ? "custom" : c.id;
    const edit = c.isCustom ? `<svg class="icon scheme-edit" style="color:${ColorMath.toHex(c.text)}"><use href="#i-edit"/></svg>` : "";
    return `<button class="scheme-item" type="button" role="radio" data-id="${id}" aria-checked="${id === selectedId}" title="${esc(c.toolTip)}">`
      + `<span class="scheme-card" style="background:${ColorMath.toHex(c.background)}">`
      + `<span class="scheme-letters" style="color:${ColorMath.toHex(c.text)}">أ ب ج</span>`
      + `<span class="scheme-bar" style="background:${ColorMath.toHex(c.accent)}"></span>${edit}</span>`
      + `<span class="scheme-name">${esc(c.name)}</span></button>`;
  }).join("");
  $("customizeHint").textContent = isCustom ? "(مخصص)" : "";
  updateColorEditor(syncSliders);
}

function targetColor(s) {
  return App.colorTarget === "bg" ? s.background : App.colorTarget === "fg" ? s.text : s.accent;
}

/** Shows the active colors in the custom editor. */
function updateColorEditor(syncSliders) {
  const s = App.settings.activeScheme();
  const c = targetColor(s);
  const hsl = ColorMath.toHsl(c);
  if (syncSliders) {
    if (hsl.s > 0.001) $("hueSlider").value = hsl.h;   // grays have no hue: keep the slider where it is
    $("satSlider").value = hsl.s * 100;
    $("lightSlider").value = hsl.l * 100;
  }
  if (document.activeElement !== $("hexBox")) $("hexBox").value = ColorMath.toHex(c);
  $("currentSwatch").style.background = ColorMath.toHex(c);
  updateSliderTracks();
  document.querySelectorAll("[data-target]").forEach(b => setChecked(b, b.dataset.target === App.colorTarget));

  $("customPreview").style.background = ColorMath.toHex(s.background);
  $("customPreviewVerse").style.color = ColorMath.toHex(s.text);
  $("customPreviewNumber").style.color = ColorMath.toHex(ColorMath.ensureContrast(s.accent, s.background, 3.0));
  const ratio = s.contrast;
  $("contrastBadge").style.background = ColorMath.ratingColor(ratio);
  $("contrastBadge").textContent = "التباين " + ColorMath.formatRatio(ratio) + " · " + ColorMath.rating(ratio);
  $("contrastText").textContent = ratio >= 7 ? "مريح للقراءة الطويلة." : ratio >= 4.5 ? "مقبول، والأفضل 7:1 فأكثر." : "النص صعب القراءة على هذه الخلفية.";
  $("fixContrast").hidden = ratio >= 7;
}

function updateSliderTracks() {
  const h = +$("hueSlider").value, s = +$("satSlider").value / 100, l = +$("lightSlider").value / 100;
  const hs = Math.max(0.55, s), hl = Math.max(0.35, Math.min(0.65, l));
  const hue = [];
  for (let i = 0; i <= 6; i++) hue.push(ColorMath.toHex(ColorMath.fromHsl(i * 60, hs, hl)) + " " + (i / 6 * 100).toFixed(1) + "%");
  // Right to left, as the sliders run (their lowest value is on the right).
  $("hueSlider").style.setProperty("--track", `linear-gradient(to left, ${hue.join(", ")})`);
  $("satSlider").style.setProperty("--track",
    `linear-gradient(to left, ${ColorMath.toHex(ColorMath.fromHsl(h, 0, l))}, ${ColorMath.toHex(ColorMath.fromHsl(h, 1, l))})`);
  $("lightSlider").style.setProperty("--track",
    `linear-gradient(to left, #000000, ${ColorMath.toHex(ColorMath.fromHsl(h, s, 0.5))}, #FFFFFF)`);
}

function showColorDots() {
  const dots = App.colorTarget === "bg" ? BackgroundDots : App.colorTarget === "fg" ? TextDots : AccentDots;
  $("colorDots").innerHTML = dots.map(hex =>
    `<button class="color-dot" type="button" data-hex="${hex}" title="${hex}" aria-label="${hex}"><span style="background:${hex}"></span></button>`).join("");
}

function setTarget(s, c) {
  if (App.colorTarget === "bg") s.background = c;
  else if (App.colorTarget === "fg") s.text = c;
  else s.accent = c;
}

/**
 * Changes the custom colors of the current mode. The first change starts from the selected preset,
 * so the user adjusts what they see rather than starting over.
 */
function editCustom(change, syncSliders) {
  const s = App.settings, dark = s.effectiveDark();
  const custom = s.custom(dark);
  if (s.schemeId(dark) !== "custom") {
    const from = ThemeManager.findPreset(s.schemeId(dark), dark);
    custom.background = from.background;
    custom.text = from.text;
    custom.accent = from.accent;
    s.setSchemeId(dark, "custom");
  }
  change(custom);
  updateColorEditor(syncSliders);
  // Dragging a color slider changes the whole page; apply at most every 70 ms.
  clearTimeout(App.colorTimer);
  App.colorTimer = setTimeout(() => { applyColors(false); saveSoon(); }, 70);
}

function onHslChanged() {
  const c = ColorMath.fromHsl(+$("hueSlider").value, +$("satSlider").value / 100, +$("lightSlider").value / 100);
  editCustom(s => setTarget(s, c), false);
}

function onHexChanged() {
  const t = $("hexBox").value.trim().replace(/^#/, "");
  const c = t.length === 6 ? ColorMath.parseHex(t) : null;
  if (c) editCustom(s => setTarget(s, c), true);
}

function setColorTarget(target) {
  App.colorTarget = target;
  showColorDots();
  updateColorEditor(true);
}

// ====================================================================== about

function showAbout() {
  closeSettings();
  fillAbout();
  $("copyInfoText").textContent = "نسخ المعلومات";
  if (!$("aboutDialog").open) $("aboutDialog").showModal();
  $("aboutDialog").scrollTop = 0;
  $("closeAbout").focus({ preventScroll: true });   // as the Windows window: Enter or Esc closes it
}

function aboutRows() {
  const info = window.BUILD_INFO || { version: "1.0", build: 0, created: "", updated: "" };
  return [
    ["رقم الإصدار", Numerals.apply(info.version)],
    ["رقم البناء", Numerals.n(info.build)],
    ["تاريخ ووقت إنشاء النسخة", Numerals.date(info.created)],
    ["تاريخ ووقت التحديث", Numerals.date(info.updated)],
  ];
}

function fillAbout() {
  $("devArabic").textContent = Developer.arabic;
  $("devEnglish").textContent = Developer.english;
  $("devEmail").textContent = Developer.email;
  $("devEmail").href = "mailto:" + Developer.email;
  $("devPhone").textContent = Developer.phone;
  $("devPhone").href = "tel:" + Developer.phone;
  $("aboutInfo").innerHTML = aboutRows().map(([k, v]) => `<span class="k">${esc(k)}</span><span class="v">${esc(v)}</span>`).join("");
}

function aboutSummary() {
  const lines = ["الكتاب المقدس مع الأسفار القانونية الثانية", Developer.credit, Developer.arabic, Developer.english,
    "E-mail: " + Developer.email, "Phone: " + Developer.phone];
  for (const [k, v] of aboutRows()) lines.push(k + ": " + v);
  return lines.join("\r\n") + "\r\n";
}

// ====================================================================== input

function onReaderWheel(e) {
  if (!e.ctrlKey) return;
  e.preventDefault();
  // Touchpads send many small steps: change the size once per notch's worth of movement.
  App.wheelDelta += e.deltaY;
  if (Math.abs(App.wheelDelta) < 40) return;
  setFontSize(App.settings.fontSize + (App.wheelDelta < 0 ? 2 : -2));
  App.wheelDelta = 0;
}

function onWindowKeyDown(e) {
  const ctrl = e.ctrlKey || e.metaKey;
  const key = e.key;
  const active = document.activeElement;
  const inSearch = active === $("searchBox");
  const inText = active && (active.tagName === "INPUT" || active.tagName === "TEXTAREA");
  const aboutOpen = $("aboutDialog").open;
  const handled = () => { e.preventDefault(); e.stopPropagation(); };

  if (aboutOpen) return;        // the About window answers Esc and Enter itself
  if (ctrl && (key === "f" || key === "F" || e.code === "KeyF")) { closeSettings(); $("searchBox").focus(); $("searchBox").select(); handled(); }
  else if (ctrl && (key === "b" || key === "B" || e.code === "KeyB")) {
    if (isNarrow()) openDrawer();
    $("bookFilter").focus(); $("bookFilter").select(); handled();
  }
  else if (key === "F1") { showAbout(); handled(); }
  else if (key === "F3") { $("searchBox").focus(); $("searchBox").select(); handled(); }
  else if (key === "Escape") {
    if (!$("contextMenu").hidden) hideContextMenu();
    else if (settingsOpen()) { closeSettings(); $("settingsButton").focus(); }
    else if (active === $("bookFilter") && $("bookFilter").value.length > 0) { $("bookFilter").value = ""; applyBookFilter(); }
    else if ($("sidebar").classList.contains("open")) closeDrawer();
    else if (!$("resultsPanel").hidden) closeResults();
    else if (inSearch && $("searchBox").value) { $("searchBox").value = ""; onSearchInput(); }
    else return;
    handled();
  }
  else if (ctrl && (key === "+" || key === "=" || e.code === "NumpadAdd")) { setFontSize(App.settings.fontSize + 2); handled(); }
  else if (ctrl && (key === "-" || key === "_" || e.code === "NumpadSubtract")) { setFontSize(App.settings.fontSize - 2); handled(); }
  else if (ctrl && (key === "0" || e.code === "Numpad0" || e.code === "Digit0")) { setFontSize(AppSettings.DefaultFontSize); handled(); }
  else if (ctrl && !inText && key === "ArrowLeft") { goNext(); handled(); }
  else if (ctrl && !inText && key === "ArrowRight") { goPrevious(); handled(); }
  else if (ctrl && !inText && key === "PageDown") { goNext(); handled(); }
  else if (ctrl && !inText && key === "PageUp") { goPrevious(); handled(); }
  else if (ctrl && !inText && (key === "a" || key === "A") && !settingsOpen()) { selectReader(); handled(); }
}

document.addEventListener("DOMContentLoaded", start);
