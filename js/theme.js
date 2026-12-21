/*
 * Reading colors: background, text and accent (verse numbers, selection). Everything else in the
 * interface is derived from these three, so any custom choice still gives a coherent window.
 * The same presets and rules as the Windows program (src\Themes.cs).
 */
"use strict";

const ColorMath = {
  /** .NET Math.Round: halves go to the even number. */
  round(x) {
    const f = Math.floor(x), d = x - f;
    if (Math.abs(d - 0.5) < 1e-9) return f % 2 === 0 ? f : f + 1;
    return Math.round(x);
  },
  rgb(r, g, b) { return { r, g, b }; },

  channel(v) {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  },
  /** WCAG relative luminance (0 black … 1 white). */
  luminance(c) { return 0.2126 * ColorMath.channel(c.r) + 0.7152 * ColorMath.channel(c.g) + 0.0722 * ColorMath.channel(c.b); },
  /** WCAG contrast ratio, 1 … 21. */
  contrast(a, b) {
    const la = ColorMath.luminance(a) + 0.05, lb = ColorMath.luminance(b) + 0.05;
    return la > lb ? la / lb : lb / la;
  },
  rating(ratio) { return ratio >= 7 ? "ممتاز" : ratio >= 4.5 ? "جيد" : ratio >= 3 ? "ضعيف" : "غير مقروء"; },
  /** Dark enough to carry white badge text (each at least 4.5:1 against white). */
  ratingColor(ratio) { return ratio >= 7 ? "#1E7B3A" : ratio >= 4.5 ? "#4A7612" : ratio >= 3 ? "#945A00" : "#B3261E"; },
  formatRatio(ratio) { return Numerals.apply(ratio.toFixed(1) + ":1"); },

  /** Mixes b into a by fraction t (0 = a, 1 = b). */
  mix(a, b, t) {
    return { r: ColorMath.round(a.r + (b.r - a.r) * t), g: ColorMath.round(a.g + (b.g - a.g) * t), b: ColorMath.round(a.b + (b.b - a.b) * t) };
  },
  equals(a, b) { return a.r === b.r && a.g === b.g && a.b === b.b; },
  toHex(c) { return "#" + [c.r, c.g, c.b].map(v => v.toString(16).toUpperCase().padStart(2, "0")).join(""); },
  css(c, alpha) { return alpha === undefined ? ColorMath.toHex(c) : `rgba(${c.r},${c.g},${c.b},${alpha})`; },
  parseHex(s) {
    if (s == null) return null;
    s = String(s).trim().replace(/^#+/, "");
    if (s.length === 3) s = s[0] + s[0] + s[1] + s[1] + s[2] + s[2];
    if (!/^[0-9a-fA-F]{6}$/.test(s)) return null;
    const v = parseInt(s, 16);
    return { r: (v >> 16) & 255, g: (v >> 8) & 255, b: v & 255 };
  },
  hex(s) { return ColorMath.parseHex(s) || { r: 0, g: 0, b: 0 }; },

  toHsl(c) {
    const r = c.r / 255, g = c.g / 255, b = c.b / 255;
    const max = Math.max(r, g, b), min = Math.min(r, g, b);
    const l = (max + min) / 2;
    if (max === min) return { h: 0, s: 0, l };
    const d = max - min;
    const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    let h;
    if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    return { h: h * 60, s, l };
  },
  fromHsl(h, s, l) {
    h = ((h % 360) + 360) % 360;
    s = Math.max(0, Math.min(1, s));
    l = Math.max(0, Math.min(1, l));
    const c = (1 - Math.abs(2 * l - 1)) * s;
    const x = c * (1 - Math.abs((h / 60) % 2 - 1));
    const m = l - c / 2;
    let r, g, b;
    if (h < 60) { r = c; g = x; b = 0; }
    else if (h < 120) { r = x; g = c; b = 0; }
    else if (h < 180) { r = 0; g = c; b = x; }
    else if (h < 240) { r = 0; g = x; b = c; }
    else if (h < 300) { r = x; g = 0; b = c; }
    else { r = c; g = 0; b = x; }
    const to = v => Math.max(0, Math.min(255, ColorMath.round((v + m) * 255)));
    return { r: to(r), g: to(g), b: to(b) };
  },

  /** Moves the lightness of fg away from bg (keeping its hue) until the contrast reaches ratio. */
  ensureContrast(fg, bg, ratio) { return ColorMath.ensureContrastOn(fg, ratio, [bg]); },
  /** The same, against several backgrounds at once (the weakest pair must reach ratio). */
  ensureContrastOn(fg, ratio, backgrounds) {
    const minC = c => Math.min(...backgrounds.map(b => ColorMath.contrast(c, b)));
    if (minC(fg) >= ratio) return fg;
    const white = { r: 255, g: 255, b: 255 }, black = { r: 0, g: 0, b: 0 };
    const towardWhite = minC(white) > minC(black);
    let { h, s, l } = ColorMath.toHsl(fg);
    for (let i = 0; i < 60; i++) {
      l = towardWhite ? Math.min(1, l + 0.02) : Math.max(0, l - 0.02);
      const c = ColorMath.fromHsl(h, s, l);
      if (minC(c) >= ratio) return c;
      if (l <= 0 || l >= 1) break;
    }
    return towardWhite ? white : black;
  },
  /** White or near-black, whichever reads better on bg (pure black when needed for 4.5:1). */
  bestOn(bg) {
    const dark = { r: 0x1A, g: 0x1A, b: 0x1C }, white = { r: 255, g: 255, b: 255 };
    const c = ColorMath.contrast(white, bg) >= ColorMath.contrast(dark, bg) ? white : dark;
    return ColorMath.ensureContrast(c, bg, 4.5);
  },
};

class ColorScheme {
  constructor(o) { Object.assign(this, o); }
  get isDark() { return ColorMath.luminance(this.background) < 0.2; }
  get contrast() { return ColorMath.contrast(this.text, this.background); }
  get toolTip() {
    return this.name + "\nالتباين بين النص والخلفية: " + ColorMath.formatRatio(this.contrast) + " — " + ColorMath.rating(this.contrast);
  }
  cloneAsCustom() {
    return new ColorScheme({ id: "custom", name: "مخصص", isCustom: true, background: this.background, text: this.text, accent: this.accent, header: null, chrome: null });
  }
  serialize() { return [this.background, this.text, this.accent].map(ColorMath.toHex).join(","); }
  static parseCustom(s) {
    if (!s) return null;
    const p = String(s).split(",");
    if (p.length !== 3) return null;
    const [bg, fg, acc] = p.map(ColorMath.parseHex);
    if (!bg || !fg || !acc) return null;
    return new ColorScheme({ id: "custom", name: "مخصص", isCustom: true, background: bg, text: fg, accent: acc, header: null, chrome: null });
  }
}

const ThemeManager = {
  preset(id, name, bg, fg, acc, header, chrome) {
    const h = ColorMath.hex;
    return new ColorScheme({ id, name, background: h(bg), text: h(fg), accent: h(acc), header: h(header), chrome: h(chrome), isCustom: false });
  },

  /** Whether the device (Windows, phone…) is set to dark mode. */
  systemPrefersDark() { return window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches; },

  findPreset(id, dark) {
    const list = dark ? ThemeManager.nightPresets : ThemeManager.dayPresets;
    return list.find(s => s.id === id) || list[0];
  },
  isPreset(id, dark) { return (dark ? ThemeManager.nightPresets : ThemeManager.dayPresets).some(s => s.id === id); },

  /** Derives every interface color from a scheme. */
  buildPalette(s) {
    const M = ColorMath;
    const bg = s.background;
    let fg = s.text;
    const dark = s.isDark;
    const black = { r: 0, g: 0, b: 0 }, white = { r: 255, g: 255, b: 255 };
    const chrome = s.chrome || M.mix(bg, fg, dark ? 0.05 : 0.035);
    const accent = M.ensureContrast(s.accent, bg, 3.0);
    const header = s.header || (dark ? M.mix(bg, black, 0.45) : M.mix(accent, black, 0.12));
    let headerFg = M.bestOn(header);
    if (M.equals(headerFg, white) && dark) headerFg = M.ensureContrast(M.mix(white, fg, 0.35), header, 4.5);
    const highlight = dark ? M.hex("#E0A800") : M.hex("#FFC72C");

    const p = {};
    p.WindowBg = dark ? M.mix(chrome, black, 0.25) : M.mix(chrome, fg, 0.045);
    p.SidebarBg = chrome;
    p.SurfaceBg = bg;
    p.BorderBr = M.mix(chrome, fg, dark ? 0.13 : 0.10);
    // The reading text keeps exactly the chosen color; the interface text stays readable (4.5:1)
    // even when the chosen colors are weak, so the settings can always be read and corrected.
    p.ReaderTextBr = fg;
    const ui = M.ensureContrastOn(fg, 4.5, [bg, chrome]);
    fg = ui;
    p.TextBr = ui;
    p.SubTextBr = M.ensureContrast(M.mix(fg, chrome, 0.45), chrome, 4.5);
    p.AccentBr = accent;
    p.AccentFg = M.bestOn(accent);
    p.AccentSoftBr = M.mix(chrome, accent, dark ? 0.16 : 0.10);
    p.HoverBr = M.mix(chrome, fg, dark ? 0.07 : 0.05);
    p.SegmentTrackBr = dark ? M.mix(chrome, black, 0.3) : M.mix(chrome, fg, 0.07);
    const match = M.mix(bg, highlight, dark ? 0.45 : 0.6);
    p.MatchBr = match;
    p.MatchFg = M.ensureContrast(fg, match, 4.5);
    p.SelectedVerseBr = M.mix(bg, highlight, dark ? 0.12 : 0.2);
    p.ThumbBr = M.mix(chrome, fg, dark ? 0.2 : 0.18);
    p.ThumbHoverBr = M.mix(chrome, fg, dark ? 0.32 : 0.3);
    p.HeaderBg = header;
    p.HeaderFg = headerFg;
    p.HeaderSubFg = M.mix(headerFg, header, 0.25);
    p.HeaderCtlBg = [headerFg, dark ? 0x1A / 255 : 0x22 / 255];
    p.HeaderCtlHover = [headerFg, dark ? 0x2E / 255 : 0x38 / 255];
    const headerDark = M.luminance(header) < 0.35;
    const search = !headerDark ? M.mix(header, white, 0.7) : dark ? M.mix(header, headerFg, 0.12) : M.mix(bg, white, 0.85);
    p.SearchBg = search;
    const searchFg = M.ensureContrast(dark ? headerFg : fg, search, 7);
    p.SearchFg = searchFg;
    p.SearchPh = M.ensureContrast(M.mix(searchFg, search, 0.45), search, 3.0);
    p.dark = dark;
    return p;
  },

  /** Sets the palette as CSS variables (--WindowBg …) on the page. */
  apply(s) {
    const p = ThemeManager.buildPalette(s);
    const root = document.documentElement.style;
    for (const [k, v] of Object.entries(p)) {
      if (k === "dark") continue;
      root.setProperty("--" + k, Array.isArray(v) ? ColorMath.css(v[0], v[1].toFixed(3)) : ColorMath.css(v));
    }
    document.documentElement.style.colorScheme = p.dark ? "dark" : "light";
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", ColorMath.toHex(p.HeaderBg));
    return p;
  },
};

/** Day presets; every text/background pair has a contrast of at least 7:1 (WCAG AAA). */
ThemeManager.dayPresets = [
  ThemeManager.preset("white", "أبيض", "#FFFFFF", "#2A2420", "#8C1D3D", "#7A1B36", "#FAF8F4"),
  ThemeManager.preset("paper", "ورقي", "#FAF3E3", "#3B2C1F", "#8A4A1C", "#5C3A21", "#F3EAD6"),
  ThemeManager.preset("sage", "أخضر هادئ", "#EFF4EA", "#1E2A1B", "#3B6B2C", "#2D4D22", "#E6EEDF"),
  ThemeManager.preset("sky", "سماوي", "#EEF4FA", "#172231", "#1D5A96", "#1C3D63", "#E4ECF5"),
  ThemeManager.preset("gray", "رمادي", "#F4F4F4", "#1C1C1C", "#3F4A8A", "#2B3150", "#EAEAEA"),
  ThemeManager.preset("hcday", "تباين عالٍ", "#FFFFFF", "#000000", "#0033CC", "#000000", "#F5F5F5"),
];

/** Night presets; softer text than pure white except in high contrast. */
ThemeManager.nightPresets = [
  ThemeManager.preset("night", "ليلي", "#202227", "#E8E4DA", "#DDB66E", "#101114", "#1A1C20"),
  ThemeManager.preset("black", "أسود", "#000000", "#D6D1C4", "#E0B35C", "#000000", "#0B0B0C"),
  ThemeManager.preset("navy", "كحلي", "#15203A", "#E2E8F1", "#F2C14E", "#0C1426", "#111A30"),
  ThemeManager.preset("darksepia", "بني داكن", "#2A2119", "#ECDDC6", "#D9A35B", "#1A140E", "#231B14"),
  ThemeManager.preset("darkgreen", "أخضر ليلي", "#16221B", "#DCE8DC", "#9BCF8A", "#0D1611", "#121C16"),
  ThemeManager.preset("hcnight", "تباين عالٍ", "#000000", "#FFFFFF", "#FFD400", "#000000", "#0A0A0A"),
];

/**
 * User preferences, kept in the browser (localStorage) with the same names and first-run values as
 * %APPDATA%\ArabicHolyBible\settings.txt: night mode in navy, continuous text with tashkeel, Arabic digits, Amiri at 36.
 */
class AppSettings {
  constructor() {
    this.fontSize = AppSettings.DefaultFontSize;
    this.fontFamily = "Amiri";
    this.digits = "arabic";
    this.tashkeel = true;
    this.mode = "night";
    this.dayScheme = "white";
    this.nightScheme = "navy";
    this.dayCustom = null;
    this.nightCustom = null;
    this.continuous = true;
    this.bookId = 1;
    this.chapter = 1;
  }

  effectiveDark() { return this.mode === "night" || (this.mode === "system" && ThemeManager.systemPrefersDark()); }

  custom(dark) {
    let c = dark ? this.nightCustom : this.dayCustom;
    if (!c) {
      c = ThemeManager.findPreset(dark ? this.nightScheme : this.dayScheme, dark).cloneAsCustom();
      if (dark) this.nightCustom = c; else this.dayCustom = c;
    }
    return c;
  }
  schemeId(dark) { return dark ? this.nightScheme : this.dayScheme; }
  setSchemeId(dark, id) { if (dark) this.nightScheme = id; else this.dayScheme = id; }
  activeScheme() {
    const dark = this.effectiveDark();
    const id = this.schemeId(dark);
    return id === "custom" ? this.custom(dark) : ThemeManager.findPreset(id, dark);
  }

  static load() {
    const s = new AppSettings();
    try {
      const raw = localStorage.getItem(AppSettings.Key);
      if (!raw) return s;
      const v = JSON.parse(raw);
      if (typeof v.FontSize === "number") s.fontSize = Math.max(AppSettings.MinFontSize, Math.min(AppSettings.MaxFontSize, v.FontSize));
      if (typeof v.FontFamily === "string" && v.FontFamily) s.fontFamily = v.FontFamily;
      if (v.Digits === "arabic" || v.Digits === "latin") s.digits = v.Digits;
      if (typeof v.Tashkeel === "boolean") s.tashkeel = v.Tashkeel;
      if (["day", "night", "system"].includes(v.Mode)) s.mode = v.Mode;
      if (v.DayScheme === "custom" || ThemeManager.isPreset(v.DayScheme, false)) s.dayScheme = v.DayScheme;
      if (v.NightScheme === "custom" || ThemeManager.isPreset(v.NightScheme, true)) s.nightScheme = v.NightScheme;
      s.dayCustom = ColorScheme.parseCustom(v.DayCustom);
      s.nightCustom = ColorScheme.parseCustom(v.NightCustom);
      if (typeof v.Continuous === "boolean") s.continuous = v.Continuous;
      if (Number.isInteger(v.BookId)) s.bookId = v.BookId;
      if (Number.isInteger(v.Chapter)) s.chapter = v.Chapter;
    } catch (e) {
      // Unreadable settings: start with defaults.
    }
    return s;
  }

  save() {
    try {
      localStorage.setItem(AppSettings.Key, JSON.stringify({
        SettingsVersion: 3,
        FontSize: this.fontSize, FontFamily: this.fontFamily, Digits: this.digits, Tashkeel: this.tashkeel,
        Mode: this.mode, DayScheme: this.dayScheme, NightScheme: this.nightScheme,
        DayCustom: this.dayCustom ? this.dayCustom.serialize() : null,
        NightCustom: this.nightCustom ? this.nightCustom.serialize() : null,
        Continuous: this.continuous, BookId: this.bookId, Chapter: this.chapter,
      }));
    } catch (e) {
      // Settings are a convenience; failing to save them must not disturb the user.
    }
  }
}
AppSettings.Key = "ArabicHolyBible.settings";
AppSettings.DefaultFontSize = 36;
AppSettings.MinFontSize = 14;
AppSettings.MaxFontSize = 48;
