/* ستینگ تقویم شمسی: هر تغییر همان لحظه در استور می‌نشیند و گجت (که هر ۲
   ثانیه مقادیر را می‌خواند) خودش را تازه می‌کند. ردیف «اندازه» را خودِ NiHUB
   می‌سازد، پس این صفحه فقط ظاهر را می‌فرستد. */
(function (w) {
  "use strict";

  var SC = w.SC;

  /* فونت بسته‌بندی‌شدهٔ NiHUB: مسیرش توکن‌دار است، پس @font-face را همین‌جا می‌سازیم. */
  (function fonts() {
    try {
      var t = (w.__GH && w.__GH.token) || "";
      if (!t) return;
      var st = document.createElement("style");
      st.textContent =
        '@font-face{font-family:Vazirmatn;src:url("/m/font/regular.ttf?t=' + encodeURIComponent(t) + '") format("truetype");font-weight:400;font-display:swap}' +
        '@font-face{font-family:Vazirmatn;src:url("/m/font/medium.ttf?t=' + encodeURIComponent(t) + '") format("truetype");font-weight:500 600;font-display:swap}' +
        '@font-face{font-family:Vazirmatn;src:url("/m/font/bold.ttf?t=' + encodeURIComponent(t) + '") format("truetype");font-weight:700 900;font-display:swap}';
      document.head.appendChild(st);
    } catch (e) {}
  })();

  function fa(n) {
    var d = "۰۱۲۳۴۵۶۷۸۹", out = "";
    var s = "" + n;
    for (var j = 0; j < s.length; j++) {
      var c = s.charAt(j);
      out += (c >= "0" && c <= "9") ? d.charAt(+c) : c;
    }
    return out;
  }

  function opts(sel, pairs) {
    if (!sel) return;
    sel.innerHTML = "";
    for (var i = 0; i < pairs.length; i++) {
      var o = document.createElement("option");
      o.value = "" + pairs[i][0];
      o.textContent = pairs[i][1];
      sel.appendChild(o);
    }
  }

  function fill() {
    var a = [];
    for (var i = 0; i < SC.ACC.length; i++) a.push([SC.ACC[i][0], SC.ACC_NAMES[i]]);
    opts(document.getElementById("sAccent"), a);

    var b = [];
    for (var k = 0; k < SC.BG_NAMES.length; k++) b.push([k, SC.BG_NAMES[k]]);
    opts(document.getElementById("sBg"), b);

    var r = [];
    for (var q = 0; q <= 40; q += 2) r.push([q, fa(q) + " پیکسل"]);
    opts(document.getElementById("sRadius"), r);

    opts(document.getElementById("sOpacity"), [[60, "۲۴٪"], [120, "۴۷٪"], [180, "۷۱٪"], [220, "۸۶٪"], [235, "۹۲٪"], [255, "۱۰۰٪"]]);
  }

  function show() {
    var el = function (id) { return document.getElementById(id); };
    if (el("sAccent")) el("sAccent").value = SC.cfg.accent;
    if (el("sBg")) el("sBg").value = "" + SC.cfg.bg;
    if (el("sRadius")) el("sRadius").value = "" + SC.cfg.radius;
    if (el("sOpacity")) el("sOpacity").value = "" + SC.cfg.opacity;
    var p = SC.palette(), pv = el("sPrev");
    if (!pv) return;
    pv.style.background = p.bg;
    pv.style.borderRadius = Math.max(4, Math.round(p.rad / 2)) + "px";
    pv.style.borderColor = p.acc;
  }

  w.settingsInit = function () {
    if (!SC) return;
    SC.load();
    fill();
    show();
  };

  w.settingsChange = function () {
    var el = function (id) { return document.getElementById(id); };
    if (el("sAccent")) SC.set("accent", el("sAccent").value);
    if (el("sBg")) SC.set("bg", el("sBg").value);
    if (el("sRadius")) SC.set("radius", parseInt(el("sRadius").value, 10));
    if (el("sOpacity")) SC.set("opacity", parseInt(el("sOpacity").value, 10));
    show();
  };
})(window);
