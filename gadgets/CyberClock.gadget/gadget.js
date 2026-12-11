/* ساعت دیجیتال سایبرپانک — NiHUB web gadget. */
(function () {
  "use strict";
  window.__ghOwnOpacity = true;
  /* جعبهٔ دیداریِ *خودِ کارت* (نه کلِ پنجره) تا نوارِ کنترلِ میزبان روی کارت
     بنشیند، نه روی خالیِ شفافِ اطرافش. */
  /* اندازهٔ واقعیِ کارت (نه کلِ پنجره) — میزبان پنجره را دقیقاً همین می‌کند. */
  window.__ghSizeBox = function () {
    try { var b = C.sizePx(); return { w: b, h: Math.round(b * 0.56) }; }
    catch (e) { return null; }
  };

  window.__ghVisualBox = function () {
    try {
      var b = document.getElementById("frame").getBoundingClientRect();
      return { left: b.left, top: b.top, right: b.right, bottom: b.bottom };
    } catch (e) { return null; }
  };
  var C = window.CY, cfg = C.cfg;
  var $ = function (id) { return document.getElementById(id); };
  (function fonts() {
    try {
      var t = (window.__GH && window.__GH.token) || "";
      if (!t) return;
      var st = document.createElement("style");
      st.textContent =
        '@font-face{font-family:Vazirmatn;src:url("/m/font/regular.ttf?t=' + encodeURIComponent(t) + '") format("truetype");font-weight:400;font-display:swap}' +
        '@font-face{font-family:Vazirmatn;src:url("/m/font/medium.ttf?t=' + encodeURIComponent(t) + '") format("truetype");font-weight:500 600;font-display:swap}';
      document.head.appendChild(st);
    } catch (e) { }
  })();
  var lastKey = "", lastSec = -1, colonOn = true, glitchTimer = null, lastSnap = "";
  function pad(n) { return (n < 10 ? "0" : "") + n; }
  function faDate(d) { try { return new Intl.DateTimeFormat("fa-IR-u-ca-persian", { day: "numeric", month: "long" }).format(d); } catch (e) { return ""; } }
  function faWd(d) { try { return new Intl.DateTimeFormat("fa-IR", { weekday: "long" }).format(d); } catch (e) { return ""; } }
  function applyVars(p) {
    var r = document.documentElement.style;
    r.setProperty("--rad", p.rad + "px");
    r.setProperty("--bg", p.bg);
    r.setProperty("--acc", p.acc);
    r.setProperty("--accGlow", p.accGlow);
    r.setProperty("--accFaint", p.accFaint);
    r.setProperty("--edge", p.edge);
    r.setProperty("--fg2", p.fg2);
    r.setProperty("--fg3", p.fg3);
    r.setProperty("--bgFull", p.bgFull);      /* رنگِ کاملِ پس‌زمینه */
    r.setProperty("--alpha", p.alpha);        /* شفافیت فقط روی لایهٔ پس‌زمینه */
    r.setProperty("--accLine", p.accLine);
  }

  /* افکتِ «کهنه و خراب» + حالتِ سه‌بعدی */
  function applyFx() {
    var fx = parseInt(cfg.fx, 10); if (isNaN(fx)) fx = 2;
    document.body.className = "fx" + fx;
    try {
      GrungeBg.setColors(C.palette());
      GrungeBg.setMode(fx);
      GrungeBg.setTilt(fx > 0 && parseInt(cfg.tilt3d, 10) === 1);
    } catch (e) { }
  }
  function paint() {
    var now = new Date(), h = now.getHours(), m = now.getMinutes(), s = now.getSeconds(), ampm = "";
    if (!cfg.h24) { ampm = h < 12 ? "AM" : "PM"; h = h % 12; if (h === 0) h = 12; }
    $("hh").textContent = pad(h);
    $("mm").textContent = pad(m);
    $("ss").textContent = cfg.secs ? ":" + pad(s) : "";
    $("mode").textContent = cfg.h24 ? "24H" : "12H " + ampm;
    var dl = $("dateLine");
    if (dl) dl.textContent = cfg.date ? (faWd(now) + "  " + faDate(now)) : "";
    if (s !== lastSec) { lastSec = s; colonOn = !colonOn; $("colon").className = colonOn ? "" : "blink"; }
  }
  function render() {
    var p = C.palette(), f = $("frame"), pct = cfg.pct / 100;
    applyVars(p);
    f.style.width = Math.round(p.size * pct) + "px";
    f.style.height = Math.round(p.size * 0.56 * pct) + "px";
    var big = Math.round(46 * pct) + "px";
    $("hh").style.fontSize = big; $("mm").style.fontSize = big; $("colon").style.fontSize = big;
    $("ss").style.fontSize = Math.round(18 * pct) + "px";
    applyFx();
    paint();
    try { if (window.__ghPlaceBar) window.__ghPlaceBar(); } catch (e) { }
  }
  function tick() {
    try { if (C.key() !== lastKey) { lastKey = C.key(); C.load(); render(); } } catch (e) { }
    paint();
  }
  function scheduleGlitch() {
    if (glitchTimer) clearTimeout(glitchTimer);
    var wait = 9000 + Math.floor(Math.random() * 6000);
    glitchTimer = setTimeout(function () {
      try { var tr = $("timeRow"); tr.className = "glitch"; setTimeout(function () { tr.className = ""; }, 190); } catch (e) { }
      scheduleGlitch();
    }, wait);
  }
  /* صفحه دقیقاً به اندازهٔ کارتِ پایه قفل می‌شود؛ وگرنه گزارشِ اندازه به
     «همان اندازه‌ای که میزبان داده» برمی‌گردد و پنجره مرحله‌به‌مرحله باد می‌کند
     (ساعت ۲۰۰px شد پنجرهٔ ۳۴۳px و دکمه‌ها ۱۴۰px دور افتادند). */
  function sizePageToCard() {
    try {
      var b = C.sizePx();
      var hh = Math.round(b * 0.56);
      var de = document.documentElement, bd = document.body;
      de.style.width = b + "px"; de.style.height = hh + "px";
      if (bd) { bd.style.width = b + "px"; bd.style.height = hh + "px"; }
    } catch (e) { }
  }

  function boot() {
    C.load(); sizePageToCard(); lastKey = C.key();
    try { C.load(); lastSnap = C.key(); } catch (e) { }
    try { GrungeBg.init($("bgc")); } catch (e) { }
    render();
    setInterval(tick, 500);
    /* تغییرِ ستینگ از پنجرهٔ تنظیمات، تا یک ثانیه بعد روی خودِ گجت می‌نشیند */
    /* فقط کلیدهای خودمان؛ settings.all هاست را می‌کشت */
    setInterval(function () {
      try {
        if (document.hidden) return;
        C.load();
        var s = C.key();
        if (s !== lastSnap) { lastSnap = s; lastKey = s; render(); }
      } catch (e) { }
    }, 1000);
    scheduleGlitch();
    window.addEventListener("focus", function () { try { C.load(); render(); } catch (e) { } });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot); else boot();
})();
