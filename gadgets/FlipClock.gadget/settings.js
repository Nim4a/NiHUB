/* تنظیماتِ «ساعت ورقی»: هر تغییر همان لحظه نوشته می‌شود و گجت با عکسِ لحظه‌ایِ
   استور (هر ثانیه) خودش را تازه می‌کند. */
(function (w) {
  "use strict";
  var C = w.FC, cfg = C.cfg;
  var $ = function (id) { return document.getElementById(id); };
  (function fonts() {
    try {
      var t = (w.__GH && w.__GH.token) || "";
      if (!t) return;
      var st = document.createElement("style");
      st.textContent =
        '@font-face{font-family:Vazirmatn;src:url("/m/font/regular.ttf?t=' + encodeURIComponent(t) + '") format("truetype");font-weight:400;font-display:swap}';
      document.head.appendChild(st);
    } catch (e) { }
  })();
  function opts(sel, pairs) {
    if (!sel) return; sel.innerHTML = "";
    for (var i = 0; i < pairs.length; i++) {
      var o = document.createElement("option"); o.value = pairs[i][0]; o.textContent = pairs[i][1]; sel.appendChild(o);
    }
  }
  function pairs(list, names) {
    var out = [];
    for (var i = 0; i < list.length; i++) out.push([list[i][0], names[i] || list[i][0]]);
    return out;
  }
  w.settingsInit = function () {
    try { C.load(); } catch (e) { }
    opts($("sH24"), [["1", "۲۴ ساعته"], ["0", "۱۲ ساعته"]]);
    opts($("sSecs"), [["1", "نمایش"], ["0", "مخفی"]]);
    opts($("sLamp"), [["1", "خاموش/روشن"], ["0", "همیشه خاموش"]]);
    opts($("sBody"), pairs(C.BODY, C.BODY_NAMES));
    opts($("sPanel"), pairs(C.PANEL, C.PANEL_NAMES));
    opts($("sPersp"), [["2", "زیاد"], ["1", "ملایم"], ["0", "خاموش"]]);
    opts($("sFlap"), [["600", "کند"], ["260", "معمولی"], ["160", "تند"], ["120", "خیلی تند"]]);
    opts($("sBrand"), [["1", "نمایش"], ["0", "مخفی"]]);
    opts($("sLogo"), [["1", "نمایش"], ["0", "مخفی"]]);
    opts($("sOpacity"), [["255", "۱۰۰٪"], ["235", "۹۲٪"], ["220", "۸۶٪"], ["180", "۷۱٪"], ["120", "۴۷٪"], ["60", "۲۴٪"]]);
    opts($("sRadius"), [["0", "تیز"], ["8", "۸"], ["14", "۱۴"], ["22", "۲۲"], ["30", "گرد"]]);
    $("sH24").value = "" + cfg.h24; $("sSecs").value = "" + cfg.secs; $("sLamp").value = "" + cfg.lamp;
    $("sBody").value = cfg.body; $("sPanel").value = cfg.panel; $("sPersp").value = "" + cfg.persp;
    var fl = "" + cfg.flap, ok = false;
    for (var i = 0; i < $("sFlap").options.length; i++) if ($("sFlap").options[i].value === fl) ok = true;
    if (!ok) { var o = document.createElement("option"); o.value = fl; o.textContent = fl + "ms"; $("sFlap").appendChild(o); }
    $("sFlap").value = fl;
    $("sBrand").value = "" + cfg.brand;
    $("sLogo").value = "" + cfg.logo;
    $("sOpacity").value = "" + cfg.opacity; $("sRadius").value = "" + cfg.radius;
    preview();
  };
  function preview() {
    var p = $("sPrev"); if (!p) return;
    var pal = C.palette();
    p.style.background = "linear-gradient(178deg, " + pal.body1 + ", " + pal.body2 + " 42%, " + pal.body3 + ")";
    p.style.boxShadow = "inset 0 0 0 1px rgba(0,0,0,.15)";
    var inner = document.createElement("span");
    inner.style.cssText = "display:block;height:8px;margin:5px 6px;border-radius:2px;background:linear-gradient(168deg," +
      pal.pan1 + "," + pal.pan2 + ")";
    p.innerHTML = ""; p.appendChild(inner);
  }
  w.settingsChange = function () {
    C.set("h24", parseInt($("sH24").value, 10));
    C.set("secs", parseInt($("sSecs").value, 10));
    C.set("lamp", parseInt($("sLamp").value, 10));
    C.set("body", $("sBody").value);
    C.set("panel", $("sPanel").value);
    C.set("persp", parseInt($("sPersp").value, 10));
    C.set("flap", parseInt($("sFlap").value, 10));
    C.set("brand", parseInt($("sBrand").value, 10));
    C.set("logo", parseInt($("sLogo").value, 10));
    C.set("opacity", parseInt($("sOpacity").value, 10));
    C.set("radius", parseInt($("sRadius").value, 10));
    preview();
  };
})(window);
