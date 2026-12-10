/* تنظیماتِ موج صدا — هم صفحهٔ گجت و هم دیالوگ ستینگ از همین می‌خوانند. */
(function (w) {
  "use strict";
  var THEMES = ["dark", "glass", "light", "texture"];
  var THEME_NAMES = ["تیره", "شیشه‌ای", "روشن", "بافت"];
  var ACC = [
    ["teal", "77,208,200"], ["green", "118,214,138"], ["lime", "190,220,80"], ["sky", "120,200,255"],
    ["blue", "60,160,255"], ["violet", "139,123,247"], ["magenta", "220,105,235"], ["rose", "240,138,168"],
    ["crimson", "235,90,95"], ["orange", "255,140,70"], ["amber", "255,205,105"], ["ice", "175,245,235"]
  ];
  var ACC_NAMES = ["فیروزه‌ای", "سبز", "لیمویی", "آبیِ آسمانی", "آبی", "بنفش", "ارغوانی", "رز", "قرمز", "نارنجی", "کهربایی", "یخی"];
  var BARS = [14, 20, 26, 34, 44];
  var STEPS = [1, 2, 5, 10];
  var RADS = [8, 12, 14, 18, 22];
  var BGS = ["plain", "stripes", "cross", "grid", "diamond", "mesh", "dots", "wave", "cloud"];
  var BG_NAMES = ["ساده", "خطِ مورب", "ضربدری", "شطرنجی", "الماسی", "تور", "نقطه‌چین", "موجی", "ابری"];
  var FRAMES = [0, 1, 2, 3];
  var FRAME_NAMES = ["خاموش", "نازک", "متوسط", "پررنگ"];

  var cfg = { theme:"dark", acc:"teal", bars:26, step:1, tick:0, rad:14, bg:"plain", frame:2 };
  function st() { try { return System.Gadget.Settings; } catch (e) { return null; } }
  /* خواندنِ تازه از میزبان: کشِ درون‌صفحه‌ای با پنجرهٔ ستینگ هم‌گام نمی‌شود */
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
  function write(k, v) {
    try {
      if (window.__ghRpc) { window.__ghRpc("settings.set", [k, "" + v]); return; }
    } catch (e) { }
    var s = st();
    if (s) { try { s.writeString(k, "" + v); } catch (e) { } }
  }
  function num(v, lo, hi, d) { var n = parseInt(v, 10); if (isNaN(n) || n < lo || n > hi) return d; return n; }
  function pick(list, v, d) { for (var i = 0; i < list.length; i++) if (list[i][0] === v) return list[i][0]; return d; }

  function load() {
    cfg.theme = (function (t) { return THEMES.indexOf(t) >= 0 ? t : "dark"; })(read("theme", cfg.theme));
    cfg.acc = pick(ACC, read("acc", cfg.acc), "teal");
    cfg.bars = (function (v) { return BARS.indexOf(v) >= 0 ? v : 26; })(num(read("bars", "" + cfg.bars), 8, 64, 26));
    cfg.step = (function (v) { return STEPS.indexOf(v) >= 0 ? v : 1; })(num(read("step", "" + cfg.step), 1, 25, 1));
    cfg.tick = num(read("tick", "" + cfg.tick), 0, 1, 0);
    cfg.rad = num(read("rad", "" + cfg.rad), 0, 26, 14);
    cfg.bg = (function (v) { return BGS.indexOf(v) >= 0 ? v : "plain"; })(read("bg", cfg.bg));
    cfg.frame = num(read("frame", "" + cfg.frame), 0, 3, 2);
    return cfg;
  }
  function set(k, v) { cfg[k] = v; write(k, v); }
  function accOf(id) { for (var i = 0; i < ACC.length; i++) if (ACC[i][0] === id) return ACC[i][1]; return ACC[0][1]; }
  function key() { return cfg.theme + "|" + cfg.acc + "|" + cfg.bars + "|" + cfg.step + "|" + cfg.tick + "|" + cfg.rad + "|" + cfg.bg + "|" + cfg.frame; }

  w.WC = { cfg: cfg, load: load, set: set, key: key, read: read, acc: function () { return accOf(cfg.acc); },
    THEMES: THEMES, THEME_NAMES: THEME_NAMES, ACC: ACC, ACC_NAMES: ACC_NAMES, BARS: BARS, STEPS: STEPS, RADS: RADS, BGS: BGS, BG_NAMES: BG_NAMES, FRAMES: FRAMES, FRAME_NAMES: FRAME_NAMES };
})(window);
