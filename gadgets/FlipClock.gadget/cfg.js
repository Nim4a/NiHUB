/* تنظیماتِ «ساعت ورقی» — الگو و پالت از عکسِ کاربر (ساعت ورقیِ رترو). */
(function (w) {
  "use strict";
  var BASE = 236, PCT_MIN = 75, PCT_MAX = 165, PCT_STEP = 5, PCT_DEF = 100;

  /* بدنه (کرمِ عاجی) */
  var BODY = [
    ["cream", ["#f7f2e7", "#efe7d6", "#ded3bd"]],
    ["ivory", ["#fbf8f0", "#f2ece0", "#ded6c6"]],
    ["graphite", ["#4a4741", "#3b3833", "#2b2925"]],
    ["bone", ["#efe9dd", "#e4dccb", "#cdc2a8"]]
  ];
  var BODY_NAMES = ["کرم", "عاجی", "زغالی", "استخوانی"];
  /* پنل (مریمی) */
  var PANEL = [
    ["sage", ["#a6b39b", "#93a288", "#84947a"]],
    ["olive", ["#9aa183", "#889072", "#767f60"]],
    ["slate", ["#9aa3a8", "#868f95", "#71797f"]],
    ["charcoal", ["#3f4550", "#343a43", "#2a2f36"]],
    ["teal", ["#8fa9a4", "#7c9792", "#6a8480"]]
  ];
  var PANEL_NAMES = ["مریمی", "زیتونی", "سنگی", "زغالی", "آبی‌سبز"];

  var cfg = { pct: PCT_DEF, body: "cream", panel: "sage", h24: 1, secs: 0,
              lamp: 1, persp: 1, opacity: 235, radius: 14, flap: 260, brand: 1, logo: 1 };
  var FLAP_MS = 260;

  function st() { try { return System.Gadget.Settings; } catch (e) { return null; } }
  function read(k, d) { var s = st(); if (!s) return d; try { return s.readString(k, d); } catch (e) { return d; } }
  function clampInt(v, lo, hi, def) { var n = parseInt(v, 10); if (isNaN(n) || n < lo || n > hi) return def; return n; }
  function pick(list, v, def) {
    for (var i = 0; i < list.length; i++) if (list[i][0] === v) return v;
    return def;
  }
  function sizePx() { return BASE; }

  function load() {
    cfg.pct = clampInt(read("pct", "" + cfg.pct), PCT_MIN, PCT_MAX, PCT_DEF);
    cfg.radius = clampInt(read("radius", "" + cfg.radius), 0, 30, 14);
    cfg.opacity = clampInt(read("opacity", "" + cfg.opacity), 60, 255, 235);
    cfg.h24 = clampInt(read("h24", "" + cfg.h24), 0, 1, 1);
    cfg.secs = clampInt(read("secs", "" + cfg.secs), 0, 1, 0);
    cfg.lamp = clampInt(read("lamp", "" + cfg.lamp), 0, 1, 1);
    cfg.persp = clampInt(read("persp", "" + cfg.persp), 0, 2, 1);
    cfg.brand = clampInt(read("brand", "" + cfg.brand), 0, 1, 1);
    cfg.logo = clampInt(read("logo", "" + cfg.logo), 0, 1, 1);
    cfg.flap = clampInt(read("flap", "" + cfg.flap), 120, 600, 260);
    cfg.body = pick(BODY, read("body", cfg.body), "cream");
    cfg.panel = pick(PANEL, read("panel", cfg.panel), "sage");
    FLAP_MS = cfg.flap;
    w.FLIP_MS = FLAP_MS;
    return cfg;
  }
  function set(k, v) { cfg[k] = v; var s = st(); if (s) { try { s.writeString(k, "" + v); } catch (e) { } } }
  function key() {
    return [cfg.pct, cfg.radius, cfg.opacity, cfg.h24, cfg.secs, cfg.lamp, cfg.persp, cfg.brand, cfg.flap, cfg.body, cfg.panel, cfg.logo].join("|");
  }
  function opAlpha() { return clampInt(cfg.opacity, 60, 255, 235) / 255; }
  /* عکسِ لحظه‌ای از استور تا تغییرِ ستینگ هنگامِ باز بودنِ گجت هم اعمال شود */
  /* ⚠️ settings.all ممنوع: هر تماس کلِ استور را کلون می‌کند و هاست را بی‌صدا
     می‌بندد (۱۸۸۳ تماس در ۳۱ دقیقه = مرگِ هاب). فقط کلیدهای خودمان. */
  function snapshot() {
    try { load(); } catch (e) { }
    return key();
  }
  function find(list, id) { for (var i = 0; i < list.length; i++) if (list[i][0] === id) return list[i][1]; return list[0][1]; }

  function palette() {
    var b = find(BODY, cfg.body), p = find(PANEL, cfg.panel);
    /* زاویهٔ دید از عکس: چرخش ی و ایکس */
    var tilt = "rotateY(-15deg) rotateX(6deg)";
    if (cfg.persp === 0) tilt = "none";
    else if (cfg.persp === 2) tilt = "rotateY(-23deg) rotateX(9deg)";
    return {
      size: sizePx(), rad: cfg.radius, alpha: opAlpha().toFixed(3),
      body1: b[0], body2: b[1], body3: b[2],
      pan1: p[0], pan2: p[1], pan3: p[2],
      tilt: tilt,
      persp: cfg.persp === 0 ? "none" : (cfg.persp === 2 ? "620px" : "820px"),
      flapMs: FLAP_MS + "ms"
    };
  }

  w.FC = { BASE: BASE, PCT_MIN: PCT_MIN, PCT_MAX: PCT_MAX, PCT_STEP: PCT_STEP, PCT_DEF: PCT_DEF,
    BODY: BODY, BODY_NAMES: BODY_NAMES, PANEL: PANEL, PANEL_NAMES: PANEL_NAMES,
    cfg: cfg, load: load, set: set, key: key, sizePx: sizePx, opAlpha: opAlpha,
    snapshot: snapshot, palette: palette };
})(window);
