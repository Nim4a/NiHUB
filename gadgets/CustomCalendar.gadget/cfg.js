/* Shared settings for the Gregorian calendar — used by both the gadget and its settings page.
   اندازه به درصد است (۷۵ تا ۱۵۰٪) و از پایهٔ ۱۷۰px مقیاس می‌شود (قانون: زوم
   کارِ میزبان است، پس چیدمان همیشه BASE می‌ماند). */
(function (w) {
  "use strict";

  var BASE = 170;
  var PCT_MIN = 75, PCT_MAX = 150, PCT_STEP = 5, PCT_DEF = 100;

  var BG = [[255, 255, 255], [235, 235, 235], [30, 30, 30], [10, 10, 10], [24, 42, 64]];
  var BG_NAMES = ["White", "Light", "Dark", "Black", "Navy"];
  var ACC = [
    ["blue", "47,111,237"], ["cyan", "77,208,225"], ["green", "80,220,140"],
    ["amber", "255,180,70"], ["violet", "170,120,255"], ["white", "230,230,230"]
  ];
  var ACC_NAMES = ["Blue", "Cyan", "Green", "Amber", "Violet", "White"];
  var WS_NAMES = ["Saturday", "Sunday", "Monday"];

  var cfg = { pct: PCT_DEF, accent: "blue", bg: "2", radius: 22, opacity: 235, ws: 1 };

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

  function sizePx() { return BASE; }

  function load() {
    cfg.pct = clampInt(read("pct", "" + cfg.pct), PCT_MIN, PCT_MAX, PCT_DEF);
    cfg.radius = clampInt(read("radius", "" + cfg.radius), 0, 40, 22);
    cfg.opacity = clampInt(read("opacity", "" + cfg.opacity), 60, 255, 235);
    cfg.ws = clampInt(read("ws", "" + cfg.ws), 0, 2, 1);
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
    return cfg.pct + "|" + cfg.accent + "|" + cfg.bg + "|" + cfg.radius + "|" + cfg.opacity + "|" + cfg.ws;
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
      /* رنگِ روزِ تعطیل (جمعه): روی پس‌زمینهٔ تیره روشن‌تر و روی روشن تیره‌تر. */
      acc2: dark ? "#ff9a8b" : "#c2410c",
      hover: dark ? "rgba(255,255,255,.12)" : "rgba(0,0,0,.08)"
    };
  }

  w.CC = {
    BASE: BASE, PCT_MIN: PCT_MIN, PCT_MAX: PCT_MAX, PCT_STEP: PCT_STEP, PCT_DEF: PCT_DEF,
    BG: BG, BG_NAMES: BG_NAMES, ACC: ACC, ACC_NAMES: ACC_NAMES, WS_NAMES: WS_NAMES,
    cfg: cfg, load: load, set: set, key: key, sizePx: sizePx, accRGB: accRGB, palette: palette
  };
})(window);
