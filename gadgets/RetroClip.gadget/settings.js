/* ستینگ RetroClip: هر کلیک همان لحظه ذخیره می‌شود؛ گجت هر ۱٫۵ ثانیه می‌خواند. */
(function (w) {
  "use strict";
  var RC = w.RC, $ = function (i) { return document.getElementById(i); };

  (function fonts() {
    try {
      var t = (w.__GH && w.__GH.token) || ""; if (!t) return;
      var st = document.createElement("style");
      st.textContent =
        '@font-face{font-family:Vazirmatn;src:url("/m/font/regular.ttf?t=' + t + '") format("truetype");font-weight:400}' +
        '@font-face{font-family:Vazirmatn;src:url("/m/font/medium.ttf?t=' + t + '") format("truetype");font-weight:500 600}';
      document.head.appendChild(st);
    } catch (e) {}
  })();

  function build() {
    var ag = $("accGrid"), bg = $("bgGrid"), i, e;
    ag.innerHTML = ""; bg.innerHTML = "";
    for (i = 0; i < RC.BG.length; i++) {
      e = document.createElement("div");
      e.className = "chip"; e.setAttribute("data-i", i); e.title = RC.BG[i].n;
      e.style.background = "linear-gradient(180deg," + RC.BG[i].c + "," + RC.BG[i].c2 + ")";
      e.style.color = RC.BG[i].fg; e.textContent = RC.BG[i].n;
      bg.appendChild(e);
    }
    for (i = 0; i < RC.ACC.length; i++) {
      e = document.createElement("div");
      e.className = "dot2"; e.setAttribute("data-i", i); e.title = RC.ACC[i].n;
      e.style.background = RC.ACC[i].c;
      ag.appendChild(e);
    }
    bg.onclick = ag.onclick = pick;
    var rs = $("rowsSel");
    if (rs) rs.onclick = function (ev) {
      var i = parseInt(ev.target.getAttribute("data-r"), 10);
      if (isNaN(i)) return;
      RC.load(); RC.set("rows", i); RC.load(); mark();
      var d = $("done"); d.textContent = "تعداد ردیف: " + ev.target.textContent + " ✓"; d.className = "on";
      clearTimeout(w.__rcD); w.__rcD = setTimeout(function () { d.className = ""; }, 1400);
    };
  }
  function mark() {
    var i, b = document.querySelectorAll("#bgGrid .chip"), a = document.querySelectorAll("#accGrid .dot2");
    for (i = 0; i < b.length; i++) b[i].className = "chip" + (i === RC.cfg.bg ? " on" : "");
    for (i = 0; i < a.length; i++) a[i].className = "dot2" + (i === RC.cfg.acc ? " on" : "");
    var r = document.querySelectorAll("#rowsSel i");
    for (i = 0; i < r.length; i++) r[i].className = (parseInt(r[i].getAttribute("data-r"), 10) === RC.cfg.rows ? "on" : "");
  }
  function pick(ev) {
    var t = ev.target;
    var i = parseInt(t.getAttribute("data-i"), 10);
    if (isNaN(i)) return;
    var kind = t.classList.contains("chip") ? "bg" : "acc";
    RC.load(); RC.set(kind, i); RC.load(); mark();
    var d = $("done");
    d.textContent = (kind === "bg" ? "پس‌زمینه: " : "رنگ: ") + RC[kind === "bg" ? "BG" : "ACC"][i].n + " ✓";
    d.className = "on";
    clearTimeout(w.__rcD); w.__rcD = setTimeout(function () { d.className = ""; }, 1400);
  }
  w.init = function () { RC.load(); build(); mark(); };
})(window);
