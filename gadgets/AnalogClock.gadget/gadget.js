/* Analog clock — white dial, navy sword hands, no sub-dials (IWC-style face).
   Everything is one SVG; the second hand sweeps at 8 Hz unless the user asks
   for a 1-second step (or the OS asks for reduced motion). */
(function () {
  "use strict";

  var C = window.CLK, $ = function (id) { return document.getElementById(id); };
  var CEN = 85;
  var lastKey = "", lastS = -1, turns = 0, timer = 0, stepMode = false;

  /* فونتِ بسته‌بندی‌شدهٔ NiHUB برای اعداد (مسیر توکن‌دار است) */
  (function fonts() {
    try {
      var tok = (location.pathname.split("/")[2] || "");
      var face = function (w, f) {
        return "@font-face{font-family:Vazirmatn;font-style:normal;font-weight:" + w +
          ";src:url('/m/font/" + f + "?t=" + encodeURIComponent(tok) + "') format('truetype');font-display:swap}";
      };
      var st = document.createElement("style");
      st.textContent = face(400, "regular.ttf") + face(700, "bold.ttf");
      document.head.appendChild(st);
    } catch (e) { }
  })();

  function hex2rgb(h) {
    h = String(h || "#000").replace("#", "");
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    return [parseInt(h.substr(0, 2), 16) || 0, parseInt(h.substr(2, 2), 16) || 0, parseInt(h.substr(4, 2), 16) || 0];
  }
  function mix(hex, to, amt) {
    var a = hex2rgb(hex), b = hex2rgb(to), o = "#";
    for (var i = 0; i < 3; i++) {
      var v = Math.round(a[i] + (b[i] - a[i]) * amt);
      o += ("0" + Math.max(0, Math.min(255, v)).toString(16)).slice(-2);
    }
    return o;
  }
  function lighten(h, a) { return mix(h, "#ffffff", a); }
  function darken(h, a) { return mix(h, "#000000", a); }

  function pt(r, deg) {
    var rad = (deg - 90) * Math.PI / 180;
    return [CEN + r * Math.cos(rad), CEN + r * Math.sin(rad)];
  }

  /* ── تیک‌ها و اعداد ─────────────────────────────────────────────────── */
  function buildMarks() {
    var tr = $("track"), nu = $("nums");
    tr.innerHTML = ""; nu.innerHTML = "";
    var NS = "http://www.w3.org/2000/svg";
    for (var i = 0; i < 60; i++) {
      var five = (i % 5 === 0);
      var r1 = five ? 65.6 : 69.4, r2 = 73.5;
      var p1 = pt(r1, i * 6), p2 = pt(r2, i * 6);
      var ln = document.createElementNS(NS, "line");
      ln.setAttribute("x1", p1[0].toFixed(2)); ln.setAttribute("y1", p1[1].toFixed(2));
      ln.setAttribute("x2", p2[0].toFixed(2)); ln.setAttribute("y2", p2[1].toFixed(2));
      ln.setAttribute("stroke-width", five ? "1.9" : "0.9");
      ln.setAttribute("stroke-linecap", "butt");
      ln.setAttribute("class", five ? "t5" : "t1");
      tr.appendChild(ln);
      if (five) {
        var mid = pt(61.5, i * 6);
        var tx = document.createElementNS(NS, "text");
        tx.setAttribute("x", mid[0].toFixed(2)); tx.setAttribute("y", mid[1].toFixed(2));
        tx.setAttribute("class", "mini"); tx.setAttribute("font-size", "7");
        tx.setAttribute("text-anchor", "middle"); tx.setAttribute("dominant-baseline", "central");
        /* ایندکسِ تیک همان دقیقه است (i=5 ⇒ «۵»)، نه i*5 — با آن ضرب،
           برچسب‌ها ۲۵،۵۰،۷۵… درمی‌آمدند. */
        tx.textContent = (i === 0 ? "60" : "" + i);
        nu.appendChild(tx);
      }
    }
    for (var h = 1; h <= 12; h++) {
      var p = pt(46.5, h * 30);
      var t = document.createElementNS(NS, "text");
      t.setAttribute("x", p[0].toFixed(2)); t.setAttribute("y", p[1].toFixed(2));
      t.setAttribute("class", "num"); t.setAttribute("font-size", "15");
      t.setAttribute("text-anchor", "middle"); t.setAttribute("dominant-baseline", "central");
      t.textContent = "" + h;
      nu.appendChild(t);
    }
  }

  /* ── رنگ‌ها ─────────────────────────────────────────────────────────── */
  function apply() {
    var p = C.palette();
    $("faceS1").setAttribute("stop-color", lighten(p.face, 0.55));
    $("faceS2").setAttribute("stop-color", p.face);
    $("faceS3").setAttribute("stop-color", darken(p.face, p.dark ? 0.05 : 0.09));
    $("caseS1").setAttribute("stop-color", lighten(p.kase, 0.75));
    $("caseS2").setAttribute("stop-color", p.kase);
    $("caseS3").setAttribute("stop-color", lighten(p.kase, 0.55));
    $("caseS4").setAttribute("stop-color", darken(p.kase, 0.35));
    $("bezelEdge").setAttribute("stroke", lighten(p.kase, 0.65));
    $("bezelInner").setAttribute("stroke", p.kaseEdge);
    $("glossS1").setAttribute("stop-color", p.gloss);
    $("handS1").setAttribute("stop-color", lighten(p.hands, 0.34));
    $("handS2").setAttribute("stop-color", p.hands);
    $("handS3").setAttribute("stop-color", darken(p.hands, 0.22));

    var tr = $("track").children, nu = $("nums").children;
    for (var i = 0; i < tr.length; i++) {
      tr[i].setAttribute("stroke", tr[i].getAttribute("class") === "t5" ? p.tick5 : p.tick);
    }
    for (var j = 0; j < nu.length; j++) {
      var cls = nu[j].getAttribute("class");
      nu[j].setAttribute("fill", cls === "num" ? p.num : p.mini);
      nu[j].setAttribute("font-weight", cls === "num" ? "700" : "500");
      nu[j].setAttribute("font-family", "Vazirmatn, 'Segoe UI', Tahoma, sans-serif");
    }
    /* شکلِ عقربه‌ها: شمشیری با پایهٔ پهن و نوکِ تیز (مثل ساعت مرجع). */
    $("pH").setAttribute("d", "M85,52.5 L88.3,63 L88.3,96 L81.7,96 L81.7,63 Z");
    $("pM").setAttribute("d", "M85,34 L87.5,45 L87.5,97 L82.5,97 L82.5,45 Z");
    $("pH").setAttribute("fill", "url(#handG)");
    $("pM").setAttribute("fill", "url(#handG)");
    $("lS").setAttribute("stroke", p.hands);
    $("lS").setAttribute("stroke-width", "1.15");
    $("lS").setAttribute("stroke-linecap", "round");
    $("cS").setAttribute("fill", p.hands);
    $("pin").setAttribute("fill", p.hands);
    $("pinDot").setAttribute("fill", p.dark ? "rgba(255,255,255,.7)" : "rgba(255,255,255,.8)");
    $("shadow").setAttribute("fill", p.dark ? "rgba(0,0,0,.45)" : "rgba(15,23,42,.20)");
  }

  /* ── چرخشِ عقربه‌ها ─────────────────────────────────────────────────── */
  function setRot(el, deg) {
    el.style.transform = "rotate(" + deg.toFixed(3) + "deg)";
  }

  function tick() {
    var d = new Date();
    var s = d.getSeconds(), m = d.getMinutes(), h = d.getHours() % 12;
    var frac = stepMode ? 0 : d.getMilliseconds() / 1000;
    if (lastS >= 0 && s < lastS) turns += 60;      /* جلوگیری از پرشِ برگشتی در راس دقیقه */
    lastS = s;
    var sec = (turns + s + frac) * 6;
    setRot($("handS"), sec);
    setRot($("handM"), (m + s / 60) * 6);
    setRot($("handH"), (h + m / 60 + s / 3600) * 30);
  }

  function syncSize() {
    var w = $("wrap");
    w.style.width = C.BASE + "px";
    w.style.height = C.BASE + "px";
    document.body.style.width = C.BASE + "px";
    document.body.style.height = C.BASE + "px";
  }

  function restart() {
    if (timer) { clearInterval(timer); timer = 0; }
    var reduce = false;
    try { reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches; } catch (e) { }
    stepMode = reduce || !C.cfg.sweep;
    document.body.className = stepMode ? "nosweep" : "";
    var hidden = document.hidden;
    var every = stepMode ? 1000 : (hidden ? 1000 : 125);   /* پنجرهٔ مخفی = بیکار */
    timer = setInterval(tick, every);
    tick();
  }

  function init() {
    if (!$("watch")) return;
    C.load();
    buildMarks();
    apply();
    syncSize();
    restart();
    /* ستینگ زنده: هر ۲ ثانیه */
    setInterval(function () {
      var before = C.key();
      C.load();
      if (before !== C.key()) { apply(); restart(); }
    }, 2000);
    document.addEventListener("visibilitychange", restart);
    window.addEventListener("resize", syncSize);
    try { setTimeout(function () { window.dispatchEvent(new Event("resize")); }, 60); } catch (e) { }
  }

  if (document.readyState === "complete" || document.readyState === "interactive") setTimeout(init, 0);
  else window.addEventListener("DOMContentLoaded", init);
})();
