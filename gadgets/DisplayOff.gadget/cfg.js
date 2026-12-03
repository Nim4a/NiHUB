/* Display Off — shared settings (gadget + settings page).
   Size is a percentage handled by NiHUB itself; layout stays at BASE. */
(function (w) {
  "use strict";

  var BASE = 170;
  var PCT_MIN = 75, PCT_MAX = 150, PCT_STEP = 5, PCT_DEF = 100;

  /* theme pairs: [card, page] — page only shows through the rounded corners. */
  var TH = [
    ["dark", [[14, 18, 35], [2, 6, 23]], "Dark"],
    ["black", [[10, 10, 18], [4, 4, 8]], "Black"],
    ["slate", [[17, 24, 39], [8, 11, 20]], "Slate"],
    ["navy", [[15, 39, 64], [8, 22, 38]], "Navy"],
    ["light", [[255, 255, 255], [241, 245, 249]], "Light"]
  ];
  var ACC = [
    ["red", "239,68,68"], ["amber", "245,158,11"], ["emerald", "16,185,129"],
    ["blue", "59,130,246"], ["violet", "139,92,246"], ["white", "226,232,240"]
  ];
  var ACC_NAMES = ["Red", "Amber", "Emerald", "Blue", "Violet", "White"];

  var cfg = { pct: PCT_DEF, accent: "red", theme: "dark", radius: 20, opacity: 245 };

  function st() { try { return System.Gadget.Settings; } catch (e) { return null; } }
  function read(k, d) { var s = st(); if (!s) return d; try { return s.readString(k, d); } catch (e) { return d; } }
  function clampInt(v, lo, hi, def) { var n = parseInt(v, 10); if (isNaN(n) || n < lo || n > hi) return def; return n; }

  function themeIdx() {
    for (var i = 0; i < TH.length; i++) if (TH[i][0] === cfg.theme) return i;
    return 0;
  }

  function load() {
    cfg.pct = clampInt(read("pct", "" + cfg.pct), PCT_MIN, PCT_MAX, PCT_DEF);
    cfg.radius = clampInt(read("radius", "" + cfg.radius), 0, 40, 20);
    cfg.opacity = clampInt(read("opacity", "" + cfg.opacity), 60, 255, 245);
    cfg.accent = read("accent", cfg.accent);
    cfg.theme = read("theme", cfg.theme);
    var ok = false;
    for (var i = 0; i < ACC.length; i++) if (ACC[i][0] === cfg.accent) ok = true;
    if (!ok) cfg.accent = "red";
    themeIdx();
    return cfg;
  }

  function set(k, v) {
    cfg[k] = v;
    var s = st();
    if (s) { try { s.writeString(k, "" + v); } catch (e) { } }
  }

  function key() { return cfg.pct + "|" + cfg.accent + "|" + cfg.theme + "|" + cfg.radius + "|" + cfg.opacity; }

  function accRGB() {
    for (var i = 0; i < ACC.length; i++) if (ACC[i][0] === cfg.accent) return ACC[i][1];
    return ACC[0][1];
  }

  function palette() {
    var t = TH[themeIdx()], c = t[1][0];
    var lum = 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2];
    var dark = lum < 128;
    var a = cfg.opacity / 255;
    return {
      size: BASE, rad: cfg.radius,
      bg: "rgba(" + c[0] + "," + c[1] + "," + c[2] + "," + a.toFixed(3) + ")",
      page: "rgb(" + t[1][1] + ")",
      fg: dark ? "#f8fafc" : "#0f172a",
      fg2: dark ? "#94a3b8" : "#475569",
      fg3: dark ? "#64748b" : "#94a3b8",
      soft: dark ? "rgba(255,255,255,.07)" : "rgba(15,23,42,.06)",
      hover: dark ? "rgba(255,255,255,.12)" : "rgba(0,0,0,.07)",
      acc: "rgb(" + accRGB() + ")",
      accSoft: "rgba(" + accRGB() + ",.16)",
      dark: dark
    };
  }

  w.DOFF = {
    BASE: BASE, PCT_MIN: PCT_MIN, PCT_MAX: PCT_MAX, PCT_STEP: PCT_STEP, PCT_DEF: PCT_DEF,
    TH: TH, ACC: ACC, ACC_NAMES: ACC_NAMES,
    cfg: cfg, load: load, set: set, key: key, palette: palette, accRGB: accRGB
  };
})(window);
