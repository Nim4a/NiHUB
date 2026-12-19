/* Display Off — NiHUB web gadget. Click the button to turn the display off,
   or pick a timer; the ring shows the remaining time. No external process. */
(function () {
  "use strict";
  window.__ghOwnOpacity = true;   /* شفافیت را خودمان روی کارت اعمال می‌کنیم */

  var D = window.DOFF, $ = function (id) { return document.getElementById(id); };
  var lastKey = "", lastH = 0;
  var endsAt = 0, timerId = 0, totalMs = 0, DASH = 207.3;

  /* فونت بسته‌بندی‌شدهٔ NiHUB (توکن در مسیر همین صفحه است) */
  (function fonts() {
    try {
      var tok = (location.pathname.split("/")[2] || "");
      var face = function (w, f) {
        return "@font-face{font-family:Vazirmatn;font-style:normal;font-weight:" + w +
          ";src:url('/m/font/" + f + "?t=" + encodeURIComponent(tok) + "') format('truetype');font-display:swap}";
      };
      var st = document.createElement("style");
      st.textContent = face(400, "regular.ttf") + face(600, "medium.ttf") + face(700, "bold.ttf");
      document.head.appendChild(st);
    } catch (e) { }
  })();

  function rpc(fn, args) {
    try { return window.__ghRpc ? window.__ghRpc(fn, args || []) : null; }
    catch (e) { return null; }
  }

  function apply(p) {
    var r = document.documentElement.style;
    r.setProperty("--rad", p.rad + "px");
    r.setProperty("--bg", p.bg);
    r.setProperty("--fg", p.fg);
    r.setProperty("--fg2", p.fg2);
    r.setProperty("--fg3", p.fg3);
    r.setProperty("--acc", p.acc);
    r.setProperty("--accSoft", p.accSoft);
    r.setProperty("--soft", p.soft);
    r.setProperty("--hover", p.hover);
    document.body.style.background = "transparent";
  }

  function mmss(ms) {
    var s = Math.max(0, Math.round(ms / 1000));
    var m = Math.floor(s / 60);
    var r = s % 60;
    return (m < 10 ? "0" : "") + m + ":" + (r < 10 ? "0" : "") + r;
  }

  function paint() {
    var card = $("card"), timing = endsAt > 0;
    card.className = timing ? "timing" : "";
    if (timing) {
      var left = endsAt - Date.now();
      if (left < 0) left = 0;
      $("ttl").textContent = "Display off";
      $("sub").textContent = "off in " + mmss(left);
      var frac = totalMs > 0 ? left / totalMs : 0;
      $("rfg").style.strokeDashoffset = (DASH * (1 - frac)).toFixed(1);
    } else {
      $("ttl").textContent = "Display off";
      $("sub").textContent = "click to turn off";
      $("rfg").style.strokeDashoffset = DASH;
    }
    /* فقط چیپ‌های پیش‌فرض بازنویسی می‌شوند؛ دکمهٔ ✕ گرهٔ خودش است و نباید
       هر ۵۰۰ms از نو ساخته شود (وگرنه کلیک رویش به گرهٔ جایگزین می‌خورد). */
    var chips = document.querySelectorAll(".chip[data-min]");
    for (var i = 0; i < chips.length; i++) {
      var c = chips[i];
      c.className = "chip";
      if (timing && String(c.getAttribute("data-min")) === String(totalMs / 60000)) c.className = "chip on";
    }
    var x = document.querySelector(".chip.cancel");
    if (timing) {
      if (!x) {
        var b = document.createElement("button");
        b.className = "chip cancel";
        b.textContent = "✕";
        b.title = "Cancel the timer";
        b.setAttribute("type", "button");
        b.onclick = function (e) { e.stopPropagation(); e.preventDefault(); stop(); return false; };
        $("chips").insertBefore(b, $("chips").firstChild);
      }
    } else if (x) {
      x.parentNode.removeChild(x);
    }
    syncSize();
  }

  function syncSize() {
    var card = $("card"), wrap = $("wrap"), h = Math.ceil(card.getBoundingClientRect().height);
    if (!h || h < 24) h = D.BASE;
    wrap.style.width = D.BASE + "px";
    wrap.style.height = h + "px";
    document.body.style.width = D.BASE + "px";
    document.body.style.height = h + "px";
    card.style.width = D.BASE + "px";
    /* گارد ضد مسمومیت: جعبهٔ واقعی را یک‌بار به استور بچسبان تا مبنای
       60x40ِ کفِ میزبان هیچ‌وقت به‌عنوان اندازهٔ واقعی ثبت نشود. */
    if (!window.__ghBaseSent) {
      window.__ghBaseSent = 1;
      rpc("mgr.base", [D.BASE, h]);
    }
    if (h !== lastH) {
      lastH = h;
      try { window.dispatchEvent(new Event("resize")); } catch (e) { }
    }
  }

  function off() {
    stop();
    /* بازخوردِ دیداری: کلید یک لحظه پررنگ می‌شود */
    var p = $("power");
    p.style.background = "var(--accSoft)";
    setTimeout(function () { p.style.background = ""; }, 220);
    rpc("display.off", []);
  }

  function tick() {
    if (endsAt > 0 && Date.now() >= endsAt) { off(); return; }
    paint();
  }

  function start(min) {
    totalMs = min * 60000;
    endsAt = Date.now() + totalMs;
    if (timerId) clearInterval(timerId);
    timerId = setInterval(tick, 1500);
    paint();
  }

  function stop() {
    endsAt = 0;
    totalMs = 0;
    if (timerId) { clearInterval(timerId); timerId = 0; }
    paint();
  }

  function init() {
    if (!$("card")) return;
    D.load();
    apply(D.palette());
    paint();

    $("power").onclick = function (e) { e.stopPropagation(); off(); };
    var chips = document.querySelectorAll(".chip[data-min]");
    for (var i = 0; i < chips.length; i++) {
      chips[i].onclick = function (e) {
        e.stopPropagation();
        var m = parseInt(this.getAttribute("data-min"), 10) || 5;
        if (endsAt > 0 && String(m) === String(totalMs / 60000)) stop(); else start(m);
      };
    }

    window.addEventListener("resize", syncSize);
    /* ستینگ زنده: هر ۲ ثانیه مقادیر را می‌خوانیم */
    setInterval(function () {
      if (document.hidden) return;
      var before = D.key();
      D.load();
      if (before !== D.key()) { apply(D.palette()); paint(); }
    }, 2000);
  }

  if (document.readyState === "complete" || document.readyState === "interactive") setTimeout(init, 0);
  else window.addEventListener("DOMContentLoaded", init);
})();
