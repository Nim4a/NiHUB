/* Analog clock — shared settings (gadget + settings page).
   Dial, hands, numerals and case each pick from their own palette; NiHUB owns
   the size (percentage) while the layout stays at BASE. */
(function (w) {
  "use strict";

  var BASE = 170;
  var PCT_MIN = 75, PCT_MAX = 150, PCT_STEP = 5, PCT_DEF = 100;

  /* [hex, name] — رنگ‌ها طوری چیده شده‌اند که جفت‌شدن‌ها همیشه خوانا باشند. */
  var FACE = [
    ["#ffffff", "White"], ["#f7f3e8", "Cream"], ["#e8ecf1", "Silver"],
    ["#1b1f26", "Charcoal"], ["#16233c", "Navy"], ["#0d0f13", "Black"]
  ];
  var HANDS = [
    ["#1b3a6b", "Navy"], ["#2563eb", "Blue"], ["#14181f", "Black"],
    ["#cfd6de", "Silver"], ["#c9a227", "Gold"], ["#c0392b", "Red"]
  ];
  var CASE = [
    ["#c8ccd2", "Steel"], ["#e6e9ee", "Silver-white"], ["#23262b", "Black"],
    ["#c9a227", "Gold"], ["#b76e79", "Rose gold"], ["#22304a", "Navy"]
  ];
  var NUM = [["follow", "Follow hands"]].concat(HANDS);

  var cfg = { pct: PCT_DEF, opacity: 255, face: "#ffffff", hands: "#1b3a6b", num: "follow", kase: "#c8ccd2", sweep: 1 };

  function st() { try { return System.Gadget.Settings; } catch (e) { return null; } }
  function read(k, d) { var s = st(); if (!s) return d; try { return s.readString(k, d); } catch (e) { return d; } }
  function clampInt(v, lo, hi, def) { var n = parseInt(v, 10); if (isNaN(n) || n < lo || n > hi) return def; return n; }
  function inList(list, v, def) {
    for (var i = 0; i < list.length; i++) if (list[i][0] === v) return v;
    return def;
  }

  function load() {
    cfg.pct = clampInt(read("pct", "" + cfg.pct), PCT_MIN, PCT_MAX, PCT_DEF);
    cfg.opacity = clampInt(read("opacity", "" + cfg.opacity), 40, 255, 255);
    cfg.face = inList(FACE, read("face", cfg.face), cfg.face);
    cfg.hands = inList(HANDS, read("hands", cfg.hands), cfg.hands);
    cfg.num = read("num", cfg.num) === "follow" ? "follow" : inList(HANDS, read("num", cfg.num), "follow");
    cfg.kase = inList(CASE, read("kase", cfg.kase), cfg.kase);
    cfg.sweep = clampInt(read("sweep", "" + cfg.sweep), 0, 1, 1);
    return cfg;
  }

  function set(k, v) {
    cfg[k] = v;
    var s = st();
    if (s) { try { s.writeString(k, "" + v); } catch (e) { } }
  }

  function opAlpha() { var v = clampInt(cfg.opacity, 40, 255, 255); return v / 255; }
  function key() { return cfg.pct + "|" + cfg.face + "|" + cfg.hands + "|" + cfg.num + "|" + cfg.kase + "|" + cfg.sweep; }

  /* روشناییِ تقریبی برای انتخاب رنگِ تیک‌ها/سایه‌ها */
  function lum(hex) {
    var h = String(hex || "#000").replace("#", "");
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    var r = parseInt(h.substr(0, 2), 16) || 0, g = parseInt(h.substr(2, 2), 16) || 0, b = parseInt(h.substr(4, 2), 16) || 0;
    return 0.299 * r + 0.587 * g + 0.114 * b;
  }

  function palette() {
    var dark = lum(cfg.face) < 128;
    var numCol = cfg.num === "follow" ? cfg.hands : cfg.num;
    return {
      size: BASE,
      face: cfg.face,
      faceEdge: dark ? "rgba(255,255,255,.10)" : "rgba(0,0,0,.06)",
      hands: cfg.hands,
      handsEdge: lum(cfg.hands) > 150 ? "rgba(0,0,0,.35)" : "rgba(255,255,255,.45)",
      num: numCol,
      tick: dark ? "rgba(255,255,255,.55)" : "rgba(20,30,50,.55)",
      tick5: dark ? "rgba(255,255,255,.85)" : "rgba(20,30,50,.85)",
      mini: dark ? "rgba(255,255,255,.55)" : "rgba(20,30,50,.50)",
      kase: cfg.kase,
      kaseEdge: lum(cfg.kase) > 150 ? "rgba(0,0,0,.28)" : "rgba(255,255,255,.22)",
      gloss: "rgba(255,255,255," + (dark ? ".10" : ".55") + ")",
      dark: dark,
      sweep: cfg.sweep
    };
  }

  w.CLK = {
    BASE: BASE, PCT_MIN: PCT_MIN, PCT_MAX: PCT_MAX, PCT_STEP: PCT_STEP, PCT_DEF: PCT_DEF,
    FACE: FACE, HANDS: HANDS, CASE: CASE, NUM: NUM,
    cfg: cfg, load: load, set: set, key: key, palette: palette, opAlpha: opAlpha, lum: lum
  };
})(window);
