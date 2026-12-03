/* تنظیماتِ «ساعت سایبرپانک»: هر تغییر همان لحظه نوشته می‌شود. */
(function (w) {
  "use strict";
  var C = w.CY, cfg = C.cfg;
  var $ = function (id) { return document.getElementById(id); };
  (function fonts() {
    try {
      var t = (w.__GH && w.__GH.token) || "";
      if (!t) return;
      var st = document.createElement("style");
      st.textContent =
        '@font-face{font-family:Vazirmatn;src:url("/m/font/regular.ttf?t=' + encodeURIComponent(t) + '") format("truetype");font-weight:400;font-display:swap}' +
        '@font-face{font-family:Vazirmatn;src:url("/m/font/medium.ttf?t=' + encodeURIComponent(t) + '") format("truetype");font-weight:500 600;font-display:swap}';
      document.head.appendChild(st);
    } catch (e) { }
  })();
  function opts(sel, pairs) {
    if (!sel) return; sel.innerHTML = "";
    for (var i = 0; i < pairs.length; i++) {
      var o = document.createElement("option"); o.value = pairs[i][0]; o.textContent = pairs[i][1]; sel.appendChild(o);
    }
  }
  w.settingsInit = function () {
    try { C.load(); } catch (e) { }
    var acc = [], bg = [], i;
    for (i = 0; i < C.ACC.length; i++) acc.push([C.ACC[i][0], C.ACC_NAMES[i]]);
    for (i = 0; i < C.BG.length; i++) bg.push(["" + i, C.BG_NAMES[i]]);
    opts($("sAccent"), acc); opts($("sBg"), bg);
    opts($("sH24"), [["1", "۲۴ ساعته"], ["0", "۱۲ ساعته"]]);
    opts($("sSecs"), [["1", "بله"], ["0", "خیر"]]);
    opts($("sDate"), [["1", "بله"], ["0", "خیر"]]);
    opts($("sGlow"), [["1", "پر"], ["0", "ملایم"]]);
    opts($("sFx"), [["2", "پر (متحرک)"], ["1", "کم (ساکن)"], ["0", "خاموش"]]);
    opts($("sTilt"), [["1", "بله"], ["0", "خیر"]]);
    opts($("sOpacity"), [["255", "۱۰۰٪"], ["235", "۹۲٪"], ["220", "۸۶٪"], ["180", "۷۱٪"], ["120", "۴۷٪"], ["60", "۲۴٪"]]);
    opts($("sRadius"), [["0", "تیز"], ["8", "۸"], ["14", "۱۴"], ["22", "۲۲"], ["34", "گرد"]]);
    $("sAccent").value = cfg.accent; $("sBg").value = cfg.bg;
    $("sH24").value = "" + cfg.h24; $("sSecs").value = "" + cfg.secs;
    $("sDate").value = "" + cfg.date; $("sGlow").value = "" + cfg.glow;
    $("sOpacity").value = "" + cfg.opacity; $("sRadius").value = "" + cfg.radius;
    preview();
  };
  function preview() {
    var p = $("sPrev"); if (!p) return;
    p.style.background = "rgb(" + C.accRGB() + ")";
    p.style.boxShadow = "0 0 12px rgba(" + C.accRGB() + ",.6)";
  }
  w.settingsChange = function () {
    C.set("accent", $("sAccent").value);
    C.set("bg", $("sBg").value);
    C.set("h24", parseInt($("sH24").value, 10));
    C.set("secs", parseInt($("sSecs").value, 10));
    C.set("date", parseInt($("sDate").value, 10));
    C.set("glow", parseInt($("sGlow").value, 10));
    C.set("fx", parseInt($("sFx").value, 10));
    C.set("tilt3d", parseInt($("sTilt").value, 10));
    C.set("opacity", parseInt($("sOpacity").value, 10));
    C.set("radius", parseInt($("sRadius").value, 10));
    preview();
  };
})(window);
