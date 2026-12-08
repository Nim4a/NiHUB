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
    var dark = w.RC.isDark(b.c);
    r.setProperty("--bgFull", withAlpha(b.c, opAlpha()));
    r.setProperty("--bg2", b.c2);
    r.setProperty("--fg", b.fg);
    r.setProperty("--fg2", b.fg2);
    r.setProperty("--line", b.line);
    r.setProperty("--acc", p.acc);
    r.setProperty("--accFaint", hex2rgbA(p.acc, dark ? .13 : .10));
    r.setProperty("--accWash", hex2rgbA(p.acc, dark ? .20 : .16));   /* هالهٔ نئون روی کلِ کارت */
    r.setProperty("--accLine", hex2rgbA(p.acc, dark ? .34 : .26));   /* خطِ زیرِ هدر */
    r.setProperty("--accEdge", hex2rgbA(p.acc, dark ? .55 : .38));   /* لبهٔ کادر */
    r.setProperty("--edge", dark ? hex2rgbA(p.acc, .55) : "rgba(20,26,36,.22)");
    r.setProperty("--row", dark ? "rgba(255,255,255,.035)" : "rgba(17,24,38,.045)");
    r.setProperty("--rowh", dark ? hex2rgbA(p.acc, .10) : "rgba(17,24,38,.07)");
    r.setProperty("--rowb", dark ? hex2rgbA(p.acc, .34) : "rgba(17,24,38,.16)");
  }

    /* پنجره که عوض می‌شود، کارت هم بلافاصله پر می‌شود (وگرنه بدنه در اندازهٔ
     قبلی گیر می‌کند و پایینِ ویجت خالی می‌ماند). */
  window.ghFillOnResize = function () {
    try {
      var h = window.innerHeight || 0;
      if (h > 40) {
        document.body.style.height = h + "px";
        var fr = document.getElementById("frame");
        if (fr) fr.style.height = h + "px";
      }
    } catch (e) { }
  };
  window.addEventListener("resize", window.ghFillOnResize);
  setTimeout(window.ghFillOnResize, 400);

function ordered() {
    var p = [], o = [], i;
    for (i = 0; i < hist.length; i++) (hist[i].pin ? p : o).push(hist[i]);
    p.sort(function (a, b) { return b.ts - a.ts; });
    o.sort(function (a, b) { return b.ts - a.ts; });
    return p.concat(o);
  }
  /* ارتفاعِ کارت = هدر + تعداد ردیف‌ها؛ پنجره ثابت است، کارت خودش جمع می‌شود */
  var lastWinH = 0;

  /* اندازهٔ پنجره را با بازخوردِ اندازه‌گیری تنظیم کن (میزبان ضریبِ زوم را هم
     در محاسبه دارد؛ یک‌بار ضرب کافی نیست). حداکثر ۴ گام. */
  function ghFitWindow(tw, th) {
    var tries = 0;
    (function step() {
      var w = window.innerWidth || 1, h = window.innerHeight || 1;
      if (Math.abs(w - tw) <= 2 && Math.abs(h - th) <= 2) return;
      if (tries++ > 3) return;
      var dpr = window.devicePixelRatio || 1;
      var nw = Math.max(60, Math.round(w * dpr * (tw / w)));
      var nh = Math.max(60, Math.round(h * dpr * (th / h)));
      try { if (window.__ghRpc) window.__ghRpc("win.size", [nw, nh]); } catch (e) { }
      setTimeout(step, 320);
    })();
  }
  window.ghFitWindow = ghFitWindow;
  window.ghApplyLook = ghApplyLook;

  /* عرض و اندازهٔ فونتِ دلخواه از ستینگ (کلیدهای cw و fs) */
  function ghApplyLook() {
    try {
      var c = (window.RC && window.RC.cfg) || {};
      var fs = parseFloat(c.fs || 0);
      if (fs > 4) document.documentElement.style.fontSize = fs + "px";
      var cw = parseInt(c.cw || 0, 10);
      document.body.style.width = (cw > 60 ? cw : 176) + "px";
    } catch (e) { }
  }

  function fitHeight(rows) {
    /* کارت همیشه ارتفاعِ پنجره را پر می‌کند (سقفِ ۲۵۸px برداشته شد: ویجت
       «نصفه» می‌شد و لیست فقط ۱۱ ردیف نشان می‌داد). فقط وقتی محتوا از
       پنجره بلندتر است، پنجره بزرگ می‌شود — هرگز کوچک نمی‌شود. */
    var winH0 = window.innerHeight || 0;
    var need = 25 + rows * 20;
    var h = Math.max(Math.min(need, 470), winH0);
    try { document.body.style.height = h + "px";
          var f = document.getElementById("frame"); if (f) f.style.height = h + "px"; } catch (e) {}
    /* ⚠️ خودِ پنجره را هم اندازه بگیر. بدونِ این، میزبان پنجره را با اندازه‌ای که
       لحظهٔ ساخت (قبل از CSS/JS) خوانده می‌سازد و کارت بریده می‌شود — اندازه‌گیری‌شده:
       viewport ۵۷px در حالی که کارت باید ۱۴۵ باشد ⇒ یک ردیفِ نصفه وسطِ صفحه. */
    try {
      var cur = window.innerHeight || 0;
      if (h > cur + 2 && w.__ghRpc && !window.__ghApplyingSize) {
        lastWinH = h;
        /* ⚠️ میزبان اعدادِ win.size را **فیزیکی** می‌گیرد و بر dpr تقسیم می‌کند؛
           فرستادنِ pxِ CSS باعث می‌شد پنجره کوچک شود (اندازه‌گیری: 177×165 ⇒ 109×102 ✗). */
        var dpr = window.devicePixelRatio || 1;
        w.__ghRpc("win.size", [Math.round((window.innerWidth || 176) * dpr), Math.round(Math.min(h, 470) * dpr)]);
      }
    } catch (e) {}
    return h;
  }

  var pendingClear = 0;
  var PIN = '<svg viewBox="0 0 24 24" width="9" height="9" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M12 17v5"/><path d="M9 3h6l-1 7 3 3v2H7v-2l3-3-1-7z"/></svg>';
  var PIN_ON = '<svg viewBox="0 0 24 24" width="9" height="9" fill="currentColor"><path d="M9 3h6l-1 7 3 3v2H7v-2l3-3-1-7z"/><path d="M12 17v5" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>';

  function render() {
    var list = $("list"), e = $("empty");
    var rows = (w.RC.cfg.rows || 4);
    $("cnt").textContent = fa(hist.length);
    var shown = ordered();   /* همه رندر می‌شوند؛ «تعداد ردیف» فقط ارتفاعِ پنجره را می‌دهد */
    fitHeight(rows);
    if (!shown.length) { list.innerHTML = ""; e.style.display = "flex"; return; }
    e.style.display = "none";
    var html = "";
    for (var i = 0; i < shown.length; i++) {
      var t = String(shown[i].t || "");
      var ix = (i + 1 < 10 ? "0" : "") + (i + 1);
      var isImg = !!shown[i].img;
      html += '<div class="it' + (shown[i].pin ? " on" : "") + (isImg ? " img" : "") + '" data-i="' + i + '" data-nodrag title="' + esc(t).slice(0, 240) + '">' +
        '<b class="ix">' + fa(ix) + '</b>' +
        (isImg ? '<img class="th" alt="" src="' + String(shown[i].th || "") + '">' : '') +
        '<span class="tx">' + esc(t.replace(/\s+/g, " ")) + '</span>' +
        '<button class="pn' + (shown[i].pin ? " on" : "") + '" data-pin="' + i + '" data-nodrag title="' +
          (shown[i].pin ? "برداشتن پین" : "پین به بالا") + '">' + (shown[i].pin ? PIN_ON : PIN) + '</button>' +
        '<button class="rm" data-rm="' + i + '" data-nodrag title="حذف">✕</button>' +
        '</div>';
    }
    list.innerHTML = html;
  }

  function copyAt(i) {
    var it = ordered()[i]; if (!it) return;
    if (rpc(it.img ? "clip.setimg" : "clip.set", [it.img || it.t])) {
      paused = 1;
      lastSeq = rpc("clip.seq") || lastSeq;
      var el = document.querySelector('.it[data-i="' + i + '"]');
      if (el) { el.classList.add("copied"); setTimeout(function () { el.classList.remove("copied"); }, 300); }
    }
  }
  function removeAt(i) {
    var arr = ordered(), it = arr[i]; if (!it) return;
    var k = hist.indexOf(it); if (k >= 0) hist.splice(k, 1);
    if (it.img) rpc("clip.rmimg", [it.img]);
    save(); render();
  }
  function pinAt(i) {
    var arr = ordered(), it = arr[i]; if (!it) return;
    it.pin = it.pin ? 0 : 1;
    save(); render();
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

  /* ── عکس‌های کلیپ‌بورد (غیرمتنی) ─────────────────────────────────────── */
  var IMG_MAX = 1600, IMG_KEEP = 50;
  function imgOn() { return String(sget("img", "1")) !== "0"; }

  function dibToCanvas(b64, w, h) {
    var bin = atob(b64), n = bin.length, u8 = new Uint8Array(n), i;
    for (i = 0; i < n; i++) u8[i] = bin.charCodeAt(i);
    if (n < 40) return null;
    var dv = new DataView(u8.buffer);
    var biSize = dv.getUint32(0, true);
    var bw = dv.getInt32(4, true), bh = dv.getInt32(8, true);
    var bits = dv.getUint16(14, true), comp = dv.getUint32(16, true);
    var clr = dv.getUint32(32, true);
    var W = w || Math.abs(bw), H = h || Math.abs(bh);
    if (!W || !H || (bits !== 32 && bits !== 24)) return null;
    var off = biSize;
    if (comp === 3 && biSize === 40) off += 12;
    if (clr) off += clr * 4;
    var stride = (((W * bits / 8) + 3) >> 2) << 2;
    if (off + stride * H > n + 4) return null;
    var cv = document.createElement("canvas"); cv.width = W; cv.height = H;
    var ctx = cv.getContext("2d"), imgd = ctx.createImageData(W, H), d = imgd.data;
    var px = bits === 32 ? 4 : 3;
    for (var y = 0; y < H; y++) {
      var sy = bh < 0 ? y : (H - 1 - y), row = off + sy * stride;
      for (var x = 0; x < W; x++) {
        var p = row + x * px, q = (y * W + x) * 4;
        d[q] = u8[p + 2]; d[q + 1] = u8[p + 1]; d[q + 2] = u8[p];
        d[q + 3] = px === 4 ? u8[p + 3] : 255;
      }
    }
    ctx.putImageData(imgd, 0, 0);
    return cv;
  }

  function imgSave(src, W0, H0) {
    var sc = Math.min(1, IMG_MAX / Math.max(W0, H0));
    var W = Math.max(1, Math.round(W0 * sc)), H = Math.max(1, Math.round(H0 * sc));
    var cv = document.createElement("canvas"); cv.width = W; cv.height = H;
    cv.getContext("2d").drawImage(src, 0, 0, W, H);
    var t = document.createElement("canvas");
    t.width = 40; t.height = Math.max(1, Math.round(40 * H / Math.max(1, W)));
    t.getContext("2d").drawImage(cv, 0, 0, t.width, t.height);
    var thumb = t.toDataURL("image/jpeg", 0.5);
    var full = cv.toDataURL("image/png").split(",")[1];
    var name = "i_" + Date.now() + ".png";
    if (!rpc("clip.savepng", [name, full])) return;
    imgAdd({ t: "تصویر " + W0 + "×" + H0, ts: Date.now(), pin: 0, img: name, th: thumb, iw: W0, ih: H0 });
  }

  function imgAdd(it) {
    var i;
    for (i = 0; i < hist.length; i++) if (hist[i].img && hist[i].th === it.th) return;
    hist.unshift(it);
    var imgs = [];
    for (i = 0; i < hist.length; i++) if (hist[i].img) imgs.push(hist[i]);
    while (imgs.length > IMG_KEEP) {
      var old = imgs.pop(), p = hist.indexOf(old);
      if (p >= 0) hist.splice(p, 1);
      rpc("clip.rmimg", [old.img]);
    }
    save(); render();
  }

  function imgTick() {
    if (!imgOn()) return;
    var r = rpc("clip.img", []);
    if (!r || !r.data) return;
    if (r.kind === "png") {
      var im = new Image();
      im.onload = function () { imgSave(im, im.naturalWidth, im.naturalHeight); };
      im.src = "data:image/png;base64," + r.data;
      return;
    }
    var cv = dibToCanvas(r.data, r.w, r.h);
    if (cv) imgSave(cv, r.w || cv.width, r.h || cv.height);
  }

  window.ghClipNow = function () { try { tickClip(); } catch (e) { } };
function tickClip() {
    var seq = rpc("clip.seq");
    if (seq == null) return;
    if (lastSeq < 0) { lastSeq = seq; return; }
    if (seq === lastSeq) return;
    lastSeq = seq;
    if (paused) { paused = 0; return; }
    var txt = rpc("clip.get");
    if (txt) { add(txt); return; }
    imgTick();
  }

  var lastCfg = "";
  function tickCfg() {
    w.RC.load();
    var k = w.RC.key();
    if (k !== lastCfg) {
      lastCfg = k;
      applyTheme();
      render();
      try { window.RC = w.RC; } catch (e) { }
      ghApplyLook();
      var cc = (w.RC && w.RC.cfg) || {};
      var cwv = parseInt(cc.cw || 0, 10) || 176;
      ghFitWindow(cwv, 25 + (parseInt(cc.rows || 4, 10)) * 20);
    }
  }

  /* همهٔ کلیک‌ها اینجا: ردیف = کپی، ✕ = حذف، ✕ هدر = پاک‌کردن (دو مرحله‌ای) */
  function onClick(ev) {
    var t = ev.target, up = function (el, sel) { return el && el.closest ? el.closest(sel) : null; };
    var rm = up(t, ".rm");
    if (rm) { ev.stopPropagation(); removeAt(parseInt(rm.getAttribute("data-rm"), 10)); return; }
    var pn = up(t, ".pn");
    if (pn) { ev.stopPropagation(); pinAt(parseInt(pn.getAttribute("data-pin"), 10)); return; }
    if (up(t, "#clr")) { ev.stopPropagation(); clearAll(); return; }
    var it = up(t, ".it");
    if (it) copyAt(parseInt(it.getAttribute("data-i"), 10));
  }

  w.init = function () {
    w.RC.load(); lastCfg = w.RC.key();
    load(); applyTheme(); render();
    document.body.addEventListener("click", onClick, true);
    setInterval(tickClip, 2500);
    setInterval(tickCfg, 1000);
    tickClip();
  };
})(window);
