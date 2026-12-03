/* ساعت دیجیتال سایبرپانک — NiHUB web gadget. */
(function () {
  "use strict";
  window.__ghOwnOpacity = true;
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
  var lastKey = "", lastSec = -1, colonOn = true, glitchTimer = null;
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
    $("ss").style.fontSize = Math.round(17 * pct) + "px";
    paint();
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
  function boot() {
    C.load(); lastKey = C.key(); render();
    setInterval(tick, 500);
    scheduleGlitch();
    window.addEventListener("focus", function () { try { C.load(); render(); } catch (e) { } });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot); else boot();
})();
