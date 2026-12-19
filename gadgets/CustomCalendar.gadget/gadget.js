/* Gregorian calendar — NiHUB web gadget (in-process, no reminders).
   Square card + month panel below, English/LTR, same look as the Persian one. */
(function () {
  "use strict";
  window.__ghOwnOpacity = true;   /* شفافیت را خودمان روی کارت اعمال می‌کنیم */

  var CC = window.CC, Cal = window.Cal, cfg = window.CC.cfg;
  var $ = function (id) { return document.getElementById(id); };

  var calOpen = false;
  var vy = 0, vm = 0;
  var today = null, lastKey = "";

  /* فونتِ بسته‌بندی‌شدهٔ NiHUB (مسیر توکن‌دار است، پس اینجا ساخته می‌شود). */
  (function fonts() {
    try {
      var t = (window.__GH && window.__GH.token) || "";
      if (!t) return;
      var st = document.createElement("style");
      st.textContent =
        '@font-face{font-family:Vazirmatn;src:url("/m/font/regular.ttf?t=' + encodeURIComponent(t) + '") format("truetype");font-weight:400;font-display:swap}' +
        '@font-face{font-family:Vazirmatn;src:url("/m/font/medium.ttf?t=' + encodeURIComponent(t) + '") format("truetype");font-weight:500 600;font-display:swap}' +
        '@font-face{font-family:Vazirmatn;src:url("/m/font/bold.ttf?t=' + encodeURIComponent(t) + '") format("truetype");font-weight:700 900;font-display:swap}';
      document.head.appendChild(st);
    } catch (e) { }
  })();

  function applyVars(p) {
    var r = document.documentElement.style;
    r.setProperty("--rad", p.rad + "px");
    r.setProperty("--bg", p.bg);
    r.setProperty("--panel", p.panel);
    r.setProperty("--fg", p.fg);
    r.setProperty("--fg2", p.fg2);
    r.setProperty("--fg3", p.fg3);
    r.setProperty("--acc", p.acc);
    r.setProperty("--acc2", p.acc2);
    r.setProperty("--hover", p.hover);
    document.body.style.fontFamily = '"Vazirmatn","Segoe UI",Tahoma,sans-serif';
    document.documentElement.dir = "ltr";
  }

  function renderCard() {
    var p = CC.palette(), sz = p.size;
    applyVars(p);
    var card = $("card");
    card.style.width = sz + "px";
    card.style.height = sz + "px";

    $("wd").textContent = Cal.WDF[today.wd];
    $("day").textContent = Cal.num(today.d);
    $("my").textContent = Cal.MN[today.m - 1] + " " + Cal.num(today.y);

    var fs = Math.round(sz * 0.102), fb = Math.round(sz * 0.30);
    var wd = $("wd"), day = $("day"), my = $("my"), bar = $("bar");
    wd.style.fontSize = fs + "px";   wd.style.top = (sz * 0.20) + "px";
    day.style.fontSize = fb + "px";  day.style.top = (sz * 0.47) + "px";
    my.style.fontSize = fs + "px";   my.style.top = (sz * 0.78) + "px";
    bar.style.width = Math.round(sz * 0.30) + "px";
    bar.style.top = (sz * 0.62) + "px";
    wd.style.transform = day.style.transform = my.style.transform = "translateY(-50%)";
  }

  function renderCal() {
    var p = CC.palette(), sz = p.size;
    var cal = $("cal");
    cal.style.width = sz + "px";
    cal.style.borderRadius = p.rad + "px";
    $("cTitle").textContent = Cal.MN[vm - 1] + " " + Cal.num(vy);

    var order = Cal.weekOrder(cfg.ws);
    var wk = $("cWeek");
    wk.innerHTML = "";
    for (var i = 0; i < 7; i++) {
      var s = document.createElement("span");
      s.textContent = Cal.WDS[order[i]];
      if (order[i] === 5) s.className = "we";       /* جمعه */
      wk.appendChild(s);
    }

    var off = Cal.colOf(vy, vm, 1, cfg.ws);
    var len = Cal.monthLen(vy, vm);
    var rows = Math.ceil((off + len) / 7);
    var cw = (sz - 20) / 7;

    /* روزِ آغازِ شبکه: ممکن است مالِ ماهِ قبل باشد (خانه‌های کم‌رنگ) */
    var start = new Date(vy, vm - 1, 1 - off);

    var grid = $("cGrid");
    grid.innerHTML = "";
    for (var cell = 0; cell < rows * 7; cell++) {
      var dt = new Date(start.getFullYear(), start.getMonth(), start.getDate() + cell);
      var el = document.createElement("div");
      el.className = "cell";
      el.style.flex = "0 0 " + cw.toFixed(2) + "px";
      if (dt.getMonth() + 1 !== vm) el.className += " dim";
      if (dt.getDay() === 0 || dt.getDay() === 6) el.className += " we";  /* weekend */

      var dd = document.createElement("span");
      dd.className = "d";
      dd.style.width = (cw - 4) + "px";
      dd.textContent = Cal.num(dt.getDate());
      if (dt.getFullYear() === today.y && dt.getMonth() + 1 === today.m && dt.getDate() === today.d) {
        el.className += " today";
        dd.style.background = p.acc;
        dd.style.color = "#fff";
        dd.style.fontWeight = "700";
      }
      el.appendChild(dd);
      grid.appendChild(el);
    }
    syncWindow();
  }

  function syncWindow() {
    var sz = CC.sizePx(), cal = $("cal"), h = sz;
    if (calOpen) { cal.classList.add("open"); h = sz + 8 + cal.offsetHeight; }
    else { cal.classList.remove("open"); }
    $("wrap").style.width = sz + "px";
    $("wrap").style.height = h + "px";
    document.body.style.width = sz + "px";
    document.body.style.height = h + "px";
    /* گارد ضد مسمومیت: جعبهٔ واقعی یک‌بار در استور بنشیند تا کفِ
       60x40ِ میزبان هرگز مبنا نشود (bw/bh = 0 مشکل را حل نمی‌کرد). */
    if (!window.__ghBaseSent) {
      window.__ghBaseSent = 1;
      try { if (window.__ghRpc) window.__ghRpc("mgr.base", [sz, h]); } catch (e) { }
    }
    /* شیمِ میزبان فقط با رویداد resize دوباره اندازه می‌گیرد؛ بدون این،
       باز/بستنِ پنل پنجره را بزرگ/کوچک نمی‌کرد و پنل بریده می‌ماند. */
    try { window.dispatchEvent(new Event("resize")); } catch (e) { }
  }

  function renderAll() {
    renderCard();
    if (calOpen) renderCal(); else syncWindow();
  }

  function tick() {
    var t = Cal.today();
    var key = t.y + "/" + t.m + "/" + t.d;
    if (key !== lastKey) { lastKey = key; today = t; renderAll(); }
  }

  function toggle() {
    calOpen = !calOpen;
    if (calOpen) { vy = today.y; vm = today.m; renderCal(); }
    else { $("cal").classList.remove("open"); syncWindow(); }
  }

  function nav(dir) {
    vm += dir;
    if (vm > 12) { vm = 1; vy++; }
    if (vm < 1) { vm = 12; vy--; }
    renderCal();
  }

  function init() {
    if (!$("card")) return;              /* در صفحهٔ ستینگ اجرا نشود */
    CC.load();
    today = Cal.today();
    lastKey = today.y + "/" + today.m + "/" + today.d;
    vy = today.y; vm = today.m;
    renderAll();

    $("card").onclick = toggle;
    $("cPrev").onclick = function (e) { e.stopPropagation(); nav(1); };
    $("cNext").onclick = function (e) { e.stopPropagation(); nav(-1); };
    $("cToday").onclick = function (e) {
      e.stopPropagation(); vy = today.y; vm = today.m; renderCal();
    };

    window.addEventListener("resize", syncWindow);
    setInterval(tick, 20000);
    /* ستینگ ممکن است زنده عوض شود؛ هر ۲ ثانیه مقادیر را می‌خوانیم. */
    setInterval(function () {
      var before = CC.key();
      CC.load();
      if (before !== CC.key()) renderAll();
    }, 2000);
  }

  if (document.readyState === "complete" || document.readyState === "interactive") setTimeout(init, 0);
  else window.addEventListener("DOMContentLoaded", init);
})();
