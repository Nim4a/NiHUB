/* تنظیمات NiMonitor — هر تغییر بی‌درنگ در System.Gadget.Settings نوشته می‌شود
   (گجت هر ۱٫۵ ثانیه وضعیت را می‌خواند و خودش را به‌روز می‌کند). «انصراف» را
   میزبان با عکس‌فوریِ قبل از باز شدن دیالوگ برمی‌گرداند. */
(function () {
  "use strict";
  var M = window.MON, $ = function (id) { return document.getElementById(id); };

  /* فونت فارسیِ خوانا: وزیرمتن از خودِ میزبان سرو می‌شود و توکن در مسیرِ خودِ
     همین صفحه است (/g/<token>/<id>/settings.html) — پس نیازی به همراه‌بردن
     فایل فونت نیست. بدون این، Tahoma در اندازه‌های کوچک ناخوانا می‌شود. */
  function injectFont() {
    try {
      var tok = (location.pathname.split("/")[2] || "");
      var face = function (w, file) {
        return "@font-face{font-family:Vazirmatn;font-style:normal;font-weight:" + w +
          ";src:url('/m/font/" + file + "?t=" + encodeURIComponent(tok) + "') format('truetype');font-display:swap}";
      };
      var st = document.createElement("style");
      st.textContent = face(400, "regular.ttf") + face(500, "medium.ttf") + face(700, "bold.ttf");
      document.head.appendChild(st);
    } catch (e) { }
  }

  function paint() {
    document.documentElement.className = (M.cfg.theme === "light") ? "" : "dark";

    var mods = document.querySelectorAll("#mods .row");
    for (var i = 0; i < mods.length; i++) {
      var m = mods[i].getAttribute("data-mod");
      var t = mods[i].querySelector(".tgl");
      t.setAttribute("aria-checked", M.enabled(m) ? "true" : "false");
    }
    var th = document.querySelectorAll("#themes .chip");
    for (var j = 0; j < th.length; j++) {
      th[j].className = "chip" + (th[j].getAttribute("data-theme") === M.cfg.theme ? " on" : "");
    }
    var ac = document.querySelectorAll("#accents .chip");
    for (var k = 0; k < ac.length; k++) {
      ac[k].className = "chip acc" + (ac[k].getAttribute("data-accent") === M.cfg.accent ? " on" : "");
    }
    var dn = document.querySelectorAll("#density .chip");
    for (var d = 0; d < dn.length; d++) {
      dn[d].className = "chip" + (dn[d].getAttribute("data-density") === M.cfg.density ? " on" : "");
    }
    $("interval").value = M.cfg.interval;
    $("percore").setAttribute("aria-checked", M.cfg.percore === "1" ? "true" : "false");
    setTimeout(size, 0);
  }

  /* ارتفاع پنجره = انتهای واقعیِ محتوا + ۱۲ + ۶۴ (نوارهای شیم) */
  function size() {
    var bottom = 0, all = document.querySelectorAll("body *");
    for (var i = 0; i < all.length; i++) {
      var e = all[i];
      if (e.id === "gh-size" || e.id === "gh-okbar" || e.id === "gh-chrome") continue;
      var r = e.getBoundingClientRect();
      if (r.height && r.bottom > bottom) bottom = r.bottom;
    }
    if (document.body.style) document.body.style.minHeight = (bottom + 70) + "px";
  }

  function init() {
    injectFont();
    M.load();
    paint();

    var mods = document.querySelectorAll("#mods .row");
    for (var i = 0; i < mods.length; i++) {
      (function (row) {
        var m = row.getAttribute("data-mod");
        row.querySelector(".tgl").onclick = function () {
          M.set("mod_" + m, M.enabled(m) ? "0" : "1");
          paint();
        };
      })(mods[i]);
    }

    var th = document.querySelectorAll("#themes .chip");
    for (var j = 0; j < th.length; j++) {
      th[j].onclick = function () { M.set("theme", this.getAttribute("data-theme")); paint(); };
    }
    var ac = document.querySelectorAll("#accents .chip");
    for (var k = 0; k < ac.length; k++) {
      ac[k].onclick = function () { M.set("accent", this.getAttribute("data-accent")); paint(); };
    }
    var dn = document.querySelectorAll("#density .chip");
    for (var d = 0; d < dn.length; d++) {
      dn[d].onclick = function () { M.set("density", this.getAttribute("data-density")); paint(); };
    }

    $("interval").onchange = function () { M.set("interval", this.value); };
    $("percore").onclick = function () {
      M.set("percore", M.cfg.percore === "1" ? "0" : "1");
      paint();
    };
  }

  if (document.readyState === "complete" || document.readyState === "interactive") setTimeout(init, 0);
  else window.addEventListener("DOMContentLoaded", init);
})();