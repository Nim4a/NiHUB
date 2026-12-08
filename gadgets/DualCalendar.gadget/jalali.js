/* تبدیل شمسی/میلادی — همان الگوریتم jalaali (دقت ۳۳ساله، بدون وابستگی) */
(function (w) {
  "use strict";
  var breaks = [-61, 9, 38, 199, 426, 686, 756, 818, 1111, 1181, 1210, 1635, 2060, 2097, 2192, 2262, 2324, 2394, 2456, 3178];

  function div(a, b) { return ~~(a / b); }
  function mod(a, b) { return a - ~~(a / b) * b; }

  function jalCal(jy) {
    var bl = breaks.length, gy = jy + 621, leapJ = -14, jp = breaks[0], jm, jump = 0, leap, n, i;
    if (jy < jp || jy >= breaks[bl - 1]) throw new Error("سال شمسی نامعتبر: " + jy);
    for (i = 1; i < bl; i++) {
      jm = breaks[i];
      jump = jm - jp;
      if (jy < jm) break;
      leapJ = leapJ + div(jump, 33) * 8 + div(mod(jump, 33), 4);
      jp = jm;
    }
    n = jy - jp;
    leapJ = leapJ + div(n, 33) * 8 + div(mod(n, 33) + 3, 4);
    if (mod(jump, 33) === 4 && jump - n === 4) leapJ += 1;
    var leapG = div(gy, 4) - div((div(gy, 100) + 1) * 3, 4) - 150;
    var march = 20 + leapJ - leapG;
    if (jump - n < 6) n = n - jump + div(jump + 4, 33) * 33;
    leap = mod(mod(n + 1, 33) - 1, 4);
    if (leap === -1) leap = 4;
    return { leap: leap, gy: gy, march: march };
  }

  function g2d(gy, gm, gd) {
    var d = div((gy + div(gm - 8, 6) + 100100) * 1461, 4) +
      div(153 * mod(gm + 9, 12) + 2, 5) + gd - 34840408;
    d = d - div(div(gy + 100100 + div(gm - 8, 6), 100) * 3, 4) + 752;
    return d;
  }

  function d2g(jdn) {
    var j = 4 * jdn + 139361631;
    j = j + div(div(4 * jdn + 183187720, 146097) * 3, 4) * 4 - 3908;
    var i = div(mod(j, 1461), 4) * 5 + 308;
    var gd = div(mod(i, 153), 5) + 1;
    var gm = mod(div(i, 153), 12) + 1;
    var gy = div(j, 1461) - 100100 + div(8 - gm, 6);
    return { gy: gy, gm: gm, gd: gd };
  }

  function j2d(jy, jm, jd) {
    var r = jalCal(jy);
    return g2d(r.gy, 3, r.march) + (jm - 1) * 31 - div(jm, 7) * (jm - 7) + jd - 1;
  }

  function d2j(jdn) {
    var gy = d2g(jdn).gy, jy = gy - 621, r = jalCal(jy), jdn1f = g2d(gy, 3, r.march), jd, jm, k;
    k = jdn - jdn1f;
    if (k >= 0) {
      if (k <= 185) {
        jm = 1 + div(k, 31);
        jd = mod(k, 31) + 1;
        return { jy: jy, jm: jm, jd: jd };
      }
      k -= 186;
    } else {
      jy -= 1;
      k += 179;
      if (r.leap === 1) k += 1;
    }
    jm = 7 + div(k, 30);
    jd = mod(k, 30) + 1;
    return { jy: jy, jm: jm, jd: jd };
  }

  function toJalaali(gy, gm, gd) {
    if (gy instanceof Date) {
      var d = gy;
      return d2j(g2d(d.getFullYear(), d.getMonth() + 1, d.getDate()));
    }
    return d2j(g2d(gy, gm, gd));
  }

  function toGregorian(jy, jm, jd) {
    var g = d2g(j2d(jy, jm, jd));
    return { gy: g.gy, gm: g.gm, gd: g.gd };
  }

  function isLeapJalaali(jy) { return jalCal(jy).leap === 0; }
  function monthLen(jy, jm) {
    if (jm <= 6) return 31;
    if (jm <= 11) return 30;
    return isLeapJalaali(jy) ? 30 : 29;
  }
  // روز هفته: ۰=شنبه ... ۶=جمعه
  function weekdayJ(gy, gm, gd) {
    var js = new Date(gy, gm - 1, gd).getDay(); // ۰=یکشنبه
    return (js + 1) % 7;
  }

  var FA_DIGITS = ["۰", "۱", "۲", "۳", "۴", "۵", "۶", "۷", "۸", "۹"];
  function fa(n) {
    var s = "" + n, out = "";
    for (var i = 0; i < s.length; i++) {
      var c = s.charAt(i), d = "0123456789".indexOf(c);
      out += d < 0 ? c : FA_DIGITS[d];
    }
    return out;
  }
  function en(s) {
    return ("" + s).replace(/[۰-۹]/g, function (c) { return "" + "۰۱۲۳۴۵۶۷۸۹".indexOf(c); });
  }

  w.Jalali = {
    toJalaali: toJalaali, toGregorian: toGregorian, monthLen: monthLen,
    weekdayJ: weekdayJ, isLeap: isLeapJalaali, fa: fa, en: en,
    MONTHS: ["فروردین", "اردیبهشت", "خرداد", "تیر", "مرداد", "شهریور", "مهر", "آبان", "آذر", "دی", "بهمن", "اسفند"],
    WEEK_FULL: ["شنبه", "یکشنبه", "دوشنبه", "سه‌شنبه", "چهارشنبه", "پنجشنبه", "جمعه"],
    WEEK_SHORT: ["ش", "ی", "د", "س", "چ", "پ", "ج"]
  };
})(window);
