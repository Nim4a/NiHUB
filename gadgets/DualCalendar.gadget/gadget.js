/* تقویم دوگانه: شمسی (جلالی) + میلادی در یک کارت، با ساعتِ زنده */
(function () {
  "use strict";
  var J = window.Jalali;
  var GMON = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];

  function $(id) { return document.getElementById(id); }

  function paint() {
    var d = new Date();
    var gy = d.getFullYear(), gm = d.getMonth() + 1, gd = d.getDate();
    var j = J.toJalaali(gy, gm, gd);
    var wd = J.WEEK_FULL[J.weekdayJ(gy, gm, gd)];

    $("wd").textContent = wd;
    var hh = d.getHours(), mm = d.getMinutes();
    $("clock").textContent = J.fa((hh < 10 ? "0" : "") + hh) + ":" + J.fa((mm < 10 ? "0" : "") + mm);

    $("jd").textContent = J.fa(j.jd);
    $("jm").textContent = J.MONTHS[j.jm - 1] + " " + J.fa(j.jy);

    $("gd").textContent = String(gd);
    $("gm").textContent = GMON[gm - 1] + " " + gy;
    return (gy + "-" + gm + "-" + gd + " " + hh + ":" + mm);
  }

  var last = "";
  function tick() { var k = paint(); if (k !== last) last = k; }
  tick();
  setInterval(tick, 1000);

  /* ابعاد را به میزبان اعلام کن (کارت مربعِ کوچک) */
  try { if (System && System.Gadget) System.Gadget.background = ""; } catch (e) { }
})();
