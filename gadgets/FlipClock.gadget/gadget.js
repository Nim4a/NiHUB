/* ساعت ورقی — NiHUB web gadget. */
(function () {
  "use strict";
  window.__ghOwnOpacity = true;
  /* جعبهٔ دیداریِ *خودِ کارت* (نه کلِ پنجره) تا نوارِ کنترلِ میزبان روی کارت
     بنشیند، نه روی خالیِ شفافِ اطرافش. */
  /* اندازهٔ واقعیِ کارت (نه کلِ پنجره) — میزبان پنجره را دقیقاً همین می‌کند. */
  window.__ghSizeBox = function () {
    try { var b = C.sizePx(); return { w: b, h: Math.round(b * 0.64) }; }
    catch (e) { return null; }
  };

  window.__ghVisualBox = function () {
    try {
      var b = document.getElementById("clock").getBoundingClientRect();
      return { left: b.left, top: b.top, right: b.right, bottom: b.bottom };
    } catch (e) { return null; }
  };      /* شفافیت را خودمان روی لایهٔ بدنه می‌دهیم */
  var C = window.FC, cfg = C.cfg;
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

  var WINS = [];
  function collect() {
    WINS = [
      [{ el: $("wH1").querySelector(".card") }, { el: $("wH2").querySelector(".card") }],
      [{ el: $("wM1").querySelector(".card") }, { el: $("wM2").querySelector(".card") }]
    ];
  }
  function paintPair(pair, n, animate) {
    var s = (n < 10 ? "0" + n : "" + n);
    FLIP.setDigit(pair[0].el, s.charAt(0), animate);
    FLIP.setDigit(pair[1].el, s.charAt(1), animate);
  }

  var last = "", lastSnap = "", booted = false;

  function applySkin() {
    var p = C.palette(), r = document.documentElement.style;
    r.setProperty("--rad", p.rad + "px");
    r.setProperty("--body1", p.body1); r.setProperty("--body2", p.body2); r.setProperty("--body3", p.body3);
    r.setProperty("--pan1", p.pan1); r.setProperty("--pan2", p.pan2); r.setProperty("--pan3", p.pan3);
    r.setProperty("--tilt", p.tilt);
    r.setProperty("--persp", p.persp);
    r.setProperty("--flapMs", p.flapMs);
    window.FLIP_MS = cfg.flap;
    var st = $("stage"), pct = cfg.pct / 100;
    st.style.width = Math.round(p.size * pct) + "px";
    st.style.height = Math.round(p.size * 0.64 * pct) + "px";
    /* اندازهٔ جسم سه‌بعدی: عرض، ارتفاع، عمق */
    /* ۰.۸۷ = جای خالی برای بیرون‌زدگیِ پرسپکتیو (عمق + رویه) تا جسم داخل
       پنجره بماند و بریده نشود. */
    var FIT = 0.87;
    var bw = Math.round(p.size * pct * FIT), bh = Math.round(p.size * 0.64 * pct * FIT), bd = Math.round(p.size * 0.17 * pct);
    st.style.setProperty("--bw", bw + "px");
    st.style.setProperty("--bh", bh + "px");
    st.style.setProperty("--bd", bd + "px");
    $("box").style.width = bw + "px";
    $("box").style.height = bh + "px";
    document.documentElement.style.setProperty("--opacity", p.alpha);
    $("clock").style.opacity = "";        /* شفافیت فقط روی پس‌زمینه */
    setBg();
    $("brand") && 0;
    var br = document.querySelector(".brand");
    if (br) br.style.visibility = cfg.brand ? "visible" : "hidden";
    var lg = document.getElementById("logo");
    if (lg) { if (cfg.logo) lg.classList.remove("off"); else lg.classList.add("off"); }
  }

  function setBg() {
    /* لایهٔ رنگیِ بدنه جدا نگه داشته می‌شود تا شفافیت متن را تار نکند */
    var cl = $("clock");
    cl.style.setProperty("--bodyAlpha", C.opAlpha().toFixed(3));
    cl.style.background = "linear-gradient(178deg, " + hexA(C.palette().body1, C.opAlpha()) + " 0%, " +
      hexA(C.palette().body2, C.opAlpha()) + " 42%, " + hexA(C.palette().body3, C.opAlpha()) + " 100%)";
  }
  function hexA(h, a) {
    var x = String(h).replace("#", "");
    if (x.length === 3) x = x[0] + x[0] + x[1] + x[1] + x[2] + x[2];
    return "rgba(" + parseInt(x.substr(0, 2), 16) + "," + parseInt(x.substr(2, 2), 16) + "," +
      parseInt(x.substr(4, 2), 16) + "," + a.toFixed(3) + ")";
  }

  function tick() {
    var n = new Date();
    var h = n.getHours(), m = n.getMinutes(), s = n.getSeconds();
    var pm = h >= 12;
    if (!cfg.h24) { h = h % 12; if (h === 0) h = 12; }
    var stamp = h + ":" + m;
    if (stamp !== last) {
      paintPair(WINS[0], h, booted);
      paintPair(WINS[1], m, booted);
      last = stamp;
      booted = true;
    }
    var am = document.getElementById("mkAM"), pmm = document.getElementById("mkPM");
    var on = cfg.lamp ? "" : "on";
    if (cfg.lamp) { am.className = pm ? "" : "on"; pmm.className = pm ? "on" : ""; }
    else { am.className = on; pmm.className = on; }
    $("secs").textContent = cfg.secs ? "·" + (s < 10 ? "0" + s : s) : "";
  }

  function render() {
    applySkin();
    last = ""; tick();
    try { if (window.__ghPlaceBar) window.__ghPlaceBar(); } catch (e) { }
  }

  /* صفحه دقیقاً به اندازهٔ کارتِ پایه قفل می‌شود؛ وگرنه گزارشِ اندازه به
     «همان اندازه‌ای که میزبان داده» برمی‌گردد و پنجره مرحله‌به‌مرحله باد می‌کند
     (ساعت ۲۰۰px شد پنجرهٔ ۳۴۳px و دکمه‌ها ۱۴۰px دور افتادند). */
  function sizePageToCard() {
    try {
      var b = C.sizePx();
      var hh = Math.round(b * 0.64);
      var de = document.documentElement, bd = document.body;
      de.style.width = b + "px"; de.style.height = hh + "px";
      if (bd) { bd.style.width = b + "px"; bd.style.height = hh + "px"; }
    } catch (e) { }
  }

  function boot() {
    C.load();
    sizePageToCard();
    collect();
    try { lastSnap = C.snapshot(); } catch (e) { }
    render();
    setInterval(tick, 250);
    setInterval(function () {
      try {
        var s = C.snapshot();
        if (s && s !== lastSnap) { lastSnap = s; C.load(); render(); }
      } catch (e) { }
    }, 1000);
    window.addEventListener("focus", function () { try { C.load(); render(); } catch (e) { } });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot); else boot();
})();
