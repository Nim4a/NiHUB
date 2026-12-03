/* کلیپ‌بورد NiHUB — تاریخچهٔ کلیپ‌بورد، با پین و ستینگ رنگ/پس‌زمینه.
   خواندن/نوشتن کلیپ‌بورد از میزبان است (RPC: clip.get/set/seq). */
(function (w) {
  "use strict";
  window.onerror = function (m, s, l) {
    try { if (w.__ghRpc) w.__ghRpc("log", ["NC_ERR " + m + " @" + l]); } catch (e) {}
  };

  var MAX = 40;
  var hist = [];                 /* [{t, ts, pin}] */
  var lastSeq = -1, paused = 0;

  /* شفافیتِ درست: آلفای *پس‌زمینه* عوض می‌شود، نه opacity کلِ صفحه ⇒ متن شارپ
     می‌ماند و والپیپر از پشت کارت دیده می‌شود (هم‌رفتار با تقویم/Display Off). */
  function opAlpha() {
    var src = (typeof NC !== "undefined" && NC.cfg) ? NC.cfg : {};
    var v = parseInt((src.opacity == null ? "" : src.opacity), 10);
    if (!(v >= 40 && v <= 255)) v = 255;
    return v / 255;
  }
  function withAlpha(hex, a) {
    var h = String(hex || "#000").replace("#", "");
    if (h.length === 3) h = h[0]+h[0]+h[1]+h[1]+h[2]+h[2];
    var r = parseInt(h.substr(0,2),16)||0, g = parseInt(h.substr(2,2),16)||0, b = parseInt(h.substr(4,2),16)||0;
    return "rgba(" + r + "," + g + "," + b + "," + a.toFixed(3) + ")";
  }
  var $ = function (id) { return document.getElementById(id); };
  var FA = "۰۱۲۳۴۵۶۷۸۹";
  var PIN_OUT = '<svg viewBox="0 0 24 24" width="10" height="10" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 3h6"/><path d="M10 3v6.5L7.5 13h9L14 9.5V3"/><path d="M12 13v7.5"/></svg>';
  var PIN_ON = '<svg viewBox="0 0 24 24" width="8" height="8" fill="currentColor"><path d="M16.9 2.3a1 1 0 0 0-1.4 0l-1.1 1.1-.1.1-5.3 1.9a1 1 0 0 0-.4.2L5.3 8.9a1 1 0 0 0 0 1.4l3 3-3.5 3.5a1 1 0 1 0 1.4 1.4l3.5-3.5 3 3a1 1 0 0 0 1.5-.1l3.3-3.3a1 1 0 0 0 .2-.4l1.9-5.3.1-.1 1.1-1.1a1 1 0 0 0 0-1.4z"/></svg>';
  var X_SVG = '<svg viewBox="0 0 24 24" width="9" height="9" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>';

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
  function sget(k, dflt) { try { return System.Gadget.Settings.readString(k, dflt); } catch (e) { return dflt; } }
  function sset(k, v) { try { System.Gadget.Settings.writeString(k, v); } catch (e) {} }

  function load() {
    try {
      var raw = sget("hist", "");
      hist = raw ? JSON.parse(raw) : [];
      if (!(hist instanceof Array)) hist = [];
    } catch (e) { hist = []; }
    for (var i = 0; i < hist.length; i++) hist[i].pin = hist[i].pin ? 1 : 0;
  }
  function save() { sset("hist", JSON.stringify(hist.slice(0, MAX + 20))); }

  function esc(s) {
    return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }

  /* پین‌ها بالا، بقیه به ترتیب زمان */
  function ordered() {
    var p = [], o = [];
    for (var i = 0; i < hist.length; i++) (hist[i].pin ? p : o).push(hist[i]);
    p.sort(function (a, b) { return b.ts - a.ts; });
    return p.concat(o);
  }

  function toast(msg) {
    var t = $("toast");
    t.textContent = msg; t.className = "on";
    clearTimeout(t.__h); t.__h = setTimeout(function () { t.className = ""; }, 1000);
  }

  function applyTheme() {
    var p = w.NC.palette(), b = p.bg, r = document.documentElement.style, dark = b.fg === "#eaf1f8" || b.fg === "#f2f4f7" || b.fg === "#e8f0fb";
    r.setProperty("--bg", withAlpha(b.c, opAlpha()));
    r.setProperty("--bg2", b.c2);
    r.setProperty("--fg", b.fg);
    r.setProperty("--fg2", b.fg2);
    r.setProperty("--line", b.line);
    r.setProperty("--acc", p.acc);
    r.setProperty("--row", dark ? "rgba(255,255,255,.035)" : "rgba(17,24,38,.045)");
    r.setProperty("--rowh", dark ? "rgba(74,222,128,.10)" : "rgba(17,24,38,.08)");
    r.setProperty("--rowb", dark ? "rgba(74,222,128,.22)" : "rgba(17,24,38,.16)");
    r.setProperty("--pin-bg", dark ? "rgba(74,222,128,.10)" : "rgba(17,24,38,.07)");
    r.setProperty("--pin-b", p.acc);
  }

  function render() {
    var list = $("list"), e = $("empty"), arr = ordered();
    $("cnt").textContent = fa(hist.length);
    if (!arr.length) { list.innerHTML = ""; e.style.display = "block"; return; }
    e.style.display = "none";
    var html = "";
    for (var i = 0; i < arr.length; i++) {
      var t = String(arr[i].t || "");
      html += '<div class="it' + (arr[i].pin ? " pinned" : "") + '" data-i="' + i + '" data-nodrag title="' + esc(t).slice(0, 300) + '">' +
        '<button class="pn' + (arr[i].pin ? " on" : "") + '" data-pin="' + i + '" title="' + (arr[i].pin ? "برداشتن پین" : "پین به بالای لیست") + '">' + (arr[i].pin ? PIN_ON : PIN_OUT) + '</button>' +
        '<span class="tx">' + esc(t) + '</span>' +
        '<button class="rm" data-rm="' + i + '" title="حذف">' + X_SVG + '</button>' +
        '</div>';
    }
    list.innerHTML = html;
  }

  function copyAt(idx) {
    var arr = ordered(), it = arr[idx];
    if (!it) return;
    if (rpc("clip.set", [it.t])) {
      paused = 1;
      lastSeq = rpc("clip.seq") || lastSeq;
      var el = document.querySelector('.it[data-i="' + idx + '"]');
      if (el) { el.classList.add("copied"); setTimeout(function () { el.classList.remove("copied"); }, 260); }
      toast("کپی شد");
    } else toast("کپی نشد");
  }

  function pinAt(idx) {
    var arr = ordered(), it = arr[idx];
    if (!it) return;
    it.pin = it.pin ? 0 : 1;
    save(); render();
    toast(it.pin ? "پین شد" : "پین برداشته شد");
  }

  function add(text) {
    text = String(text || "");
    if (!text.trim()) return;
    if (text.length > 4000) text = text.slice(0, 4000);
    for (var i = 0; i < hist.length; i++) {
      if (hist[i].t === text) {
        if (i === 0 || hist[i].pin) return;      /* تکراری و پین‌شده → جابه‌جا نشود */
        hist.splice(i, 1);
        break;
      }
    }
    hist.unshift({ t: text, ts: Date.now(), pin: 0 });
    if (hist.length > MAX + 20) hist.length = MAX + 20;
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
    w.NC.load();
    var k = w.NC.key();
    if (k !== lastCfg) { lastCfg = k; applyTheme(); }
  }

  /* ── پنل تنظیمات درون‌کارتی ─────────────────────────────────────────── */
  function buildPanel() {
    var a = $("spAcc"), b = $("spBg"), i, e;
    a.innerHTML = ""; b.innerHTML = "";
    for (i = 0; i < w.NC.ACC.length; i++) {
      e = document.createElement("i");
      e.setAttribute("data-k", "acc"); e.setAttribute("data-i", i); e.setAttribute("data-nodrag", "");
      e.title = w.NC.ACC[i].n; e.style.background = w.NC.ACC[i].c;
      a.appendChild(e);
    }
    /* چیپ پس‌زمینه با نامِ خودش: رنگ‌های تیره بدون اسم یک‌شکل دیده می‌شدند. */
    for (i = 0; i < w.NC.BG.length; i++) {
      var g = w.NC.BG[i];
      e = document.createElement("i");
      e.setAttribute("data-k", "bg"); e.setAttribute("data-i", i); e.setAttribute("data-nodrag", "");
      e.title = g.n;
      e.style.background = "linear-gradient(180deg," + g.c + "," + g.c2 + ")";
      e.style.color = g.fg;
      e.textContent = g.n;
      b.appendChild(e);
    }
    var pick = function (ev) {
      var t = ev.currentTarget || ev.target;
      var k = t.getAttribute("data-k"), i = parseInt(t.getAttribute("data-i"), 10);
      try { rpc("log", ["NC_CLICK " + (k || "?") + "=" + i + " tag=" + t.tagName]); } catch (e) {}
      if (!k || isNaN(i)) return;
      w.NC.set(k, i);
      w.NC.load(); lastCfg = w.NC.key(); applyTheme(); markPanel();
      /* ۱) لاگ برای عیب‌یابی ۲) تأیید تمام‌صفحه ۳) بستن پنل */
      try { rpc("log", ["NC_PICK " + k + "=" + i]); } catch (e) {}
      var dn = $("spDone");
      if (dn) {
        dn.innerHTML = "<div><b>✓</b>" + (k === "acc" ? "رنگ" : "پس‌زمینه") + ": " +
          w.NC[k === "acc" ? "ACC" : "BG"][i].n + "</div>";
        dn.className = "on";
      }
      clearTimeout(w.__spClose);
      w.__spClose = setTimeout(function () { if (dn) dn.className = ""; openPanel(false); }, 750);
    };
    /* هندلر روی هر سواچ (نه فقط کانتینر): کلیک روی حاشیهٔ شبکه هم بگیرد */
    var attach = function (root) {
      var kids = root.children, ix;
      for (ix = 0; ix < kids.length; ix++) kids[ix].onclick = pick;
    };
    attach(a); attach(b);
  }

  function markPanel() {
    var i, d = document.querySelectorAll("#spAcc i"), c = document.querySelectorAll("#spBg i");
    for (i = 0; i < d.length; i++) d[i].className = (i === w.NC.cfg.acc ? "on" : "");
    for (i = 0; i < c.length; i++) c[i].className = (i === w.NC.cfg.bg ? "on" : "");
    if ($("spPct")) $("spPct").textContent = fa(pctCur) + "٪";
    $("accN").textContent = "— " + w.NC.ACC[w.NC.cfg.acc].n;
    $("bgN").textContent = "— " + w.NC.BG[w.NC.cfg.bg].n;
  }

  /* اندازه: همان اسلایدری که در ستینگ قبلی کار می‌کرد — size.pct + reportSize.
     کلیک‌های ساده پیام resize نمی‌فرستادند، پس بعد از ریلود پنجره جمع می‌شد. */
  var pctCur = 140;
  function applyPct(v, report) {
    pctCur = Math.max(75, Math.min(150, Math.round(v)));
    sset("pct", "" + pctCur);
    rpc("size.pct", [pctCur]);
    if ($("spRange")) $("spRange").value = "" + pctCur;
    if ($("spPct")) $("spPct").textContent = fa(pctCur) + "٪";
    if (report) setTimeout(function () { try { window.dispatchEvent(new Event("resize")); } catch (e) {} }, 90);
  }

  function openPanel(on) {
    var p = $("setP");
    if (on === undefined) on = !p.className || p.className.indexOf("on") < 0;
    if (on) { buildPanel(); markPanel(); p.className = "on"; } else { p.className = ""; }
  }

  w.init = function () {
    try { System.Gadget.settingsUI = "settings.html"; } catch (e) {}
    w.NC.load();
    lastCfg = w.NC.key();
    applyTheme();
    load(); render();
    lastSeq = rpc("clip.seq") || 0;

    document.addEventListener("click", function (ev) {
      var t = ev.target;
      var pin = t.closest ? t.closest(".pn") : null;
      if (pin) { ev.stopPropagation(); pinAt(parseInt(pin.getAttribute("data-pin"), 10)); return; }
      var rm = t.closest ? t.closest(".rm") : null;
      if (rm) { ev.stopPropagation(); var i = parseInt(rm.getAttribute("data-rm"), 10); var arr = ordered(); if (arr[i]) { var it = arr[i]; it.__del = 1; hist = hist.filter(function (x) { return x !== it; }); save(); render(); } return; }
      var row = t.closest ? t.closest(".it") : null;
      if (!row) return;
      copyAt(parseInt(row.getAttribute("data-i"), 10));
    });

    $("clr").onclick = function () {
      var keep = hist.filter(function (x) { return x.pin; });
      if (hist.length === keep.length) { toast("چیزی برای پاک‌کردن نیست"); return; }
      hist = keep; save(); render(); toast("پاک شد");
    };

    $("spBack").onclick = function () { openPanel(false); };
    if ($("spPct")) $("spPct").textContent = fa(pctCur) + "٪";
    /* mousedown (نه click): اگر کلیک به هر دلیل گم شود، ماؤس‌داون همیشه می‌رسد
       — عناصر nodrag هستند، پس پنجره کشیده نمی‌شود. */
    var bind = function (el, dir) {
      if (!el) return;
      var go = function (ev) {
        if (ev) { ev.preventDefault(); ev.stopPropagation(); }
        try { rpc("log", ["NC_SIZE " + dir]); } catch (e) {}
        setPct(dir);
        return false;
      };
      el.onmousedown = go;
      el.onclick = function (ev) { if (ev) ev.stopPropagation(); return false; };
    };
    var p0 = parseInt((w.__GH && w.__GH.pct) || sget("pct", "140"), 10);
    pctCur = (isNaN(p0) || p0 < 75 || p0 > 150) ? 140 : p0;
    if ($("spRange")) {
      $("spRange").value = "" + pctCur;
      $("spRange").oninput = function () { applyPct(this.value, true); };
      $("spRange").onchange = function () { applyPct(this.value, true); };
    }
    if ($("spPct")) $("spPct").textContent = fa(pctCur) + "٪";
    if ($("spSize")) {
      $("spSize").onmousedown = function (ev) {
        if (ev) { ev.preventDefault(); ev.stopPropagation(); }
        try { System.Gadget.showSettings(); } catch (e) { rpc("settings.show", []); }
        return false;
      };
    }

    /* چرخ‌دندهٔ نوار کنترل NiHUB این پنل را باز می‌کند، نه پنجرهٔ جدا. */
    w.__ghInlineSettings = function () { openPanel(); };

    setInterval(tickClip, 700);
    setInterval(tickCfg, 1500);
  };
})(window);
