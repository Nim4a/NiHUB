/* NiMonitor — گجت مانیتور سیستم (CPU/GPU/RAM/NET) روی RPCهای میزبانِ هاب.
   داده‌ها: machine.perf (هسته‌ها + حافظه)، machine.net (نرخ شبکه)،
   machine.gpu (آمار کارت گرافیک). هیچ وابستگی بیرونی ندارد. */
(function () {
  "use strict";
  window.__ghOwnOpacity = true;

  var M = window.MON, $ = function (id) { return document.getElementById(id); };
  var rows = { cpu: null, gpu: null, ram: null, net: null };
  var coreEls = [];
  var samples = [];              /* بافر حلقه‌ای برای نمودار شبکه */
  var SAMPLES = 26;
  var lastKey = "", timer = 0, hostSet = false;
  var gpuBroken = false;         /* کارت پشتیبانی نمی‌کند ⇒ یک‌بار خاموشِ نمایشی */
  var t0 = Date.now();

  /* فونت فارسیِ وزیرمتن از خودِ میزبان (توکن در مسیر همین صفحه است) */
  function injectFont() {
    try {
      var tok = (location.pathname.split("/")[2] || "");
      var face = function (w, file) {
        return "@font-face{font-family:Vazirmatn;font-style:normal;font-weight:" + w +
          ";src:url('/m/font/" + file + "?t=" + encodeURIComponent(tok) + "') format('truetype');font-display:swap}";
      };
      var st = document.createElement("style");
      st.textContent = face(400, "regular.ttf") + face(500, "medium.ttf") + face(700, "bold.ttf");
      document.head.appendChild(st);
      document.documentElement.style.setProperty("--ui", "Vazirmatn");
    } catch (e) { }
  }

  function rpc(fn, args) {
    try { return window.__ghRpc ? window.__ghRpc(fn, args || []) : null; }
    catch (e) { return null; }
  }

  /* ── تم و اندازه‌ها ────────────────────────────────────────────────── */

  /* رنگ + آلفا برای شفافیت: هم #rrggbb و هم rgb()/rgba() را می‌فهمد.
     (پارسرِ فقط-hex روی «rgba(250,251,253,.94)» سبزِ (0,186,0) درمی‌آورد.) */
  function ghAlphaColor(c, op) {
    var v = parseInt(op, 10); if (!(v >= 40 && v <= 255)) v = 255;
    var a = v / 255;
    var str = String(c == null ? "" : c).trim();
    var m = str.match(/rgba?\(\s*([0-9.]+)\s*,\s*([0-9.]+)\s*,\s*([0-9.]+)/i);
    if (m) return "rgba(" + m[1] + "," + m[2] + "," + m[3] + "," + a.toFixed(3) + ")";
    var h = str.replace("#", "");
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    return "rgba(" + (parseInt(h.substr(0, 2), 16) || 0) + "," + (parseInt(h.substr(2, 2), 16) || 0) +
      "," + (parseInt(h.substr(4, 2), 16) || 0) + "," + a.toFixed(3) + ")";
  }

  function applyTheme() {
    var t = M.theme(), r = document.documentElement.style;
    r.setProperty("--bg", ghAlphaColor(t.bg, M.cfg.opacity));
    r.setProperty("--fg", t.fg);
    r.setProperty("--fg2", t.fg2);
    r.setProperty("--fg3", t.fg3);
    r.setProperty("--track", t.track);
    r.setProperty("--rad", "16px");
    /* تراکم: فاصله/فونت/ضخامت نوار */
    var d = parseInt(M.cfg.density, 10);
    var fs = d === 0 ? 9 : (d === 2 ? 12 : 10);
    r.setProperty("--fs", fs + "px");
    r.setProperty("--gap", (d === 0 ? 4 : (d === 2 ? 8 : 6)) + "px");
    r.setProperty("--pad", (d === 0 ? "5px 7px" : (d === 2 ? "11px 12px" : "8px 9px")));
    r.setProperty("--barh", (d === 0 ? 3 : (d === 2 ? 6 : 4)) + "px");
    r.setProperty("--warn", t.dark ? "#ff6b6b" : "#d92d20");
    for (var i = 0; i < M.MODS.length; i++) {
      var m = M.MODS[i];
      var el = rows[m];
      if (el) {
        el.style.setProperty("--acc", M.accentColor(m));
        el.hidden = !M.enabled(m);
      }
    }
    var any = false;
    for (var k = 0; k < M.MODS.length; k++) if (M.enabled(M.MODS[k])) any = true;
    $("off").hidden = any;
    $("spark-line").style.stroke = M.accentColor("net");
    $("spark-area").style.fill = M.accentColor("net");
  }

  var lastH = 0;
  function syncSize() {
    var card = $("card"), wrap = $("wrap");
    /* ارتفاع از خودِ محتوا؛ عرض ثابتِ پایه (بزرگ‌نمایی را میزبان ×pct می‌کند) */
    var w = M.BASE_W;
    var h = Math.ceil(card.getBoundingClientRect().height);
    if (!h || h < 24) h = M.BASE_H;
    wrap.style.width = w + "px";
    wrap.style.height = h + "px";
    document.body.style.width = w + "px";
    document.body.style.height = h + "px";
    card.style.width = w + "px";
    lastH = h;
  }

  /* ── ساختن نوار هسته‌ها ────────────────────────────────────────────── */
  function buildCores(n) {
    var box = $("cores");
    if (coreEls.length !== n) {
      box.innerHTML = "";
      coreEls = [];
      for (var i = 0; i < n; i++) {
        var wrap = document.createElement("span");
        wrap.className = "cg";
        var b = document.createElement("i");
        wrap.appendChild(b);
        box.appendChild(wrap);
        coreEls.push(b);
      }
      $("cpu-sub").textContent = n > 1 ? (M.fa(n) + " هسته") : "";
    }
    box.hidden = !(M.cfg.percore === "1" && n > 1);
  }

  /* ── به‌روزرسانی مقادیر ───────────────────────────────────────────── */
  function setBar(fillEl, valEl, pctVal, warnAt) {
    var p = Math.max(0, Math.min(100, Number(pctVal) || 0));
    fillEl.style.transform = "scaleX(" + (p / 100).toFixed(4) + ")";
    valEl.textContent = M.pct(p);
    valEl.className = "val" + (warnAt && p >= warnAt ? " warn" : "");
  }

  function drawSpark() {
    if (!samples.length) return;
    var max = 1;
    for (var i = 0; i < samples.length; i++) if (samples[i] > max) max = samples[i];
    var n = SAMPLES, step = 100 / (n - 1), pts = [];
    for (var j = 0; j < n; j++) {
      var v = samples[j] || 0;
      var x = 100 - j * step;                    /* RTL: تازه‌ترین در راست */
      var y = 13 - (v / max) * 11.5;
      pts.push(x.toFixed(1) + "," + y.toFixed(1));
    }
    $("spark-line").setAttribute("d", "M" + pts.join(" L"));
    $("spark-area").setAttribute("d", "M" + pts.join(" L") + " L0,14 L100,14 Z");
  }

  function tick() {
    if (document.visibilityState === "hidden") return;

    /* CPU + RAM */
    var perf = rpc("machine.perf", []);
    if (perf && perf.cores) {
      var tot = 0, hi = 0;
      for (var i = 0; i < perf.cores.length; i++) {
        var u = Number(perf.cores[i].usage) || 0;
        tot += u;
        if (u > hi) hi = u;
        if (coreEls[i]) {
          coreEls[i].style.transform = "scaleX(" + Math.max(0.02, Math.min(1, u / 100)).toFixed(3) + ")";
          coreEls[i].className = (u >= 60 ? "hi" : "");
        }
      }
      var avg = perf.cores.length ? tot / perf.cores.length : 0;
      if (M.enabled("cpu")) {
        buildCores(perf.cores.length);
        setBar($("cpu-fill"), $("cpu-val"), avg, 85);
      }
      if (M.enabled("ram")) {
        var used = Number(perf.usedMB) || 0, total = Number(perf.totalMB) || 1;
        var rp = (used / total) * 100;
        setBar($("ram-fill"), $("ram-val"), rp, 90);
        $("ram-sub").innerHTML = "<b>" + M.gb(used) + "</b> / " + M.gb(total);
      }
      if (!hostSet && perf.host) {
        $("host").textContent = perf.host;
        hostSet = true;
      }
    }

    /* GPU (اگر روشن باشد و کارت پشتیبانی کند) */
    if (M.enabled("gpu") && !gpuBroken) {
      var g = rpc("machine.gpu", []);
      if (!g || g.util === undefined || g.util === null) {
        gpuBroken = true;
        rows.gpu.hidden = true;
        syncSize();
      } else {
        var st = [];
        if (g.tempC > 0) st.push(M.fa(Math.round(g.tempC)) + "°C");
        if (g.memTotalMB) st.push(M.gb(g.memUsedMB) + " / " + M.gb(g.memTotalMB));
        $("gpu-sub").innerHTML = st.join(" · ");
        $("gpu-sub").style.direction = "ltr";   /* عدد/اسلش در RTL جابه‌جا می‌شود */
        setBar($("gpu-fill"), $("gpu-val"), g.util, 90);
      }
    }

    /* شبکه */
    if (M.enabled("net")) {
      var n = rpc("machine.net", []);
      if (n) {
        var rx = Number(n.rx) || 0, tx = Number(n.tx) || 0;
        $("net-rx").innerHTML = "↓ <b>" + M.bytes(rx) + "/s</b>";
        $("net-tx").innerHTML = "↑ <b>" + M.bytes(tx) + "/s</b>";
        samples.unshift(rx + tx);
        while (samples.length > SAMPLES) samples.pop();
        drawSpark();
      }
    }

    /* نشانگر زنده: اگر خروجی تهی بود، خاکستری */
    var ok = !!(perf && perf.cores);
    $("live").className = "dot" + (ok ? "" : " idle");

    /* ارتفاع ممکن است بعد از بار شدن فونت یا تغییر متن‌ها عوض شود؛ اگر با آنچه
       به میزبان گزارش داده‌ایم فرق کند، دوباره گزارش می‌شود (وگرنه پایینِ گجت
       کات می‌خورد). */
    var ch = Math.ceil($("card").getBoundingClientRect().height);
    if (ch && ch !== lastH) syncSize();
  }

  /* ── راه‌اندازی ────────────────────────────────────────────────────── */
  function schedule() {
    if (timer) clearInterval(timer);
    var s = parseInt(M.cfg.interval, 10) || 2;
    timer = setInterval(tick, Math.max(1, s) * 1000);
  }

  function init() {
    if (!$("card")) return;                    /* در صفحهٔ ستینگ اجرا نشود */
    rows.cpu = document.querySelector('.row[data-m="cpu"]');
    rows.gpu = document.querySelector('.row[data-m="gpu"]');
    rows.ram = document.querySelector('.row[data-m="ram"]');
    rows.net = document.querySelector('.row[data-m="net"]');

    injectFont();
    try {
      if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { setTimeout(syncSize, 10); });
    } catch (e) { }
    M.load();
    lastKey = M.key();
    applyTheme();
    buildCores(1);
    tick();
    syncSize();
    schedule();

    /* ستینگ ممکن است زنده عوض شود */
    setInterval(function () {
      if (document.hidden) return;
      var before = M.key();
      M.load();
      if (before !== M.key()) {
        lastKey = M.key();
        applyTheme();
        buildCores(coreEls.length);
        schedule();
        tick();
        syncSize();
      }
    }, 1500);

    window.addEventListener("resize", function () {
      /* صفحه فقط برای z-order/اندازه عوض می‌شود؛ ارتفاع را از محتوا بگیر */
      setTimeout(syncSize, 30);
    });
  }

  if (document.readyState === "complete" || document.readyState === "interactive") setTimeout(init, 0);
  else window.addEventListener("DOMContentLoaded", init);

  /* ── جا شدنِ محتوا در هر اندازه‌ای ────────────────────────────────
     اگر پنجره از محتوای گجت کوچک‌تر باشد، کارت را با نسبتِ یکنواخت
     جمع می‌کنیم تا هیچ ردیفی (مثلِ NET و نمودارش) بریده نشود. */
  function fitCard() {
    try {
      var w = document.getElementById("wrap");
      if (!w) return;
      w.style.transform = "none";
      var cw = w.scrollWidth || 1, ch = w.scrollHeight || 1;
      var s = Math.min(1, (window.innerWidth - 2) / cw, (window.innerHeight - 2) / ch);
      if (!(s > 0.2)) s = 1;
      w.style.transformOrigin = "top right";
      w.style.position = "absolute";
      w.style.top = "0";
      w.style.right = "0";
      w.style.transform = "scale(" + s.toFixed(3) + ")";
    } catch (e) { }
  }
  /* فقط resize (debounce) و یک‌بار بعد از لود — نه اینتروال، که فلیکر ندهد */
  var fitT = 0;
  window.addEventListener("resize", function () { clearTimeout(fitT); fitT = setTimeout(fitCard, 180); });
  setTimeout(fitCard, 400);
})();
