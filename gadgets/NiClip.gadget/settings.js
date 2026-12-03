/* ستینگ کلیپ‌بورد: نمونه‌های رنگ کلیک‌شدنی؛ هر انتخاب همان لحظه ذخیره و
   گجت (که هر ۱٫۵ ثانیه تنظیمات را می‌خواند) خودش را رنگ می‌کند. */
(function (w) {
  "use strict";
  var NC = w.NC, $ = function (i) { return document.getElementById(i); };

  (function fonts() {
    try {
      var t = (w.__GH && w.__GH.token) || ""; if (!t) return;
      var st = document.createElement("style");
      st.textContent =
        '@font-face{font-family:Vazirmatn;src:url("/m/font/regular.ttf?t=' + t + '") format("truetype");font-weight:400}' +
        '@font-face{font-family:Vazirmatn;src:url("/m/font/medium.ttf?t=' + t + '") format("truetype");font-weight:500 600}' +
        '@font-face{font-family:Vazirmatn;src:url("/m/font/bold.ttf?t=' + t + '") format("truetype");font-weight:700}';
      document.head.appendChild(st);
    } catch (e) {}
  })();


  /* شفافیتِ درست: آلفای *پس‌زمینه* عوض می‌شود، نه opacity کلِ صفحه ⇒ متن شارپ
     می‌ماند و والپیپر از پشت کارت دیده می‌شود (هم‌رفتار با تقویم/Display Off). */
  function opAlpha() {
    var v = parseInt((cfg.opacity == null ? "" : cfg.opacity), 10);
    if (!(v >= 40 && v <= 255)) v = 255;
    return v / 255;
  }
  function withAlpha(hex, a) {
    var h = String(hex || "#000").replace("#", "");
    if (h.length === 3) h = h[0]+h[0]+h[1]+h[1]+h[2]+h[2];
    var r = parseInt(h.substr(0,2),16)||0, g = parseInt(h.substr(2,2),16)||0, b = parseInt(h.substr(4,2),16)||0;
    return "rgba(" + r + "," + g + "," + b + "," + a.toFixed(3) + ")";
  }

  function build() {
    var ag = $("accGrid"), bg = $("bgGrid"), i, e;
    ag.innerHTML = ""; bg.innerHTML = "";
    for (i = 0; i < NC.ACC.length; i++) {
      e = document.createElement("div");
      e.className = "dot"; e.setAttribute("data-i", i); e.title = NC.ACC[i].n;
      e.style.background = NC.ACC[i].c;
      ag.appendChild(e);
    }
    for (i = 0; i < NC.BG.length; i++) {
      e = document.createElement("div");
      e.className = "chip"; e.setAttribute("data-i", i); e.title = NC.BG[i].n;
      e.style.background = "linear-gradient(180deg," + NC.BG[i].c + "," + NC.BG[i].c2 + ")";
      e.style.color = NC.BG[i].fg;
      e.textContent = NC.BG[i].n;
      bg.appendChild(e);
    }
    ag.onclick = bg.onclick = pick;
  }

  function mark() {
    var i, d = document.querySelectorAll("#accGrid .dot"), c = document.querySelectorAll("#bgGrid .chip");
    for (i = 0; i < d.length; i++) d[i].className = "dot" + (i === NC.cfg.acc ? " on" : "");
    for (i = 0; i < c.length; i++) c[i].className = "chip" + (i === NC.cfg.bg ? " on" : "");
    $("accName").textContent = NC.ACC[NC.cfg.acc].n;
    $("bgName").textContent = NC.BG[NC.cfg.bg].n;
  }

  function pick(ev) {
    var t = ev.target, i = parseInt(t.getAttribute("data-i"), 10);
    if (isNaN(i)) return;
    if (t.parentNode.id === "accGrid") { NC.set("acc", i); } else { NC.set("bg", i); }
    NC.load(); mark();
  }

  w.settingsInit = function () { NC.load(); build(); mark(); };
})(window);
