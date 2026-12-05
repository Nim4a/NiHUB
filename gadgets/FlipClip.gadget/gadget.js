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
  function fitHeight(rows) {
    var h = 62 + rows * 22;
    var cap = 340; if (h > cap) h = cap;
    try { document.body.style.height = h + "px";
          var f = document.getElementById("frame"); if (f) f.style.height = h + "px"; } catch (e) {}
    try {
      var cur = window.innerHeight || 0;
      if (w.__ghRpc && (h !== lastWinH || Math.abs(cur - h) > 2)) {
        lastWinH = h;
        var dpr = window.devicePixelRatio || 1;
        w.__ghRpc("win.size", [Math.round(148 * dpr), Math.round(h * dpr)]);
      }
    } catch (e) {}
    return h;
  }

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
      html += '<div class="row' + fl + '" data-i="' + i + '" data-nodrag title="' + esc(t).slice(0, 240) + '">' +
          '<span class="nm"><b class="ix">' + fa(ix) + '</b></span>' +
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
    if (rpc("clip.set", [it.t])) {
      paused = 1;
      lastSeq = rpc("clip.seq") || lastSeq;
      var el = document.querySelector('.row[data-i="' + i + '"]');
      if (el) { el.classList.add("copied"); setTimeout(function () { el.classList.remove("copied"); }, 300); }
    }
  }
  function removeAt(i) {
    var arr = ordered(), it = arr[i]; if (!it) return;
    var k = hist.indexOf(it); if (k >= 0) hist.splice(k, 1);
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
    if (k !== lastCfg) { lastCfg = k; applyTheme(); render(); }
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
    setInterval(tickClip, 1200);
    setInterval(tickCfg, 1000);
    tickClip();
  };
})(window);
