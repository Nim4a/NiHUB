/* تنظیماتِ تقویم دوگانه — هم صفحهٔ گجت و هم دیالوگ ستینگ از همین می‌خوانند. */
(function (w) {
  "use strict";
  var THEMES = ["dark", "glass", "solid"];
  var THEME_NAMES = ["تیره", "شیشه‌ای", "یکدست"];
  var ACC_S = [["teal", "34,199,192"], ["green", "80,220,140"], ["blue", "77,150,225"], ["amber", "255,180,70"]];
  var ACC_S_NAMES = ["فیروزه‌ای", "سبز", "آبی", "کهربایی"];
  var ACC_G = [["violet", "139,123,247"], ["blue", "77,150,225"], ["pink", "232,120,190"], ["orange", "240,150,80"]];
  var ACC_G_NAMES = ["بنفش", "آبی", "صورتی", "نارنجی"];

  var cfg = { theme: "dark", accS: "teal", accG: "violet", rad: 16 };
  function st() { try { return System.Gadget.Settings; } catch (e) { return null; } }
  /* خواندنِ تازه از میزبان (شیم مقادیر را کش می‌کند و تغییرِ ستینگ دیده نمی‌شد) */
  function read(k, d) {
    try {
      if (window.__ghRpc) {
        var v = window.__ghRpc("settings.get", [k]);
        if (v !== null && v !== undefined && v !== "") return String(v);
      }
    } catch (e) { }
    var s = st();
    if (!s) return d;
    try { return s.readString(k, d); } catch (e) { return d; }
  }
  function clampInt(v, lo, hi, d) { var n = parseInt(v, 10); if (isNaN(n) || n < lo || n > hi) return d; return n; }
  function find(list, v, d) { for (var i = 0; i < list.length; i++) if (list[i][0] === v) return list[i][0]; return d; }

  function load() {
    cfg.theme = (function (t) { return THEMES.indexOf(t) >= 0 ? t : "dark"; })(read("theme", cfg.theme));
    cfg.accS = find(ACC_S, read("accS", cfg.accS), "teal");
    cfg.accG = find(ACC_G, read("accG", cfg.accG), "violet");
    cfg.rad = clampInt(read("rad", "" + cfg.rad), 0, 28, 16);
    return cfg;
  }
  function set(k, v) { cfg[k] = v; var s = st(); if (s) { try { s.writeString(k, "" + v); } catch (e) { } } }
  function accOf(list, id) { for (var i = 0; i < list.length; i++) if (list[i][0] === id) return list[i][1]; return list[0][1]; }
  function key() { return cfg.theme + "|" + cfg.accS + "|" + cfg.accG + "|" + cfg.rad; }

  w.DC = { cfg: cfg, load: load, set: set, key: key, accS: function () { return accOf(ACC_S, cfg.accS); }, accG: function () { return accOf(ACC_G, cfg.accG); },
    THEMES: THEMES, THEME_NAMES: THEME_NAMES, ACC_S: ACC_S, ACC_S_NAMES: ACC_S_NAMES, ACC_G: ACC_G, ACC_G_NAMES: ACC_G_NAMES };
})(window);
