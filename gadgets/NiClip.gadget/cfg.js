/* تنظیمات مشترک گجت کلیپ‌بورد — هم گجت و هم ستینگ. */
(function (w) {
  "use strict";

  var BG = [
    /* ۵ روشن (متن تیره) */
    { n: "سفید", c: "#f4f6fa", c2: "#e8ecf3", fg: "#121a26", fg2: "#5b6a7d", line: "#cfd8e4" },
    { n: "کرم", c: "#f7f0e3", c2: "#efe4d1", fg: "#2a2118", fg2: "#7a6a55", line: "#ddcfb6" },
    { n: "آبی‌روشن", c: "#e9f2fc", c2: "#dbe7f7", fg: "#12233a", fg2: "#5a728f", line: "#c2d4ea" },
    { n: "سبزروشن", c: "#ebf7ed", c2: "#dcf0e0", fg: "#14301a", fg2: "#5c7a63", line: "#c3e0c8" },
    { n: "صورتی‌روشن", c: "#fceff3", c2: "#f6dfe7", fg: "#3a1626", fg2: "#8a6070", line: "#e8c7d3" },
    /* ۵ تیره (متن روشن) */
    { n: "تیره", c: "#0d1420", c2: "#090e16", fg: "#eaf1f8", fg2: "#8fa1b6", line: "#1e2937" },
    { n: "سیاه", c: "#0a0a0c", c2: "#070708", fg: "#f2f4f7", fg2: "#8b8f98", line: "#1c1d22" },
    { n: "سرمه‌ای", c: "#0e1a2b", c2: "#08121f", fg: "#e8f0fb", fg2: "#8ba3bf", line: "#1d2f47" },
    { n: "قهوه‌ای", c: "#1a1310", c2: "#120d0b", fg: "#f6e9dd", fg2: "#b39a86", line: "#33241c" },
    { n: "بنفش‌تیره", c: "#161024", c2: "#0e0a18", fg: "#f0eafb", fg2: "#a294bd", line: "#2b2140" }
  ];
  var ACC = [
    { n: "سبز", c: "#4ade80" }, { n: "لیمویی", c: "#a3e635" }, { n: "فیروزه‌ای", c: "#2dd4bf" },
    { n: "آبی", c: "#4c9aff" }, { n: "نیلی", c: "#818cf8" }, { n: "بنفش", c: "#a78bfa" },
    { n: "صورتی", c: "#f472b6" }, { n: "سرخ", c: "#f87171" }, { n: "نارنجی", c: "#fb923c" },
    { n: "کهربایی", c: "#f5b942" }, { n: "کرم", c: "#e7d3a8" }, { n: "نقره‌ای", c: "#cbd5e1" }
  ];

  var cfg = { bg: 0, acc: 0, opacity: 255 };

  function st() { try { return System.Gadget.Settings; } catch (e) { return null; } }
  function read(k, d) {
    var s = st(); if (!s) return d;
    try { return s.readString(k, d); } catch (e) { return d; }
  }
  function clamp(v, lo, hi, d) { var n = parseInt(v, 10); return (isNaN(n) || n < lo || n > hi) ? d : n; }

  function load() {
    cfg.bg = clamp(read("bg", "0"), 0, BG.length - 1, 0);
    cfg.acc = clamp(read("acc", "0"), 0, ACC.length - 1, 0);
    cfg.opacity = clamp(read("opacity", "255"), 40, 255, 255);
    return cfg;
  }
  function set(k, v) {
    var s = st(); if (s) { try { s.writeString(k, "" + v); } catch (e) {} }
  }
  function key() { return cfg.bg + "|" + cfg.acc; }
  function palette() { return { bg: BG[cfg.bg] || BG[0], acc: (ACC[cfg.acc] || ACC[0]).c }; }

  w.NC = { BG: BG, ACC: ACC, cfg: cfg, load: load, set: set, key: key, palette: palette };
})(window);
