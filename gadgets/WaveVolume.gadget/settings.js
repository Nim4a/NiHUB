(function () {
  "use strict";
  var st = document.getElementById("done");

  function say(t) { st.textContent = t; clearTimeout(say._t); say._t = setTimeout(function () { st.textContent = "اعمال شد"; }, 1400); }
  function mk(parent, label, val, on, fn) {
    var b = document.createElement("button");
    b.type = "button"; b.className = "chip" + (on ? " on" : "");
    b.textContent = label;
    b.addEventListener("click", function () { fn(val); });
    parent.appendChild(b);
    return b;
  }
  function redraw() {
    WC.load();
    var a = WC.acc();
    document.documentElement.style.setProperty("--acc", "rgb(" + a + ")");
    render();
    preview();
  }

  function render() {
    var th = document.getElementById("thSel"); th.innerHTML = "";
    for (var i = 0; i < WC.THEMES.length; i++)
      mk(th, WC.THEME_NAMES[i], WC.THEMES[i], WC.cfg.theme === WC.THEMES[i], function (v) { WC.set("theme", v); redraw(); say("تم: " + v); });

    var wl = document.getElementById("bgSel"); wl.innerHTML = "";
    for (var z = 0; z < WC.WASHS.length; z++) (function (kk) {
      mk(wl, WC.WASH_NAMES[kk], WC.WASHS[kk], WC.cfg.wash === WC.WASHS[kk], function (v) { WC.set("wash", v); redraw(); say("هاله: " + WC.WASH_NAMES[kk]); });
    })(z);

    var ac = document.getElementById("acSel"); ac.innerHTML = "";
    for (var j = 0; j < WC.ACC.length; j++) (function (k) {
      mk(ac, WC.ACC_NAMES[k], WC.ACC[k][0], WC.cfg.acc === WC.ACC[k][0], function (v) { WC.set("acc", v); redraw(); say("لهجه: " + WC.ACC_NAMES[k]); });
    })(j);

    var br = document.getElementById("brSel"); br.innerHTML = "";
    for (var m = 0; m < WC.BARS.length; m++) mk(br, String(WC.BARS[m]), WC.BARS[m], WC.cfg.bars === WC.BARS[m], function (v) { WC.set("bars", v); redraw(); say("ستون‌ها: " + v); });

    var se = document.getElementById("stSel"); se.innerHTML = "";
    for (var q = 0; q < WC.STEPS.length; q++) mk(se, String(WC.STEPS[q]), WC.STEPS[q], WC.cfg.step === WC.STEPS[q], function (v) { WC.set("step", v); redraw(); say("گام: " + v + "٪"); });

    var rd = document.getElementById("rdSel"); rd.innerHTML = "";
    for (var r = 0; r < WC.RADS.length; r++) mk(rd, String(WC.RADS[r]), WC.RADS[r], WC.cfg.rad === WC.RADS[r], function (v) { WC.set("rad", v); redraw(); say("گردی: " + v); });

    var fr = document.getElementById("frSel"); fr.innerHTML = "";
    for (var w = 0; w < WC.FRAMES.length; w++) (function (kk) {
      mk(fr, WC.FRAME_NAMES[kk], WC.FRAMES[kk], WC.cfg.frame === WC.FRAMES[kk], function (v) { WC.set("frame", v); redraw(); say("فریم: " + WC.FRAME_NAMES[kk]); });
    })(w);

    var tk = document.getElementById("tkSel"); tk.innerHTML = "";
    mk(tk, "روشن", 1, WC.cfg.tick === 1, function () { WC.set("tick", 1); redraw(); say("تیک روشن"); });
    mk(tk, "خاموش", 0, WC.cfg.tick === 0, function () { WC.set("tick", 0); redraw(); say("تیک خاموش"); });
  }

  /* پیش‌نمایشِ کوچکِ همان موج */
  function preview() {
    var c = document.getElementById("pvc"); if (!c) return;
    var W = 248, H = 56, dpr = window.devicePixelRatio || 1;
    c.width = Math.round(W * dpr); c.height = Math.round(H * dpr);
    var g = c.getContext("2d"); g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, W, H);
    var n = WC.cfg.bars, gap = n > 34 ? 1.6 : 2.4, bw = (W - 2 - gap * (n - 1)) / n;
    if (bw < 1.2) { bw = 1.2; gap = Math.max(0.8, (W - 2 - bw * n) / (n - 1)); }
    var p = 0.42, acc = WC.acc(), rad = Math.min(bw / 2, 2.4);
    for (var i = 0; i < n; i++) {
      var u = n === 1 ? 1 : i / (n - 1), d = u - p;
      var h = (H - 2) * (0.17 + 0.83 * Math.exp(-(d * d) / 0.085));
      var x = 1 + i * (bw + gap), y = (H - h) / 2, r = Math.min(rad, h / 2, bw / 2);
      g.beginPath();
      g.moveTo(x + r, y); g.arcTo(x + bw, y, x + bw, y + h, r); g.arcTo(x + bw, y + h, x, y + h, r);
      g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + bw, y, r); g.closePath();
      g.fillStyle = (u <= p) ? "rgba(" + acc + ",.92)" : "rgba(255,255,255,.20)";
      g.fill();
    }
  }

  window.addEventListener("load", function () {
    document.getElementById("sOpacity").addEventListener("change", function () { });
    redraw();
    setInterval(function () { var k = WC.key(); WC.load(); if (WC.key() !== k) redraw(); }, 1000);
  });
})();
