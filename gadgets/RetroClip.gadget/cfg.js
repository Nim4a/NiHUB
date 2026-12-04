/* RetroClip — پالتِ مشترکِ گجت و ستینگ. حال‌وهوای CRT: تیرهٔ عمیق + نئون. */
(function (w) {
  "use strict";
  var BG = [
    { n: "CRT",     c: "#0a0d14", c2: "#05070b", fg: "#d7ecf5", fg2: "#7f97a8", line: "#16202b" },
    { n: "سوخته",   c: "#120c0a", c2: "#080504", fg: "#f0dcc9", fg2: "#a08775", line: "#2a1c15" },
    { n: "سرمه‌ای",  c: "#0b1320", c2: "#060a12", fg: "#dbe8fa", fg2: "#7d93ad", line: "#16243a" },
    { n: "بنفشِ شب", c: "#0f0a1a", c2: "#080510", fg: "#e6dcfb", fg2: "#9485b4", line: "#1f1733" },
    { n: "زیتونی",  c: "#0b100c", c2: "#060a07", fg: "#dcefdc", fg2: "#84a084", line: "#17251a" },
    { n: "کاغذ",    c: "#f2eee4", c2: "#e4ddcd", fg: "#1d1a14", fg2: "#6d6455", line: "#d2c9b6" },
    { n: "مهتابی",  c: "#eef3f8", c2: "#dfe7ef", fg: "#16202b", fg2: "#5c6b7b", line: "#c8d4e0" }
  ];
  var ACC = [
    { n: "فیروزه", c: "#22e1ff" }, { n: "سرخابی", c: "#ff57dc" }, { n: "کهربا", c: "#ffb547" },
    { n: "لیمویی", c: "#a3e635" }, { n: "سبز CRT", c: "#4ade80" }, { n: "آبی", c: "#4c9aff" },
    { n: "نقره‌ای", c: "#cbd5e1" }, { n: "نارنجی", c: "#fb923c" }
  ];
  var cfg = { bg: 0, acc: 0, opacity: 255, rows: 4 };
  function st() { try { return System.Gadget.Settings; } catch (e) { return null; } }
  /* مهم: گجت و پنجرهٔ ستینگ دو ویوویو جدا هستند و کشِ درون‌صفحه‌ایِ
     System.Gadget.Settings بین‌شان هم‌گام نمی‌شود ⇒ از RPCِ میزبان می‌خوانیم
     (settings.get/set روی فروشگاهِ زنده کار می‌کند). */
  function read(k, d) {
    try {
      var rpc = w.__ghRpc;
      if (rpc) { var v = rpc("settings.get", [k]); if (v !== null && v !== undefined && v !== "") return String(v); }
    } catch (e) {}
    var s = st(); if (!s) return d;
    try { return s.readString(k, d); } catch (e) { return d; }
  }
  function clamp(v, lo, hi, d) { var n = parseInt(v, 10); return (isNaN(n) || n < lo || n > hi) ? d : n; }
  function load() {
    cfg.bg = clamp(read("bg", "0"), 0, BG.length - 1, 0);
    cfg.acc = clamp(read("acc", "0"), 0, ACC.length - 1, 0);
    cfg.opacity = clamp(read("opacity", "255"), 40, 255, 255);
    cfg.rows = clamp(read("rows", "4"), 2, 5, 4);
    return cfg;
  }
  function set(k, v) {
    var done = 0;
    try { if (w.__ghRpc) { w.__ghRpc("settings.set", [k, "" + v]); done = 1; } } catch (e) {}
    var s = st(); if (s) { try { s.writeString(k, "" + v); } catch (e) {} }
    if (!done) { /* فقط کشِ محلی */ }
    cfg[k] = (k === "bg" || k === "acc" || k === "rows") ? parseInt(v, 10) : v;
  }
  function key() { return cfg.bg + "|" + cfg.acc + "|" + cfg.opacity + "|" + cfg.rows; }
  function palette() { return { bg: BG[cfg.bg] || BG[0], acc: (ACC[cfg.acc] || ACC[0]).c }; }
  w.RC = { BG: BG, ACC: ACC, cfg: cfg, load: load, set: set, key: key, palette: palette };
})(window);
