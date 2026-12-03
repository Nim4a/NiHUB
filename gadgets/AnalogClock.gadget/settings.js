/* Clock settings: every change goes straight to the store; the gadget re-reads
   it every 2s and repaints. The size row is added by NiHUB itself. */
(function (w) {
  "use strict";

  var C = w.CLK;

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
    opts(document.getElementById("sFace"), C.FACE);
    opts(document.getElementById("sHands"), C.HANDS);
    opts(document.getElementById("sNum"), C.NUM);
    opts(document.getElementById("sCase"), C.CASE);
    opts(document.getElementById("sSweep"), [[1, "Continuous sweep"], [0, "1-second step"]]);
  }

  function show() {
    var el = function (id) { return document.getElementById(id); };
    if (el("sFace")) el("sFace").value = C.cfg.face;
    if (el("sHands")) el("sHands").value = C.cfg.hands;
    if (el("sNum")) el("sNum").value = C.cfg.num;
    if (el("sCase")) el("sCase").value = C.cfg.kase;
    if (el("sSweep")) el("sSweep").value = "" + C.cfg.sweep;
    var p = C.palette(), pv = el("sPrev");
    if (!pv) return;
    pv.style.background = p.face;              /* صفحه */
    pv.style.borderColor = p.hands;            /* عقربه‌ها */
    pv.style.borderWidth = "3px";
    pv.style.borderRadius = "50%";
  }

  w.settingsInit = function () {
    if (!C) return;
    C.load();
    fill();
    show();
  };

  w.settingsChange = function () {
    var el = function (id) { return document.getElementById(id); };
    if (el("sFace")) C.set("face", el("sFace").value);
    if (el("sHands")) C.set("hands", el("sHands").value);
    if (el("sNum")) C.set("num", el("sNum").value);
    if (el("sCase")) C.set("kase", el("sCase").value);
    if (el("sSweep")) C.set("sweep", parseInt(el("sSweep").value, 10));
    show();
  };
})(window);
