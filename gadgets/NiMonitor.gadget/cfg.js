/* NiMonitor — تنظیمات، تم‌ها و کمکی‌های مشترک بین صفحهٔ گجت و صفحهٔ ستینگ.
   همه‌چیز در System.Gadget.Settings ذخیره می‌شود (کلیدهای رشته‌ای) تا با
   ری‌استارت هاب هم بماند. */
(function (w) {
  "use strict";

  var BASE_W = 210, BASE_H = 150;   /* جعبهٔ پایهٔ گجت (CSS) */
  var PCT_MIN = 75, PCT_MAX = 150, PCT_STEP = 5, PCT_DEF = 100;

  /* تم‌ها: روشن پیش‌فرض (کاربر دارک را پیش‌فرض گجت‌ها نمی‌خواهد) */
  var THEMES = {
    light: {
      name: "روشن",
      bg: "rgba(250,251,253,.94)", panel: "#ffffff", fg: "#0f172a", fg2: "#475569",
      fg3: "#94a3b8", line: "rgba(15,23,42,.10)", track: "rgba(15,23,42,.09)",
      card: "#ffffff", hover: "rgba(15,23,42,.045)", dark: false
    },
    dark: {
      name: "تیره",
      bg: "rgba(12,13,18,.92)", panel: "#121218", fg: "#f8fafc", fg2: "#cbd5e1",
      fg3: "#94a3b8", line: "rgba(255,255,255,.10)", track: "rgba(255,255,255,.10)",
      card: "#121218", hover: "rgba(255,255,255,.06)", dark: true
    },
    oled: {
      name: "مشکی",
      bg: "rgba(0,0,0,.90)", panel: "#000000", fg: "#ffffff", fg2: "#cbd5e1",
      fg3: "#8b95a5", line: "rgba(255,255,255,.12)", track: "rgba(255,255,255,.12)",
      card: "#000000", hover: "rgba(255,255,255,.08)", dark: true
    }
  };

  /* رنگ لهجهٔ هر ماژول (از دستهٔ «رنگ‌های وضعیت» راهنمای دیزاین) */
  var ACCENTS = {
    status: { name: "رنگی (هر ماژول یک رنگ)", cpu: "#3b82f6", gpu: "#8b5cf6", ram: "#f59e0b", net: "#14b8a6" },
    blue:   { name: "آبی", cpu: "#3b82f6", gpu: "#3b82f6", ram: "#3b82f6", net: "#3b82f6" },
    violet: { name: "بنفش", cpu: "#8b5cf6", gpu: "#8b5cf6", ram: "#8b5cf6", net: "#8b5cf6" },
    teal:   { name: "فیروزه‌ای", cpu: "#14b8a6", gpu: "#14b8a6", ram: "#14b8a6", net: "#14b8a6" },
    amber:  { name: "کهربایی", cpu: "#f59e0b", gpu: "#f59e0b", ram: "#f59e0b", net: "#f59e0b" }
  };

  var MODS = ["cpu", "gpu", "ram", "net"];
  var MOD_NAMES = { cpu: "پردازنده", gpu: "کارت گرافیک", ram: "حافظه", net: "شبکه" };

  var cfg = { opacity: 255,
    pct: PCT_DEF, theme: "light", accent: "status",
    mod_cpu: "1", mod_gpu: "1", mod_ram: "1", mod_net: "1",
    percore: "1", interval: "2", density: "1"
  };

  function st() { try { return System.Gadget.Settings; } catch (e) { return null; } }

  function read(key, def) {
    var s = st();
    if (!s) return def;
    try {
      var v = s.readString(key, "");
      return (v === "" || v == null) ? def : String(v);
    } catch (e) { return def; }
  }

  function clampInt(v, lo, hi, def) {
    var n = parseInt(v, 10);
    if (isNaN(n) || n < lo || n > hi) return def;
    return n;
  }

  function load() {
    cfg.pct = clampInt(read("pct", "" + cfg.pct), PCT_MIN, PCT_MAX, PCT_DEF);
    cfg.opacity = clampInt(read("opacity", "" + (cfg.opacity || 255)), 40, 255, 255);
    var t = read("theme", cfg.theme);
    cfg.theme = THEMES[t] ? t : "light";
    var a = read("accent", cfg.accent);
    cfg.accent = ACCENTS[a] ? a : "status";
    for (var i = 0; i < MODS.length; i++) {
      cfg["mod_" + MODS[i]] = read("mod_" + MODS[i], cfg["mod_" + MODS[i]]) === "0" ? "0" : "1";
    }
    cfg.percore = read("percore", cfg.percore) === "0" ? "0" : "1";
    cfg.interval = "" + clampInt(read("interval", cfg.interval), 1, 30, 2);
    cfg.density = "" + clampInt(read("density", cfg.density), 0, 2, 1);
    return cfg;
  }

  function set(key, val) {
    cfg[key] = "" + val;
    var s = st();
    if (s) { try { s.writeString(key, "" + val); } catch (e) { } }
  }

  function key() {
    return [cfg.pct, cfg.theme, cfg.accent, cfg.mod_cpu, cfg.mod_gpu, cfg.mod_ram, cfg.mod_net,
      cfg.percore, cfg.interval, cfg.density].join("|");
  }

  function enabled(m) { return cfg["mod_" + m] === "1"; }

  function theme() { return THEMES[cfg.theme] || THEMES.light; }
  function accentColor(m) {
    var a = ACCENTS[cfg.accent] || ACCENTS.status;
    return a[m] || a.cpu || "#3b82f6";
  }
  function sizePx() { return { w: BASE_W, h: BASE_H }; }

  /* ── قالب‌بندی اعداد فارسی ─────────────────────────────────────────── */
  var FA = ["۰", "۱", "۲", "۳", "۴", "۵", "۶", "۷", "۸", "۹"];
  function fa(v) {
    var s = String(v == null ? "" : v);
    var out = "";
    for (var i = 0; i < s.length; i++) {
      var c = s.charAt(i), n = "0123456789".indexOf(c);
      out += (n >= 0 ? FA[n] : c);
    }
    return out;
  }

  function bytes(v) {
    v = Number(v) || 0;
    if (v < 1024) return fa(Math.round(v)) + " B";
    if (v < 1024 * 1024) return fa((v / 1024).toFixed(0)) + " KB";
    if (v < 1024 * 1024 * 1024) return fa((v / 1048576).toFixed(1)) + " MB";
    return fa((v / 1073741824).toFixed(2)) + " GB";
  }

  function gb(mb) {
    mb = Number(mb) || 0;
    if (mb >= 1024) return fa((mb / 1024).toFixed(1)) + " GB";
    return fa(Math.round(mb)) + " MB";
  }

  function pct(v) { return fa(Math.round(Number(v) || 0)) + "٪"; }

  w.MON = {
    BASE_W: BASE_W, BASE_H: BASE_H,
    PCT_MIN: PCT_MIN, PCT_MAX: PCT_MAX, PCT_STEP: PCT_STEP, PCT_DEF: PCT_DEF,
    THEMES: THEMES, ACCENTS: ACCENTS, MODS: MODS, MOD_NAMES: MOD_NAMES,
    cfg: cfg, load: load, set: set, key: key, enabled: enabled,
    theme: theme, accentColor: accentColor, sizePx: sizePx,
    fa: fa, bytes: bytes, gb: gb, pct: pct,
    read: read, clampInt: clampInt
  };
})(window);
