/* RetroClip — پالتِ مشترکِ گجت و ستینگ. حال‌وهوای CRT: تیرهٔ عمیق + نئون. */
(function (w) {
  "use strict";
  var BG = [
    /* تیره‌ها: نه فقط هیو، بلکه **روشنایی** هم فرق دارد. دلیل: پنجره نیمه‌شفاف است
       (آلفا ≈۰٫۷) و تصویرِ پس‌زمینه سه‌دهمِ رنگ را می‌شوید؛ دو تیرهٔ نزدیک به هم
       روی والپیپرِ روشن کاملاً یکسان دیده می‌شوند. این پنج، حتی با آلفای ۰٫۵ هم جدا می‌مانند. */
    { n: "فیروزه", c: "#123a4c", c2: "#0a2632", fg: "#dcf1fb", fg2: "#8fb0c0", line: "#1f4a5c" },
    { n: "کهربا",  c: "#40280a", c2: "#2a1905", fg: "#fbeed8", fg2: "#c1a279", line: "#553a14" },
    { n: "ارغوان", c: "#2c1248", c2: "#1a0a2c", fg: "#f0e0fb", fg2: "#ab8cc4", line: "#402060" },
    { n: "زیتون",  c: "#173a1e", c2: "#0d2412", fg: "#e2f5e3", fg2: "#8fb094", line: "#245030" },
    { n: "زنگار",  c: "#421713", c2: "#2a0d0a", fg: "#fbe2de", fg2: "#c1928c", line: "#5a261f" },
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
    /* ⚠️ اینجا قبلاً `settings.all` صدا زده می‌شد (هر ۴۰۰ms). همان تماس بود که
       میزبان را می‌کشت: all_settings کلِ نگاشتِ گجت — با تاریخچهٔ کلیپ‌بوردی که
       چند صد کیلوبایت می‌شود — را در هر تماس کلون می‌کرد. بقیهٔ گجت‌ها
       `settings.get` تک‌کلیدی می‌زنند و ساعت‌ها زنده می‌مانند؛ همان را می‌کنیم. */
    cfg.bg = clamp(read("bg", "0"), 0, BG.length - 1, 0);
    cfg.acc = clamp(read("acc", "0"), 0, ACC.length - 1, 0);
    cfg.opacity = clamp(read("opacity", "255"), 40, 255, 255);
    cfg.rows = clamp(read("rows", "4"), 2, 20, 4);
    cfg.cw = clamp(read("cw", "0"), 0, 400, 0);
    cfg.fs = clamp(read("fs", "0"), 0, 24, 0);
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
