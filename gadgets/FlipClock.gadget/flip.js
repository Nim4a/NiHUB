/* رقم‌های هفت‌قطعه‌ایِ کارت + سازوکارِ «ورق خوردن».
   کارت‌ها دو نیمه‌اند (بالا/پایین) و تغییرِ رقم با افتادنِ نیمهٔ بالای رقمِ قبلی
   و بالا آمدنِ نیمهٔ پایینِ رقمِ تازه انجام می‌شود — همان حسِ ساعت ورقیِ واقعی. */
(function (w) {
  "use strict";

  var SEGS = {
    "0": "abcdef", "1": "bc", "2": "abdeg", "3": "abcdg", "4": "bcfg",
    "5": "acdfg", "6": "acdefg", "7": "abc", "8": "abcdefg", "9": "abcdfg"
  };
  /* هندسهٔ قطعه‌ها در قابِ 100×200 (نیمه = ۱۰۰×۱۰۰) */
  var GEO = {
    a: [16, 6, 84, 30], b: [76, 12, 96, 96], c: [76, 104, 96, 188],
    d: [16, 170, 84, 194], e: [4, 104, 24, 188], f: [4, 12, 24, 96],
    g: [16, 88, 84, 112]
  };

  function svg(d) {
    var on = SEGS[String(d)] || "";
    var parts = ['<svg viewBox="0 0 100 200" preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg">'];
    for (var k in GEO) {
      if (!GEO.hasOwnProperty(k)) continue;
      if (on.indexOf(k) < 0) continue;               /* کارتِ چاپی: فقط رقمِ خودش */
      var g = GEO[k];
      parts.push('<rect x="' + g[0] + '" y="' + g[1] + '" width="' + (g[2] - g[0]) +
        '" height="' + (g[3] - g[1]) + '" rx="7" fill="' + (w.FLIP_INK || "#23231f") + '"/>');
    }
    parts.push("</svg>");
    return parts.join("");
  }

  function halves(card) {
    var top = card.querySelector(".half.top"), bot = card.querySelector(".half.bot");
    if (!top) { top = document.createElement("div"); top.className = "half top"; card.appendChild(top); }
    if (!bot) { bot = document.createElement("div"); bot.className = "half bot"; card.appendChild(bot); }
    return { top: top, bot: bot };
  }

  function paint(card, d) {
    var h = halves(card);
    if (!h.top || !h.bot) return;
    h.top.innerHTML = svg(d);
    h.bot.innerHTML = svg(d);
    card.setAttribute("data-d", String(d));
  }

  function setDigit(card, d, animate) {
    if (!card) return;
    d = parseInt(d, 10); if (isNaN(d)) d = 0;
    var cur = parseInt(card.getAttribute("data-d"), 10);
    var hasSvg = !!card.querySelector(".half svg");
    if (isNaN(cur)) cur = d;
    if (cur === d && hasSvg) return;   /* اگر هنوز چیزی کشیده نشده، اول نقاشی کن */
    var ms = (w.FLIP_MS || 260);
    var reduce = false;
    try { reduce = w.matchMedia && w.matchMedia("(prefers-reduced-motion: reduce)").matches; } catch (e) { }
    if (!animate || reduce) { paint(card, d); return; }

    /* تیغهٔ بالایی = رقمِ قبلی (می‌افتد) و تیغهٔ پایینی = رقمِ تازه (بالا می‌آید) */
    var fTop = document.createElement("div");
    fTop.className = "flap top down";
    fTop.innerHTML = svg(cur);
    var fBot = document.createElement("div");
    fBot.className = "flap bot up";
    fBot.innerHTML = svg(d);
    fTop.style.animationDuration = ms + "ms";
    fBot.style.animationDuration = ms + "ms";
    card.appendChild(fTop);
    card.appendChild(fBot);

    card.setAttribute("data-d", String(d));
    setTimeout(function () { paint(card, d); }, Math.round(ms * 0.72));
    setTimeout(function () {
      try { card.removeChild(fTop); } catch (e) { }
      try { card.removeChild(fBot); } catch (e) { }
    }, ms + 60);
  }

  w.FLIP = { svg: svg, setDigit: setDigit, paint: paint, SEGS: SEGS };
})(window);
