/* RetroClip — پالتِ مشترکِ گجت و ستینگ. حال‌وهوای CRT: تیرهٔ عمیق + نئون. */
(function (w) {
  "use strict";
  var BG = [
    /* تنِ بدنهٔ ساعت رومیزی + دو رنگِ تیره. هر کدام چهار متغیرِ پوسته را می‌دهد. */
    { n: "عاجی",  c: "#f7f2e7", c2: "#ded3bd", fg: "#23231f", fg2: "#8a8172", line: "#c9bda3", pan1: "#a6b39b", pan2: "#93a288", pan3: "#829174" },
    { n: "شیری",  c: "#f2eee6", c2: "#ddd6c8", fg: "#22201c", fg2: "#847d70", line: "#c6bfae", pan1: "#adb6ae", pan2: "#98a297", pan3: "#86917f" },
    { n: "گردویی", c: "#e6d3b6", c2: "#c8ae87", fg: "#2a2118", fg2: "#7d6a52", line: "#b09674", pan1: "#9aa083", pan2: "#878d70", pan3: "#757b60" },
    { n: "زیتونی", c: "#dcded0", c2: "#bfc2ad", fg: "#22261c", fg2: "#737a64", line: "#a7ab93", pan1: "#93a08a", pan2: "#819078", pan3: "#71806a" },
    { n: "گرافیتی", c: "#2b2c2e", c2: "#191a1c", fg: "#eceae4", fg2: "#9a9a96", line: "#3e3f42", pan1: "#3a3f3a", pan2: "#2f342f", pan3: "#272b27" },
    { n: "نیمه‌شب", c: "#1e2126", c2: "#121418", fg: "#e8ecf2", fg2: "#8f98a6", line: "#31353c", pan1: "#33404a", pan2: "#2a353d", pan3: "#232c33" }
  ];
  var ACC = [
    /* رنگ‌های مکملِ همین پالت (بژ/زیتونی/کرم)، بی‌نئون: مشکی، سفید، قرمز، سبزِ لجنیِ تیره */
    { n: "مشکی",        c: "#1b1c19" },
    { n: "سفید",        c: "#f4f1e6" },
    { n: "قرمز",        c: "#b4392b" },
    { n: "زرشکی",       c: "#7d2a22" },
    { n: "سبزِ لجنیِ تیره", c: "#2f3a2b" },
    { n: "زیتونیِ تیره",  c: "#4a5836" },
    { n: "مسیِ سوخته",   c: "#a8622f" },
    { n: "بادمجانیِ خاکستری", c: "#5b4a5e" }
  ];
  /* پالتِ «سبزها» (پنل + هدر): جدا از پس‌زمینه انتخاب می‌شود.
     گزینهٔ ۰ = هم‌رنگِ پس‌زمینهٔ انتخابی (رفتارِ قبلی). */
  var PN = [
    { n: "هم‌رنگِ پس‌زمینه", pan1: null, pan2: null, pan3: null },
    { n: "زیتونیِ روشن", pan1: "#a6b39b", pan2: "#93a288", pan3: "#829174" },
    { n: "سبزِ خاکستری", pan1: "#9aa79b", pan2: "#88948a", pan3: "#75817a" },
    { n: "زیتونیِ گرم",  pan1: "#a8a678", pan2: "#95935f", pan3: "#807e4e" },
    { n: "سبزِ کاجی",    pan1: "#4f6b57", pan2: "#425a48", pan3: "#364c3b" },
    { n: "لجنیِ تیره",   pan1: "#5a6b4e", pan2: "#4c5a41", pan3: "#3f4b36" },
    { n: "دودیِ آبی",    pan1: "#6b7a80", pan2: "#5b6a70", pan3: "#4c5a60" },
    { n: "بادمجانی",     pan1: "#7d6a80", pan2: "#6b5a6e", pan3: "#5a4b5d" },
    { n: "قهوه‌ایِ سوخته", pan1: "#8a6a52", pan2: "#775a44", pan3: "#644a37" }
  ];
  function isDark(hex) {
    var h = String(hex || "").replace("#", "");
    if (h.length === 3) h = h[0]+h[0]+h[1]+h[1]+h[2]+h[2];
    var r = parseInt(h.substr(0,2),16)||0, g = parseInt(h.substr(2,2),16)||0, b = parseInt(h.substr(4,2),16)||0;
    return (r*299 + g*587 + b*114) / 1000 < 128;
  }
  var cfg = { bg: 0, acc: 0, pn: 0, img: 1, opacity: 255, rows: 4, cw: 0, fs: 0 };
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
    cfg.pn = clamp(read("pn", "0"), 0, PN.length - 1, 0);
    cfg.img = clamp(read("img", "1"), 0, 1, 1);
    return cfg;
  }
  function set(k, v) {
    var done = 0;
    try { if (w.__ghRpc) { w.__ghRpc("settings.set", [k, "" + v]); done = 1; } } catch (e) {}
    var s = st(); if (s) { try { s.writeString(k, "" + v); } catch (e) {} }
    if (!done) { /* فقط کشِ محلی */ }
    cfg[k] = (k === "bg" || k === "acc" || k === "rows" || k === "pn" || k === "img" || k === "cw" || k === "fs") ? parseInt(v, 10) : v;
  }
  function key() { return cfg.bg + "|" + cfg.acc + "|" + cfg.pn + "|" + cfg.img + "|" + cfg.opacity + "|" + cfg.rows + "|" + cfg.cw + "|" + cfg.fs; }
  function palette() { return { bg: BG[cfg.bg] || BG[0], acc: (ACC[cfg.acc] || ACC[0]).c, pn: PN[cfg.pn] || PN[0] }; }
  w.RC = { BG: BG, ACC: ACC, PN: PN, cfg: cfg, load: load, set: set, key: key, palette: palette, isDark: isDark };
})(window);
