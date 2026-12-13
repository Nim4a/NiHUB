/* RetroClip — کلیپ‌بورد فشردهٔ رترو. تاریخچهٔ کلیپ‌بورد از میزبان (RPC: clip.get/set/seq). */
(function (w) {
  "use strict";
  window.onerror = function (m, s, l) {
    try { if (w.__ghRpc) w.__ghRpc("log", ["RC_ERR " + m + " @" + l]); } catch (e) {}
  };

  var MAX = 200;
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

  function shade(h, amt) {                        /* روشن/تیره‌کردنِ سادهٔ هگز */
    var s = String(h || "").replace("#", "");
    if (s.length === 3) s = s[0]+s[0]+s[1]+s[1]+s[2]+s[2];
    function c2(i) {
      var v = parseInt(s.substr(i,2),16)||0;
      v = amt >= 0 ? v + (255-v)*amt : v*(1+amt);
      return Math.max(0, Math.min(255, Math.round(v)));
    }
    function hx(v){ return ("0"+v.toString(16)).slice(-2); }
    return "#" + hx(c2(0)) + hx(c2(2)) + hx(c2(4));
  }

  function hex2rgba(h, a) {                      /* #rrggbb + آلفا ⇒ rgba() */
    var s = String(h || "").replace("#", "");
    if (s.length === 3) s = s[0]+s[0]+s[1]+s[1]+s[2]+s[2];
    var r = parseInt(s.substr(0,2),16)||0, g = parseInt(s.substr(2,2),16)||0, b = parseInt(s.substr(4,2),16)||0;
    return "rgba(" + r + "," + g + "," + b + "," + a + ")";
  }

  function applyTheme() {
    var p = w.RC.palette(), b = p.bg, r = document.documentElement.style;
    var dark = w.RC.isDark(b.c);
    var a = parseInt((w.RC.cfg.opacity == null ? "" : w.RC.cfg.opacity), 10);
    if (!(a >= 40 && a <= 255)) a = 255;
    r.setProperty("--alpha", (a / 255).toFixed(3));
    r.setProperty("--body1", b.c);
    r.setProperty("--body2", b.c2);
    r.setProperty("--body3", b.c2);
    /* شفافیت روی «بدنه» می‌نشیند، نه روی محتوا: کارت‌ها و متن شارپ می‌مانند */
    var af = (a / 255);
    r.setProperty("--body1a", hex2rgba(b.c, af));
    r.setProperty("--body2a", hex2rgba(b.c2, af));
    r.setProperty("--body3a", hex2rgba(b.c2, af));
    /* سبزهای پنل/هدر: اگر کاربر گزینهٔ مستقل انتخاب کرده باشد، از آن؛ وگرنه هم‌رنگِ پس‌زمینه */
    var pn = (w.RC.palette().pn) || {};
    var p1 = pn.pan1 || b.pan1 || (dark ? "#3a3f3a" : "#a6b39b");
    var p2 = pn.pan2 || b.pan2 || (dark ? "#2f342f" : "#93a288");
    var p3 = pn.pan3 || b.pan3 || (dark ? "#272b27" : "#829174");
    r.setProperty("--pan1", p1);
    r.setProperty("--pan2", p2);
    r.setProperty("--pan3", p3);
    r.setProperty("--hd1", shade(p3, -.30));
    r.setProperty("--hd2", shade(p3, -.38));
    r.setProperty("--hd3", shade(p3, -.45));
    /* ردیف‌ها از رنگِ انتخابیِ کاربر ساخته می‌شوند تا تغییرِ پس‌زمینه همه‌جا دیده شود */
    /* دو نیمهٔ کارت تقریباً هم‌رنگ (تفاوتِ کم) تا شبیهِ جدول نشود */
    r.setProperty("--cardT",  dark ? shade(b.c,  .10) : shade(b.c, .34));
    r.setProperty("--cardT2", dark ? shade(b.c,  .08) : shade(b.c, .30));
    r.setProperty("--cardB",  dark ? shade(b.c2, .07) : shade(b.c, .28));
    r.setProperty("--cardB2", dark ? shade(b.c2, .05) : shade(b.c, .25));
    r.setProperty("--ink", dark ? "#f0efe9" : "#23231f");
    r.setProperty("--acc", p.acc);
    /* اگر لهجه روشن است (سفید/کرم) سایهٔ شماره‌ها تیره شود تا خوانا بماند */
    var accLum = (function (h) {
      var s = String(h||"").replace("#",""); if (s.length===3) s=s[0]+s[0]+s[1]+s[1]+s[2]+s[2];
      var R=parseInt(s.substr(0,2),16)||0, G=parseInt(s.substr(2,2),16)||0, B=parseInt(s.substr(4,2),16)||0;
      return (R*299+G*587+B*114)/1000;
    })(p.acc);
    r.setProperty("--accShadow", accLum > 150 ? "0 1px 0 rgba(0,0,0,.45)" : "0 1px 0 rgba(255,255,255,.55)");
    /* --fg/--fg2 برای سازگاری با بقیهٔ کد */
    r.setProperty("--fg", b.fg); r.setProperty("--fg2", b.fg2); r.setProperty("--line", b.line);
  }

  var pendingClear = 0;
  var PIN = '<svg viewBox="0 0 24 24" width="9" height="9" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M12 17v5"/><path d="M9 3h6l-1 7 3 3v2H7v-2l3-3-1-7z"/></svg>';
  var PIN_ON = '<svg viewBox="0 0 24 24" width="9" height="9" fill="currentColor"><path d="M9 3h6l-1 7 3 3v2H7v-2l3-3-1-7z"/><path d="M12 17v5" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>';

  var PIN = '<svg viewBox="0 0 24 24" width="9" height="9" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M12 17v5"/><path d="M9 3h6l-1 7 3 3v2H7v-2l3-3-1-7z"/></svg>';
  var PIN_ON = '<svg viewBox="0 0 24 24" width="9" height="9" fill="currentColor"><path d="M9 3h6l-1 7 3 3v2H7v-2l3-3-1-7z"/><path d="M12 17v5" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>';
  var freshTop = 0;                       /* بُردِ تازه ⇒ کارتِ اول با «ورق خوردن» می‌افتد */

  /* ارتفاع: هدر ۲۴ + هر ردیف ۲۴ + نوارِ پایین/پایه */

  /* ── اعمالِ «عرض» و «تعداد ردیف» ────────────────────────────────────
     ۱) داخلِ خودِ کارت: عرضِ کارت = cw و ارتفاعِ دیدِ لیست = rows ردیف
        (اثرِ فوری، حتی اگر میزبان اندازه را عوض نکند).
     ۲) پنجره: یک‌بار win.fit با تصحیحِ یک‌مرحله‌ای (زومِ وب‌ویو). */
  var lastFit = "";
  function applyLook() {
    try {
      var c = (window.RC && window.RC.cfg) || {};
      var cw = parseInt(c.cw || 0, 10) || 148;
      var rows = Math.max(2, Math.min(20, parseInt(c.rows || 4, 10) || 4));
      var box = document.querySelector("#board") || document.querySelector("#frame") || document.querySelector("#card");
      if (box) { box.style.width = cw + "px"; box.style.margin = "0 auto"; }
      var list = document.getElementById("wins") || document.getElementById("list") || document.getElementById("rows");
      if (list) { list.style.maxHeight = (rows * 24) + "px";   /* گامِ واقعیِ ردیف‌ها ۲۴px است، نه ۲۲ */ list.style.overflowY = "auto"; }
    } catch (e) { }
  }
  /* ضریبِ واقعیِ نگاشتِ «درخواستِ CSS → innerWidth واقعی». یک‌بار اندازه
     گرفته می‌شود و کش می‌شود: قبلاً هر فیت دو مرحله‌ای بود (اول اشتباه،
     ۴۲۰ms بعد اصلاح) و پنجره لحظه‌ای جابه‌جا می‌شد — روی بعضی درایورها
     به‌شکل چشمک. حالا فقط یک درخواستِ درست می‌رود. */
  var fitK = { x: 0, y: 0 };
  function ghFitWindow(tw, th) {
    try {
      tw = Math.max(120, Math.round(tw));
      th = Math.max(90, Math.round(th));
      var send = function (w, h) {
        if (typeof window.__ghRpc === "function") window.__ghRpc("win.fit", [Math.round(w), Math.round(h)]);
      };
      if (fitK.x > 0.3 && fitK.y > 0.3) {
        /* ضریب معلوم است: مستقیم درست درخواست بده */
        var rw = Math.round(tw / fitK.x), rh = Math.round(th / fitK.y);
        var sig2 = tw + "x" + th + "@" + rw + "x" + rh;
        if (sig2 === lastFit) return;
        lastFit = sig2;
        send(rw, rh);
        return;
      }
      var sig = tw + "x" + th;
      if (sig === lastFit) return;
      lastFit = sig;
      send(tw, th);
      /* یادگیریِ ضریب با یک اصلاحِ یک‌باره (بعدش فقط درخواستِ درست می‌رود) */
      setTimeout(function () {
        try {
          var kx = (window.innerWidth || tw) / tw, ky = (window.innerHeight || th) / th;
          if (kx > 0.3 && ky > 0.3) {
            fitK.x = kx; fitK.y = ky;
            if (Math.abs(kx - 1) > 0.02 || Math.abs(ky - 1) > 0.02) send(tw / kx, th / ky);
          }
        } catch (e) { }
      }, 420);
    } catch (e) { }
  }
  window.ghFitWindow = ghFitWindow;
  window.ghApplyLook = applyLook;
  window.ghApplyLook = ghApplyLook;



  /* ارتفاع: کارت با CSS کلِ پنجره را پر می‌کند (height:100%)؛ صفحه هیچ
     اندازه‌ای به میزبان گزارش نمی‌کند تا حلقهٔ رشد/کوچک‌شدن شکل نگیرد. */
  function fitHeight(rows) { return 0; }

    /* پنجره که عوض می‌شود، کارت هم بلافاصله پر می‌شود (وگرنه بدنه در اندازهٔ
     قبلی گیر می‌کند و پایینِ ویجت خالی می‌ماند). */
function ordered() {
    var p = [], o = [], i;
    for (i = 0; i < hist.length; i++) (hist[i].pin ? p : o).push(hist[i]);
    p.sort(function (a, b) { return b.ts - a.ts; });
    o.sort(function (a, b) { return b.ts - a.ts; });
    return p.concat(o);
  }

  function render() {
    var wins = $("wins"), e = $("empty");
    var rows = (w.RC.cfg.rows || 4);
    $("cnt").textContent = fa(hist.length);
    var shown = ordered();                 /* همهٔ موارد رندر می‌شوند و لیست اسکرول می‌خورد؛
                                              «تعداد ردیف» فقط ارتفاعِ پنجره را تعیین می‌کند */
    fitHeight(rows);
    if (!shown.length) { wins.innerHTML = ""; e.style.display = "flex"; return; }
    e.style.display = "none";
    var html = "";
    for (var i = 0; i < shown.length; i++) {
      var t = String(shown[i].t || "");
      var ix = (i + 1 < 10 ? "0" : "") + (i + 1);
      var fl = (i === 0 && freshTop) ? " flipA" : "";
      var isImg = !!shown[i].img;
      html += '<div class="row' + fl + (isImg ? " img" : "") + '" data-i="' + i + '" data-nodrag title="' + esc(t).slice(0, 240) + '">' +
          '<span class="nm"><b class="ix">' + fa(ix) + '</b></span>' +
          (isImg ? '<img class="th" alt="" src="' + String(shown[i].th || "") + '">' : '') +
          '<span class="tx">' + esc(t.replace(/\s+/g, " ")) + '</span>' +
          '<button class="pin' + (shown[i].pin ? " on" : "") + '" data-pin="' + i + '" data-nodrag title="' +
            (shown[i].pin ? "برداشتن پین" : "پین به بالا") + '">' + (shown[i].pin ? PIN_ON : PIN) + '</button>' +
          '<button class="rm" data-rm="' + i + '" data-nodrag title="حذف">✕</button>' +
        '</div>';
    }
    wins.innerHTML = html;
    freshTop = 0;
  }

  function copyAt(i) {
    var it = ordered()[i]; if (!it) return;
    if (rpc(it.img ? "clip.setimg" : "clip.set", [it.img || it.t])) {
      paused = 1;
      lastSeq = rpc("clip.seq") || lastSeq;
      var el = document.querySelector('.row[data-i="' + i + '"]');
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
    var c = $("trash");
    if (!pendingClear) {                       /* دو مرحله‌ای؛ حالتِ تأیید باید دیده شود */
      pendingClear = 1;
      if (c) { c.classList.add("arm"); c.style.color = "#ff6b6b"; }
      clearTimeout(w.__rcClr);
      w.__rcClr = setTimeout(function () { pendingClear = 0;
        if (c) { c.classList.remove("arm"); c.style.color = ""; } }, 3000);
      return;
    }
    pendingClear = 0;
    if (c) { c.classList.remove("arm"); c.style.color = ""; }
    var kept = 0;                              /* پین‌شده‌ها می‌مانند */
    hist = hist.filter(function (x) { if (x.pin) { kept++; return true; } return false; });
    save(); render();
    if (kept && c) { c.title = "پاک شد؛ " + kept + " موردِ پین‌شده ماند"; }
  }

  function add(text) {
    text = String(text || "");
    if (!text.trim()) return;
    if (text.length > 4000) text = text.slice(0, 4000);
    for (var i = 0; i < hist.length; i++) if (hist[i].t === text) { hist.splice(i, 1); break; }
    hist.unshift({ t: text, ts: Date.now() });
    freshTop = 1;
    if (hist.length > MAX + 10) {              /* سقف، ولی پین‌ها هرگز بیرون نمی‌افتند */
      var keep = [], rest = [], k;
      for (k = 0; k < hist.length; k++) (hist[k].pin ? keep : rest).push(hist[k]);
      hist = keep.concat(rest.slice(0, Math.max(0, MAX + 10 - keep.length)));
      hist.sort(function (a, b) { return (b.ts || 0) - (a.ts || 0); });
    }
    save(); render();
  }

  /* ── عکس‌ها (غیرمتنی): DIB → canvas → PNG کوچک روی دیسک، بندانگشتی در فروشگاه ── */
  var IMG_MAX = 1600, IMG_KEEP = 50;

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
    if (comp === 3 && biSize === 40) off += 12;           /* ماسک‌ها بعد از هدرِ قدیمی */
    if (clr) off += clr * 4;
    var stride = (((W * bits / 8) + 3) >> 2) << 2;
    if (off + stride * H > n + 4) return null;
    var cv = document.createElement("canvas"); cv.width = W; cv.height = H;
    var ctx = cv.getContext("2d"), img = ctx.createImageData(W, H), d = img.data;
    var px = bits === 32 ? 4 : 3;
    for (var y = 0; y < H; y++) {
      var sy = bh < 0 ? y : (H - 1 - y), row = off + sy * stride;
      for (var x = 0; x < W; x++) {
        var p = row + x * px, q = (y * W + x) * 4;
        d[q] = u8[p + 2]; d[q + 1] = u8[p + 1]; d[q + 2] = u8[p];
        d[q + 3] = px === 4 ? u8[p + 3] : 255;
      }
    }
    ctx.putImageData(img, 0, 0);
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
    var thumb = t.toDataURL("image/jpeg", 0.5);           /* کوچک: در فروشگاه می‌ماند */
    var full = cv.toDataURL("image/png").split(",")[1];
    var name = "i_" + Date.now() + ".png";
    if (!rpc("clip.savepng", [name, full])) return;
    imgAdd({ t: "تصویر " + W0 + "×" + H0, ts: Date.now(), img: name, th: thumb, iw: W0, ih: H0 });
  }

  function imgAdd(it) {
    var i;
    for (i = 0; i < hist.length; i++) if (hist[i].img && hist[i].th === it.th) return;  /* همان عکس */
    hist.unshift(it);
    var imgs = [];
    for (i = 0; i < hist.length; i++) if (hist[i].img) imgs.push(hist[i]);
    while (imgs.length > IMG_KEEP) {                      /* سقفِ ۵۰ عکس */
      var old = imgs.pop(), p = hist.indexOf(old);
      if (p >= 0) hist.splice(p, 1);
      rpc("clip.rmimg", [old.img]);
    }
    save(); render();
  }

  function imgTick() {
    if (w.RC.cfg.img === 0) return;                        /* ثبتِ عکس خاموش است */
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
    imgTick();                          /* متن نبود ⇒ شاید عکس باشد */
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
      var cwv = parseInt(cc.cw || 0, 10) || 148;
      ghFitWindow(cwv, 78 + (parseInt(cc.rows || 4, 10)) * 24);
    }
  }

  /* همهٔ کلیک‌ها اینجا: ردیف = کپی، ✕ = حذف، ✕ هدر = پاک‌کردن (دو مرحله‌ای) */
  function onClick(ev) {
    var t = ev.target, up = function (el, sel) { return el && el.closest ? el.closest(sel) : null; };
    var rm = up(t, ".rm");
    if (rm) { ev.stopPropagation(); removeAt(parseInt(rm.getAttribute("data-rm"), 10)); return; }
    var pn = up(t, ".pin");
    if (pn) { ev.stopPropagation(); pinAt(parseInt(pn.getAttribute("data-pin"), 10)); return; }
    if (up(t, "#trash")) { ev.stopPropagation(); clearAll(); return; }
    var it = up(t, ".row");
    if (it) copyAt(parseInt(it.getAttribute("data-i"), 10));
  }

  w.init = function () {
    w.RC.load(); lastCfg = w.RC.key();
    load(); applyTheme(); render();
    document.addEventListener("click", onClick, true);   /* روی document تا از هندلرِ میزبان (data-nodrag) رد نشود */
    setTimeout(function () {
    try {
      var c0 = (w.RC && w.RC.cfg) || {};
      ghFitWindow(parseInt(c0.cw || 0, 10) || 148, 78 + (parseInt(c0.rows || 4, 10)) * 24);
    } catch (e) { }
  }, 1500);
  setInterval(tickClip, 2500);
    setInterval(tickCfg, 1000);
    tickClip();
  };
})(window);
