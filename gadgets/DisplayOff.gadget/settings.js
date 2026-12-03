/* Display Off settings: writes straight to the store; the gadget re-reads
   every 2s and repaints. The size row is added by NiHUB itself. */
(function (w) {
  "use strict";

  var D = w.DOFF;

  (function fonts() {
    try {
      var tok = (w.__GH && w.__GH.token) || (location.pathname.split("/")[2] || "");
      if (!tok) return;
      var face = function (wt, f) {
        return "@font-face{font-family:Vazirmatn;font-style:normal;font-weight:" + wt +
          ";src:url('/m/font/" + f + "?t=" + encodeURIComponent(tok) + "') format('truetype');font-display:swap}";
      };
      var st = document.createElement("style");
      st.textContent = face(400, "regular.ttf") + face(600, "medium.ttf") + face(700, "bold.ttf");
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
    for (var i = 0; i < D.ACC.length; i++) a.push([D.ACC[i][0], D.ACC_NAMES[i]]);
    opts(document.getElementById("sAccent"), a);

    var t = [];
    for (var k = 0; k < D.TH.length; k++) t.push([D.TH[k][0], D.TH[k][2]]);
    opts(document.getElementById("sTheme"), t);

    var r = [];
    for (var j = 0; j <= 40; j += 2) r.push([j, j + " px"]);
    opts(document.getElementById("sRadius"), r);

    opts(document.getElementById("sOpacity"),
      [[60, "24%"], [120, "47%"], [180, "71%"], [220, "86%"], [245, "96%"], [255, "100%"]]);
  }

  function show() {
    var el = function (id) { return document.getElementById(id); };
    if (el("sAccent")) el("sAccent").value = D.cfg.accent;
    if (el("sTheme")) el("sTheme").value = D.cfg.theme;
    if (el("sRadius")) el("sRadius").value = "" + D.cfg.radius;
    if (el("sOpacity")) el("sOpacity").value = "" + D.cfg.opacity;
    var p = D.palette(), pv = el("sPrev");
    if (!pv) return;
    pv.style.background = p.bg;
    pv.style.borderRadius = Math.max(4, Math.round(p.rad / 2)) + "px";
    pv.style.borderColor = p.acc;
  }

  w.settingsInit = function () {
    if (!D) return;
    D.load();
    fill();
    show();
  };

  w.settingsChange = function () {
    var el = function (id) { return document.getElementById(id); };
    if (el("sAccent")) D.set("accent", el("sAccent").value);
    if (el("sTheme")) D.set("theme", el("sTheme").value);
    if (el("sRadius")) D.set("radius", parseInt(el("sRadius").value, 10));
    if (el("sOpacity")) D.set("opacity", parseInt(el("sOpacity").value, 10));
    show();
  };
})(window);
