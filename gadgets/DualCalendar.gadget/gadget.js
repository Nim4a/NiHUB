/* تقویم دوگانه: شمسی (جلالی) + میلادی. سرِ کارت: روزِ هفتهٔ شمسی و میلادی. */
(function () {
  "use strict";
  var J = window.Jalali, DC = window.DC;
  var GMON = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
  var GDAY = ["Sunday","Monday","Tuesday","Wednesday","Thursday","Friday","Saturday"];
  function $(id) { return document.getElementById(id); }
  var lastKey = "";

  /* مقیاسِ نسبی: طرح برای 242×147 کشیده شده؛ هر پنجره‌ای با همان نسبت بزرگ/کوچک شود */
  /* مقیاسِ نسبی از اندازهٔ پنجره: کارت همیشه جا می‌شود */
  var BASE_W = 242, BASE_H = 147;
  function scale() {
    var s = Math.min((window.innerWidth || BASE_W) / BASE_W, (window.innerHeight || BASE_H) / BASE_H);
    if (!(s > 0.3)) s = 1;
    document.documentElement.style.setProperty("--s", Math.max(0.4, Math.min(2.4, s)).toFixed(3));
  }
  window.addEventListener("resize", scale);
  scale();

  function apply() {
    DC.load();
    var r = document.documentElement.style;
    r.setProperty("--rad", DC.cfg.rad + "px");
    r.setProperty("--accS", "rgb(" + DC.accS() + ")");
    r.setProperty("--accG", "rgb(" + DC.accG() + ")");
    r.setProperty("--accS-soft", "rgba(" + DC.accS() + ",.16)");
    r.setProperty("--accG-soft", "rgba(" + DC.accG() + ",.16)");
    document.body.className = DC.cfg.theme;
    lastKey = DC.key();
  }

  function paint() {
    var d = new Date();
    var gy = d.getFullYear(), gm = d.getMonth() + 1, gd = d.getDate();
    var j = J.toJalaali(gy, gm, gd);
    $("wd").textContent = J.WEEK_FULL[J.weekdayJ(gy, gm, gd)];
    $("gwd").textContent = GDAY[d.getDay()];
    $("jd").textContent = J.fa(j.jd);
    $("jm").textContent = J.MONTHS[j.jm - 1] + " " + J.fa(j.jy);
    $("gd").textContent = String(gd);
    $("gm").textContent = GMON[gm - 1] + " " + gy;
  }

  apply();
  paint();
  setInterval(function () {
    if (document.hidden) return;
    DC.load();                       /* هر ثانیه از میزبان تازه بخوان */
    if (DC.key() !== lastKey) apply();
    paint();
  }, 1000);
})();
