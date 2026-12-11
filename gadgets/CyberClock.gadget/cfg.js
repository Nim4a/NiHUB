/* تنظیماتِ مشترکِ «ساعت سایبرپانک» — برای خودِ گجت و صفحهٔ ستینگ. */
(function (w) {
  "use strict";
  var BASE = 200, PCT_MIN = 75, PCT_MAX = 150, PCT_STEP = 5, PCT_DEF = 100;
  var BG = [
    ["Midnight", [11, 11, 18]],
    ["Void", [5, 5, 10]],
    ["Deep Navy", [8, 16, 32]],
    ["Carbon", [17, 17, 21]],
    ["Neon Plum", [19, 10, 31]]
  ];
  var BG_NAMES = ["نیمه‌شب", "تهی", "سرمه‌ای", "کربنی", "بادمجانی"];
  var ACC = [
    ["cyan", "34,225,255"], ["magenta", "255,59,212"], ["lime", "185,255,59"],
    ["amber", "255,176,32"], ["violet", "139,92,255"], ["red", "255,77,94"]
  ];
  var ACC_NAMES = ["فیروزه‌ای", "سرخابی", "لیمویی", "کهربایی", "بنفش", "قرمز"];
  /* رنگ‌های افکتِ دِیتر (from/mid/to) برای هر پالت — از کامپوننتِ componentry.dev */
  var DITHER = [
    ["#05050c", "#101a2c", "#1b3a5c"],
    ["#03030a", "#0d1420", "#16283e"],
    ["#050c18", "#10233c", "#1b3f66"],
    ["#0a0a0d", "#151519", "#26262e"],
    ["#0a0514", "#190f2b", "#2c1a4a"]
  ];
  var cfg = { pct: PCT_DEF, bg: "0", accent: "cyan", radius: 14, opacity: 235,
              h24: 1, secs: 1, date: 1, glow: 1, fx: 2, tilt3d: 1 };
  function st() { try { return System.Gadget.Settings; } catch (e) { return null; } }
  function read(key, def) { var s = st(); if (!s) return def;
    try { return s.readString(key, def); } catch (e) { return def; } }
  function clampInt(v, lo, hi, def) { var n = parseInt(v, 10);
    if (isNaN(n) || n < lo || n > hi) return def; return n; }
  function sizePx() { return BASE; }
  /* عکسِ لحظه‌ای از تنظیماتِ ذخیره‌شده. اینجا کلیدِ قدیمیِ ما این بود که
     `key()` را با خودش مقایسه می‌کردیم؛ چون `cfg` تازه نشده بود، هیچ‌وقت
     تفاوتی نمی‌دید و «تغییرِ ستینگ هنگامِ باز بودنِ گجت» هرگز اعمال نمی‌شد.
     حالا هر ثانیه یک‌بار استور خوانده و با عکسِ قبلی مقایسه می‌شود. */
  /* ⚠️ settings.all ممنوع: هر تماس کلِ استور را کلون می‌کند و هاست را بی‌صدا
     می‌بندد (۱۸۸۳ تماس در ۳۱ دقیقه = مرگِ هاب). فقط کلیدهای خودمان. */
  function snapshot() {
    try { load(); } catch (e) { }
    return key();
  }
  function load() {
    cfg.pct = clampInt(read("pct", "" + cfg.pct), PCT_MIN, PCT_MAX, PCT_DEF);
    cfg.radius = clampInt(read("radius", "" + cfg.radius), 0, 34, 14);
    cfg.opacity = clampInt(read("opacity", "" + cfg.opacity), 60, 255, 235);
    cfg.h24 = clampInt(read("h24", "" + cfg.h24), 0, 1, 1);
    cfg.secs = clampInt(read("secs", "" + cfg.secs), 0, 1, 1);
    cfg.date = clampInt(read("date", "" + cfg.date), 0, 1, 1);
    cfg.glow = clampInt(read("glow", "" + cfg.glow), 0, 1, 1);
    cfg.fx = clampInt(read("fx", "" + cfg.fx), 0, 2, 2);
    cfg.tilt3d = clampInt(read("tilt3d", "" + cfg.tilt3d), 0, 1, 1);
    cfg.bg = "" + clampInt(read("bg", cfg.bg), 0, BG.length - 1, 0);
    var a = read("accent", cfg.accent), ok = false;
    for (var i = 0; i < ACC.length; i++) if (ACC[i][0] === a) ok = true;
    cfg.accent = ok ? a : "cyan";
    return cfg;
  }
  function set(key, val) { cfg[key] = val; var s = st();
    if (s) { try { s.writeString(key, "" + val); } catch (e) { } } }
  function key() { return [cfg.pct, cfg.radius, cfg.opacity, cfg.h24, cfg.secs, cfg.date, cfg.glow, cfg.bg, cfg.accent].join("|"); }
  function opAlpha() { return clampInt(cfg.opacity, 60, 255, 235) / 255; }
  function accRGB() { for (var i = 0; i < ACC.length; i++) if (ACC[i][0] === cfg.accent) return ACC[i][1]; return ACC[0][1]; }
  function hex2rgb(h) {
    var m = /^#?([a-f0-9]{2})([a-f0-9]{2})([a-f0-9]{2})$/i.exec(h || "");
    if (!m) return [0, 0, 0];
    return [parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16)];
  }
  /* پالتِ انتخابی باید غالب باشد؛ ته‌رنگِ نئون فقط کمی می‌آید.
     (نسخهٔ قبل `to` را ۳۴٪ به سمتِ نئون می‌برد، پس همهٔ پالت‌ها یک‌شکل
     دیده می‌شدند: «رنگ پس‌زمینه تغییر نمی‌کند».) */
  function shade(rgb, k, acc, ka) {
    var r = rgb[0] * k, g = rgb[1] * k, b = rgb[2] * k;
    if (acc) {
      var a = [parseInt(acc.split(",")[0], 10), parseInt(acc.split(",")[1], 10), parseInt(acc.split(",")[2], 10)];
      r += (a[0] - r) * ka; g += (a[1] - g) * ka; b += (a[2] - b) * ka;
    }
    function cl(v) { return Math.max(0, Math.min(255, Math.round(v))); }
    return "rgb(" + cl(r) + "," + cl(g) + "," + cl(b) + ")";
  }
  function palette() {
    var b = clampInt(cfg.bg, 0, BG.length - 1, 0), c = BG[b][1], a = opAlpha(), acc = accRGB();
    var dt = DITHER[b];
    return { size: sizePx(), rad: cfg.radius, name: BG[b][0], bgRGB: c,
      alpha: a.toFixed(3),
      bgFull: "rgb(" + c[0] + "," + c[1] + "," + c[2] + ")",
      /* مقیاسِ پالت: پالت‌ها همه نزدیکِ سیاه‌اند، پس باید ضرب شوند تا هو‌یِ
         خودشان دیده شود (کربنی=خاکستری، بادمجانی=بنفش، سرمه‌ای=آبی).
         تهرنگِ نئون فقط ۳..۷٪ — وگرنه همه به یک فیروزه‌ایِ یکسان می‌رسند. */
      ditherFrom: shade(c, 0.60, acc, 0.03),
      ditherMid: shade(c, 2.20, acc, 0.05),
      ditherTo: shade(c, 3.60, acc, 0.07),
      accLine: "rgba(" + acc + "," + (cfg.glow ? ".55" : ".28") + ")",
      accLine2: "rgba(" + acc + "," + (cfg.glow ? ".36" : ".18") + ")",
      bg: "rgba(" + c[0] + "," + c[1] + "," + c[2] + "," + a.toFixed(3) + ")",
      panel: "rgb(" + c[0] + "," + c[1] + "," + c[2] + ")",
      fg: "#f3f6ff", fg2: "#b9c0cc", fg3: "#7c8496",
      acc: "rgb(" + acc + ")", accRGB: acc,
      accGlow: "rgba(" + acc + "," + (cfg.glow ? ".55" : ".18") + ")",
      accFaint: "rgba(" + acc + "," + (cfg.glow ? ".13" : ".06") + ")",
      edge: "rgba(" + acc + "," + (cfg.glow ? ".38" : ".22") + ")" };
  }
  w.CY = { BASE: BASE, PCT_MIN: PCT_MIN, PCT_MAX: PCT_MAX, PCT_STEP: PCT_STEP, PCT_DEF: PCT_DEF,
    BG: BG, BG_NAMES: BG_NAMES, ACC: ACC, ACC_NAMES: ACC_NAMES,
    cfg: cfg, load: load, set: set, key: key, sizePx: sizePx, accRGB: accRGB, opAlpha: opAlpha,
    palette: palette, snapshot: snapshot };
})(window);
