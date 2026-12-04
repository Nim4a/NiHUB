/* RetroClip — پالتِ مشترکِ گجت و ستینگ. حال‌وهوای CRT: تیرهٔ عمیق + نئون. */
(function (w) {
  "use strict";
  var BG = [
    /* تیره‌ها: عمداً «هیو»‌شان فرق دارد، وگرنه پشتِ پنجرهٔ نیمه‌شفاف همه یک‌شکل دیده می‌شدند */
    { n: "فیروزه", c: "#0a1620", c2: "#050c12", fg: "#d7ecf5", fg2: "#7f97a8", line: "#13252e" },
    { n: "کهربا",  c: "#1b1208", c2: "#0e0904", fg: "#f7e6cd", fg2: "#b39472", line: "#2e2010" },
    { n: "ارغوان", c: "#180d20", c2: "#0d0611", fg: "#eedcf7", fg2: "#a586b8", line: "#2b1838" },
    { n: "زیتون",  c: "#0d1a10", c2: "#060d08", fg: "#dcefdc", fg2: "#84a084", line: "#1a2b1d" },
    { n: "زنگار",  c: "#241110", c2: "#120806", fg: "#f6deda", fg2: "#b3908b", line: "#3a1e1c" },
    { n: "کاغذ",   c: "#f2eee4", c2: "#e4ddcd", fg: "#1d1a14", fg2: "#6d6455", line: "#d2c9b6" },
    { n: "مهتابی", c: "#eef3f8", c2: "#dfe7ef", fg: "#16202b", fg2: "#5c6b7b", line: "#c8d4e0" }
  ];
  var ACC = [
    { n: "فیروزه", c: "#22e1ff" }, { n: "سرخابی", c: "#ff57dc" }, { n: "کهربا", c: "#ffb547" },
    { n: "لیمویی", c: "#a3e635" }, { n: "سبز CRT", c: "#4ade80" }, { n: "آبی", c: "#4c9aff" },
    { n: "نقره‌ای", c: "#cbd5e1" }, { n: "نارنجی", c: "#fb923c" }
  ];
  function isDark(hex) {
    var h = String(hex || "").replace("#", "");
    if (h.length === 3) h = h[0]+h[0]+h[1]+h[1]+h[2]+h[2];
    var r = parseInt(h.substr(0,2),16)||0, g = parseInt(h.substr(2,2),16)||0, b = parseInt(h.substr(4,2),16)||0;
    return (r*299 + g*587 + b*114) / 1000 < 128;
  }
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
    var all = null;
    try { if (w.__ghRpc) all = w.__ghRpc("settings.all", []); } catch (e) { all = null; }
    function pick(k, d) {
      try { if (all && all[k] !== undefined && all[k] !== null && all[k] !== "") return String(all[k]); } catch (e) {}
      return read(k, d);
    }
    cfg.bg = clamp(pick("bg", "0"), 0, BG.length - 1, 0);
    cfg.acc = clamp(pick("acc", "0"), 0, ACC.length - 1, 0);
    cfg.opacity = clamp(pick("opacity", "255"), 40, 255, 255);
    cfg.rows = clamp(pick("rows", "4"), 2, 20, 4);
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
  w.RC = { BG: BG, ACC: ACC, cfg: cfg, load: load, set: set, key: key, palette: palette, isDark: isDark };
})(window);
