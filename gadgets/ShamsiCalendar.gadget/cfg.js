/* تنظیمات مشترک تقویم شمسی — هم صفحهٔ گجت و هم صفحهٔ ستینگ از همین استفاده می‌کنند.
   اندازه به درصد است (۷۵ تا ۱۵۰٪) و از پایهٔ ۱۷۰ پیکسل مقیاس می‌شود. */
(function (w) {
  "use strict";

  var BASE = 170;
  var PCT_MIN = 75, PCT_MAX = 150, PCT_STEP = 5, PCT_DEF = 100;

  var BG = [[255, 255, 255], [235, 235, 235], [30, 30, 30], [10, 10, 10], [24, 42, 64]];
  var BG_NAMES = ["سفید", "روشن", "تیره", "مشکی", "سرمه‌ای"];
  var ACC = [
    ["blue", "47,111,237"], ["cyan", "77,208,225"], ["green", "80,220,140"],
    ["amber", "255,180,70"], ["violet", "170,120,255"], ["white", "230,230,230"]
  ];
  var ACC_NAMES = ["آبی", "فیروزه‌ای", "سبز", "کهربایی", "بنفش", "سفید"];

  var cfg = { pct: PCT_DEF, accent: "blue", bg: "2", radius: 22, opacity: 235 };

  function st() { try { return System.Gadget.Settings; } catch (e) { return null; } }

  function read(key, def) {
    var s = st();
    if (!s) return def;
    try { return s.readString(key, def); } catch (e) { return def; }
  }

  function clampInt(v, lo, hi, def) {
    var n = parseInt(v, 10);
    if (isNaN(n) || n < lo || n > hi) return def;
    return n;
  }

  /* ── قانون یکپارچهٔ درصد (سمت صفحه) ────────────────────────────────────
     درصد فقط مالِ میزبان است: میزبان کادر پنجره را ×pct و زومِ WebView را هم
     ×pct میگذارد، پس ویوپورتِ CSS همیشه همان BASE میماند (اندازهگیریشده:
     ١٧١px در ١٠٠٪ و ١٧١px در ١٥٠٪، فقط dpr از ١.٤٨٥ به ٢.٢٢٨ میرود).
     اگر صفحه هم خودش در pct ضرب شود، بزرگنمایی دوباره میشود: بدنه ٢٥٥px در
     ویوپورت ١٧١px → ٨٤px سرریز و ریختن چیدمان (همان «ویجت بههم میریزه»).
     پس اندازهٔ چیدمان همیشه BASE است و بزرگشدن را زوم انجام میدهد. */
  function sizePx() { return BASE; }

  function load() {
    cfg.pct = clampInt(read("pct", "" + cfg.pct), PCT_MIN, PCT_MAX, PCT_DEF);
    cfg.radius = clampInt(read("radius", "" + cfg.radius), 0, 40, 22);
    cfg.opacity = clampInt(read("opacity", "" + cfg.opacity), 60, 255, 235);
    cfg.accent = read("accent", cfg.accent);
    cfg.bg = "" + clampInt(read("bg", cfg.bg), 0, BG.length - 1, 2);
    var ok = false;
    for (var i = 0; i < ACC.length; i++) if (ACC[i][0] === cfg.accent) ok = true;
    if (!ok) cfg.accent = "blue";
    return cfg;
  }

  function set(key, val) {
    cfg[key] = val;
    var s = st();
    if (s) { try { s.writeString(key, "" + val); } catch (e) { } }
  }

  function key() {
    return cfg.pct + "|" + cfg.accent + "|" + cfg.bg + "|" + cfg.radius + "|" + cfg.opacity;
  }

  function accRGB() {
    for (var i = 0; i < ACC.length; i++) if (ACC[i][0] === cfg.accent) return ACC[i][1];
    return ACC[0][1];
  }

  function palette() {
    var b = clampInt(cfg.bg, 0, BG.length - 1, 2);
    var c = BG[b];
    var lum = 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2];
    var dark = lum < 128;
    var a = cfg.opacity / 255;
    return {
      size: sizePx(),
      rad: cfg.radius,
      bg: "rgba(" + c[0] + "," + c[1] + "," + c[2] + "," + a.toFixed(3) + ")",
      panel: "rgb(" + c[0] + "," + c[1] + "," + c[2] + ")",
      fg: dark ? "#ffffff" : "#000000",
      fg2: dark ? "#cccccc" : "#444444",
      fg3: dark ? "#8a8a8a" : "#9a9a9a",
      acc: "rgb(" + accRGB() + ")",
      hover: dark ? "rgba(255,255,255,.12)" : "rgba(0,0,0,.08)"
    };
  }

  w.SC = {
    BASE: BASE, PCT_MIN: PCT_MIN, PCT_MAX: PCT_MAX, PCT_STEP: PCT_STEP, PCT_DEF: PCT_DEF,
    BG: BG, BG_NAMES: BG_NAMES, ACC: ACC, ACC_NAMES: ACC_NAMES,
    cfg: cfg, load: load, set: set, key: key, sizePx: sizePx, accRGB: accRGB, palette: palette
  };
})(window);