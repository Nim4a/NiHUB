/* Calendar settings: every change is written to the store immediately and the
   gadget (which re-reads every 2s) refreshes itself. The size row is added by
   NiHUB itself, so this page only sends look-and-feel + week start. */
(function (w) {
  "use strict";

  var CC = w.CC;

  /* فونت بسته‌بندی‌شدهٔ NiHUB: مسیر توکن‌دار است، پس @font-face همین‌جا ساخته می‌شود. */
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
    } catch (e) { }
  })();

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
    for (var i = 0; i < CC.ACC.length; i++) a.push([CC.ACC[i][0], CC.ACC_NAMES[i]]);
    opts(document.getElementById("sAccent"), a);

    var b = [];
    for (var k = 0; k < CC.BG_NAMES.length; k++) b.push([k, CC.BG_NAMES[k]]);
    opts(document.getElementById("sBg"), b);

    var ws = [];
    for (var q = 0; q < CC.WS_NAMES.length; q++) ws.push([q, CC.WS_NAMES[q]]);
    opts(document.getElementById("sWs"), ws);

    var r = [];
    for (var j = 0; j <= 40; j += 2) r.push([j, j + " px"]);
    opts(document.getElementById("sRadius"), r);

    opts(document.getElementById("sOpacity"),
      [[60, "24%"], [120, "47%"], [180, "71%"], [220, "86%"], [235, "92%"], [255, "100%"]]);
  }

  function show() {
    var el = function (id) { return document.getElementById(id); };
    if (el("sAccent")) el("sAccent").value = CC.cfg.accent;
    if (el("sBg")) el("sBg").value = "" + CC.cfg.bg;
    if (el("sWs")) el("sWs").value = "" + CC.cfg.ws;
    if (el("sRadius")) el("sRadius").value = "" + CC.cfg.radius;
    if (el("sOpacity")) el("sOpacity").value = "" + CC.cfg.opacity;
    var p = CC.palette(), pv = el("sPrev");
    if (!pv) return;
    pv.style.background = p.bg;
    pv.style.borderRadius = Math.max(4, Math.round(p.rad / 2)) + "px";
    pv.style.borderColor = p.acc;
  }

  w.settingsInit = function () {
    if (!CC) return;
    CC.load();
    fill();
    show();
  };

  w.settingsChange = function () {
    var el = function (id) { return document.getElementById(id); };
    if (el("sAccent")) CC.set("accent", el("sAccent").value);
    if (el("sBg")) CC.set("bg", el("sBg").value);
    if (el("sWs")) CC.set("ws", parseInt(el("sWs").value, 10));
    if (el("sRadius")) CC.set("radius", parseInt(el("sRadius").value, 10));
    if (el("sOpacity")) CC.set("opacity", parseInt(el("sOpacity").value, 10));
    show();
  };
})(window);
