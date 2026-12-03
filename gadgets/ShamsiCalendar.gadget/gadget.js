/* تقویم شمسی — گجت وب هاب (بدون پروسهٔ جدا، داخل همان برنامهٔ مادر).
   ظاهر مانند ویجت Rust قبلی: کارت مربع + پنل ماه در ادامهٔ همان کادر.
   cfg.js باید قبل از این فایل بار شده باشد (SC). */
(function () {
  "use strict";
  window.__ghOwnOpacity = true;   /* شفافیت را خودمان روی کارت اعمال می‌کنیم */

  var SC = window.SC, J = window.Jalali, cfg = window.SC.cfg, REM = window.REM;
  var $ = function (id) { return document.getElementById(id); };

  var calOpen = false;
  var cy = 0, cm = 0;      // ماهِ نمایش‌داده‌شده در پنل
  var today = null;
  var lastKey = "";

  function nowJ() {
    var d = new Date();
    var j = J.toJalaali(d.getFullYear(), d.getMonth() + 1, d.getDate());
    return { jy: j.jy, jm: j.jm, jd: j.jd, wd: J.weekdayJ(d.getFullYear(), d.getMonth() + 1, d.getDate()) };
  }

  function applyVars(p) {
    var r = document.documentElement.style;
    r.setProperty("--rad", p.rad + "px");
    r.setProperty("--bg", p.bg);
    r.setProperty("--panel", p.panel);
    r.setProperty("--fg", p.fg);
    r.setProperty("--fg2", p.fg2);
    r.setProperty("--fg3", p.fg3);
    r.setProperty("--acc", p.acc);
    r.setProperty("--hover", p.hover);
  }

  function renderCard() {
    var p = SC.palette(), sz = p.size;
    applyVars(p);
    var card = $("card");
    card.style.width = sz + "px";
    card.style.height = sz + "px";

    var wd = $("wd"), day = $("day"), my = $("my"), bar = $("bar");
    wd.textContent = J.WEEK_FULL[today.wd];
    day.textContent = J.fa(today.jd);
    my.textContent = J.MONTHS[today.jm - 1] + " " + J.fa(today.jy);

    var fs = Math.round(sz * 0.102), fb = Math.round(sz * 0.30);
    /* نشانگرِ شمارنده در گوشهٔ گردِ کارت: هرچه radius بزرگ‌تر، نشانگر باید
       تودرتر بنشیند وگرنه کمانِ گوشه می‌بُردش. o = فاصله از لبهٔ کارت. */
    var bd = $("bcount");
    if (bd) {
      var o = Math.max(10, Math.round(p.rad * 0.3) + 2);
      var bo = Math.max(0, o - 8);          /* جعبهٔ زنگ از ۸px شروع می‌شود */
      if (bd.style.right !== bo + "px") { bd.style.right = bo + "px"; bd.style.top = bo + "px"; }
    }
    wd.style.fontSize = fs + "px";   wd.style.top = (sz * 0.20) + "px";
    day.style.fontSize = fb + "px";  day.style.top = (sz * 0.47) + "px";
    my.style.fontSize = fs + "px";   my.style.top = (sz * 0.78) + "px";
    bar.style.width = Math.round(sz * 0.30) + "px";
    bar.style.top = (sz * 0.62) + "px";
    wd.style.transform = day.style.transform = my.style.transform = "translateY(-50%)";
  }

  function rowsOf(jy, jm) {
    var g = J.toGregorian(jy, jm, 1);
    var off = J.weekdayJ(g.gy, g.gm, g.gd);
    var len = J.monthLen(jy, jm);
    return { off: off, len: len, rows: Math.ceil((off + len) / 7) };
  }

  function renderCal() {
    var p = SC.palette(), sz = p.size;
    var cal = $("cal");
    cal.style.width = sz + "px";
    cal.style.borderRadius = p.rad + "px";
    $("cTitle").textContent = J.MONTHS[cm - 1] + " " + J.fa(cy);

    var info = rowsOf(cy, cm);
    var cw = (sz - 16) / 7;

    var wk = $("cWeek");
    wk.innerHTML = "";
    for (var i = 0; i < 7; i++) {
      var s = document.createElement("span");
      s.textContent = J.WEEK_SHORT[i];
      wk.appendChild(s);
    }

    var grid = $("cGrid");
    grid.innerHTML = "";
    for (var cell = 0; cell < info.rows * 7; cell++) {
      var dnum = cell - info.off + 1;
      var el = document.createElement("div");
      el.className = "cell";
      el.style.flex = "0 0 " + cw.toFixed(2) + "px";
      el.style.height = "34px";
      el.style.lineHeight = "34px";
      if (dnum >= 1 && dnum <= info.len) {
        var dd = document.createElement("span");
        dd.className = "d";
        dd.style.width = (cw - 4) + "px";
        dd.style.height = "30px";
        dd.style.lineHeight = "30px";
        dd.style.borderRadius = "6px";
        dd.style.fontSize = "14px";
        dd.textContent = J.fa(dnum);
        if (cy === today.jy && cm === today.jm && dnum === today.jd) {
          dd.style.background = p.acc;
          dd.style.color = "#fff";
          dd.style.fontWeight = "700";
        }
        el.appendChild(dd);
      }
      grid.appendChild(el);
    }
    syncWindow();
  }

  /* ارتفاع پنجره = کارت (+پنل باز). body با px قفل می‌شود تا اندازهٔ پنجره
     از همین عدد بیاید و باز/بسته شدن پنل، پنجره را درست بزرگ/کوچک کند. */
  function syncWindow() {
    var sz = SC.sizePx(), cal = $("cal"), h = sz;
    if (calOpen) {
      cal.classList.add("open");
      h = sz + 8 + cal.offsetHeight;
    } else {
      cal.classList.remove("open");
    }
    $("wrap").style.width = sz + "px";
    $("wrap").style.height = h + "px";
    document.body.style.width = sz + "px";
    document.body.style.height = h + "px";
    /* شیم فقط با رویداد resize دوباره اندازه می‌گیرد (پنلِ ماه). */
    try { window.dispatchEvent(new Event("resize")); } catch (e) { }
  }

  function renderAll() {
    renderCard();
    if (calOpen) renderCal(); else syncWindow();
  }

  function tick() {
    var t = nowJ(), key = t.jy + "/" + t.jm + "/" + t.jd;
    if (key !== lastKey) { lastKey = key; today = t; renderAll(); }
  }

  function toggle() {
    calOpen = !calOpen;
    if (calOpen) { cy = today.jy; cm = today.jm; renderCal(); }
    else { $("cal").classList.remove("open"); syncWindow(); }
  }

  function nav(dir) {
    cm += dir;
    if (cm > 12) { cm = 1; cy++; }
    if (cm < 1) { cm = 12; cy--; }
    renderCal();
  }

  /* ── یادآور ────────────────────────────────────────────────────────────
     زنگ گوشهٔ کارت: شمارندهٔ پیشِ‌رو + بازکردن پنل هشدار سرِ وقت. بررسی هر ۵
     ثانیه سبک است (یک خواندن تنظیمات) و پنلِ هشدار فقط وقتی باز می‌شود که
     هیچ فلای‌اوت دیگری باز نباشد. */
  function remTick() {
    if (!REM) return;
    var pend = REM.pending();
    var b = $("bell"), c = $("bcount");
    if (b) b.className = "bell" + (pend.length ? " has" : "");
    if (c) c.textContent = pend.length ? J.fa(pend.length) : "";
    var d = REM.due(pend);
    /* پنل هشدار روی هر فلای‌اوتِ باز می‌نشیند: تحویلِ یادآور مهم‌تر از نگه‌داشتن
       پنلِ ثبت است (اگر کاربر وسط تایپ بود، یادآور جایش را می‌گیرد). */
    if (d) {
      REM.markFired(d.id);
      REM.open("alert.html");
    }
  }

  function init() {
    if (!$("card")) return;          /* در صفحهٔ ستینگ اجرا نشود */
    SC.load();
    today = nowJ();
    lastKey = today.jy + "/" + today.jm + "/" + today.jd;
    cy = today.jy; cm = today.jm;
    renderAll();

    $("card").onclick = toggle;
    $("bell").onclick = function (e) {
      if (e) { e.stopPropagation(); e.preventDefault(); }
      REM.open("remind.html");
      return false;
    };
    $("cPrev").onclick = function (e) { e.stopPropagation(); nav(1); };
    $("cNext").onclick = function (e) { e.stopPropagation(); nav(-1); };
    $("cToday").onclick = function (e) {
      e.stopPropagation(); cy = today.jy; cm = today.jm; renderCal();
    };

    window.addEventListener("resize", syncWindow);

    setInterval(tick, 20000);
    remTick();
    setInterval(remTick, 5000);
    /* ستینگ ممکن است زنده عوض شود؛ هر ۲ ثانیه مقادیر را می‌خوانیم. */
    setInterval(function () {
      var before = SC.key();
      SC.load();
      if (before !== SC.key()) renderAll();
    }, 2000);
  }

  if (document.readyState === "complete" || document.readyState === "interactive") setTimeout(init, 0);
  else window.addEventListener("DOMContentLoaded", init);
})();
