/* RetroClip — کلیپ‌بورد فشردهٔ رترو. تاریخچهٔ کلیپ‌بورد از میزبان (RPC: clip.get/set/seq). */
(function (w) {
  "use strict";
  window.onerror = function (m, s, l) {
    try { if (w.__ghRpc) w.__ghRpc("log", ["RC_ERR " + m + " @" + l]); } catch (e) {}
  };

  var MAX = 30;
  var hist = [];                     /* [{t, ts}] — تازه‌ترین اول */
  var lastSeq = -1, paused = 0;

  var $ = function (id) { return document.getElementById(id); };
  var FA = "۰۱۲۳۴۵۶۷۸۹";
  function fa(n) { return String(n).replace(/[0-9]/g, function (c) { return FA[+c]; }); }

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

  function rpc(fn, args) { return w.__ghRpc ? w.__ghRpc(fn, args || []) : null; }
  function sget(k, d) { try { return System.Gadget.Settings.readString(k, d); } catch (e) { return d; } }
  function sset(k, v) { try { System.Gadget.Settings.writeString(k, v); } catch (e) {} }

  function load() {
    try { var raw = sget("hist", ""); hist = raw ? JSON.parse(raw) : []; } catch (e) { hist = []; }
    if (!(hist instanceof Array)) hist = [];
    for (var i = 0; i < hist.length; i++) if (!hist[i] || typeof hist[i].t !== "string") hist.splice(i--, 1);
  }
  function save() { sset("hist", JSON.stringify(hist.slice(0, MAX + 10))); }

  function esc(s) {
    return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }

  /* شفافیتِ درست: آلفای *پس‌زمینه* عوض می‌شود نه opacity کلِ صفحه ⇒ متن شارپ می‌ماند. */
  function opAlpha() {
    var v = parseInt((w.RC.cfg.opacity == null ? "" : w.RC.cfg.opacity), 10);
    if (!(v >= 40 && v <= 255)) v = 255;
    return v / 255;
  }
  function withAlpha(hex, a) {
    var h = String(hex || "#000").replace("#", "");
    if (h.length === 3) h = h[0]+h[0]+h[1]+h[1]+h[2]+h[2];
    var r = parseInt(h.substr(0,2),16)||0, g = parseInt(h.substr(2,2),16)||0, b = parseInt(h.substr(4,2),16)||0;
    return "rgba(" + r + "," + g + "," + b + "," + a.toFixed(3) + ")";
  }
  function hex2rgbA(hex, a) {
    var h = String(hex || "#22e1ff").replace("#", "");
    if (h.length === 3) h = h[0]+h[0]+h[1]+h[1]+h[2]+h[2];
    var r = parseInt(h.substr(0,2),16)||0, g = parseInt(h.substr(2,2),16)||0, b = parseInt(h.substr(4,2),16)||0;
    return "rgba(" + r + "," + g + "," + b + "," + a + ")";
  }

  function applyTheme() {
    var p = w.RC.palette(), b = p.bg, r = document.documentElement.style;
    var dark = (b.n !== "کاغذ" && b.n !== "مهتابی");
    r.setProperty("--bgFull", withAlpha(b.c, opAlpha()));
    r.setProperty("--bg2", b.c2);
    r.setProperty("--fg", b.fg);
    r.setProperty("--fg2", b.fg2);
    r.setProperty("--line", b.line);
    r.setProperty("--acc", p.acc);
    r.setProperty("--accFaint", hex2rgbA(p.acc, dark ? .13 : .10));
    r.setProperty("--edge", dark ? hex2rgbA(p.acc, .34) : "rgba(20,26,36,.22)");
    r.setProperty("--row", dark ? "rgba(255,255,255,.035)" : "rgba(17,24,38,.045)");
    r.setProperty("--rowh", dark ? hex2rgbA(p.acc, .10) : "rgba(17,24,38,.07)");
    r.setProperty("--rowb", dark ? hex2rgbA(p.acc, .34) : "rgba(17,24,38,.16)");
  }

  var pendingClear = 0;
  function render() {
    var list = $("list"), e = $("empty");
    $("cnt").textContent = fa(hist.length);
    if (!hist.length) { list.innerHTML = ""; e.style.display = "flex"; return; }
    e.style.display = "none";
    var html = "", n = Math.min(hist.length, MAX);
    for (var i = 0; i < n; i++) {
      var t = String(hist[i].t || "");
      var ix = (i + 1 < 10 ? "0" : "") + (i + 1);
      html += '<div class="it" data-i="' + i + '" data-nodrag title="' + esc(t).slice(0, 240) + '">' +
        '<b class="ix">' + fa(ix) + '</b>' +
        '<span class="tx">' + esc(t.replace(/\s+/g, " ")) + '</span>' +
        '<button class="rm" data-rm="' + i + '" data-nodrag title="حذف">✕</button>' +
        '</div>';
    }
    list.innerHTML = html;
  }

  function copyAt(i) {
    var it = hist[i]; if (!it) return;
    if (rpc("clip.set", [it.t])) {
      paused = 1;
      lastSeq = rpc("clip.seq") || lastSeq;
      var el = document.querySelector('.it[data-i="' + i + '"]');
      if (el) { el.classList.add("copied"); setTimeout(function () { el.classList.remove("copied"); }, 300); }
    }
  }
  function removeAt(i) {
    if (i < 0 || i >= hist.length) return;
    hist.splice(i, 1); save(); render();
  }
  function clearAll() {
    var c = $("clr");
    if (!pendingClear) {                       /* دو مرحله‌ای تا اشتباهی پاک نشود */
      pendingClear = 1; c.style.color = "#ff6b6b";
      clearTimeout(w.__rcClr);
      w.__rcClr = setTimeout(function () { pendingClear = 0; c.style.color = ""; }, 2000);
      return;
    }
    pendingClear = 0; c.style.color = "";
    hist = []; save(); render();
  }

  function add(text) {
    text = String(text || "");
    if (!text.trim()) return;
    if (text.length > 4000) text = text.slice(0, 4000);
    for (var i = 0; i < hist.length; i++) if (hist[i].t === text) { hist.splice(i, 1); break; }
    hist.unshift({ t: text, ts: Date.now() });
    if (hist.length > MAX + 10) hist.length = MAX + 10;
    save(); render();
  }

  function tickClip() {
    var seq = rpc("clip.seq");
    if (seq == null) return;
    if (lastSeq < 0) { lastSeq = seq; return; }
    if (seq === lastSeq) return;
    lastSeq = seq;
    if (paused) { paused = 0; return; }
    var txt = rpc("clip.get");
    if (txt) add(txt);
  }

  var lastCfg = "";
  function tickCfg() {
    w.RC.load();
    var k = w.RC.key();
    if (k !== lastCfg) { lastCfg = k; applyTheme(); }
  }

  /* همهٔ کلیک‌ها اینجا: ردیف = کپی، ✕ = حذف، ✕ هدر = پاک‌کردن (دو مرحله‌ای) */
  function onClick(ev) {
    var t = ev.target, up = function (el, sel) { return el && el.closest ? el.closest(sel) : null; };
    var rm = up(t, ".rm");
    if (rm) { ev.stopPropagation(); removeAt(parseInt(rm.getAttribute("data-rm"), 10)); return; }
    if (up(t, "#clr")) { ev.stopPropagation(); clearAll(); return; }
    var it = up(t, ".it");
    if (it) copyAt(parseInt(it.getAttribute("data-i"), 10));
  }

  w.init = function () {
    w.RC.load(); lastCfg = w.RC.key();
    load(); applyTheme(); render();
    document.body.addEventListener("click", onClick, true);
    setInterval(tickClip, 900);
    setInterval(tickCfg, 1500);
    tickClip();
  };
})(window);
