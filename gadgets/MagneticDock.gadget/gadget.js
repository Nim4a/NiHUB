(function (w) {
  "use strict";
  var cfg = { size: 56, n: 6, theme: "glass", labels: 1, op: 255 };
  var MARGIN = 20;   /* حاشیهٔ پنجره دورِ نوار (وگرنه دو سرِ گردِ داک کات می‌شود) */
  var items = [];
  var slotEls = [], cur = [], tgt = [], centres = [];
  var raf = null, lastKey = "";
  var zoomCache = 1, zoomAt = 0;

  function $(id) { return document.getElementById(id); }
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function rpc(fn, args) { try { return w.__ghRpc ? w.__ghRpc(fn, args || []) : null; } catch (e) { return null; } }
  function sget(k, d) { try { return System.Gadget.Settings.readString(k, d); } catch (e) { return d; } }
  function sset(k, v) { try { System.Gadget.Settings.writeString(k, String(v)); } catch (e) { } }

  /* آیکونِ ۲۵۶px از پوستهٔ ویندوز با اسکریپتِ کنارِ گجت (بدونِ تاری/ریزیِ ۳۲px) */
  function maybeIcon(idx, it) {
    if (!it.target) return;
    if (!/\.(exe|lnk|ico)$/i.test(it.target)) return;
    var base = null;
    try { base = System.Gadget.path; } catch (e) { }
    if (!base) return;
    var name = "ic_" + idx + "_" + (new Date().getTime() % 1000000) + ".png";
    var script = base + "\\icons.ps1";
    var cmd = 'powershell -NoProfile -ExecutionPolicy Bypass -File "' + script + '" "' +
      it.target + '" "' + base + "\\icons\\" + name + '"';
    rpc("shell.run", [cmd, 1, 1]);
    it.icon = name;
  }

  /* کشیدن‌و‌رهاکردنِ میانبر/برنامه روی داک (مسیرها از پنجرهٔ هاب می‌آید) */
  w.ghDrop = function (paths) {
    var added = 0, HARD = 12;
    for (var i = 0; i < (paths || []).length; i++) {
      var t = String(paths[i] || "");
      if (!t) continue;
      /* اولین جای خالی (سوراخِ وسطِ لیست هم پر می‌شود)، وگرنه انتهای لیست */
      var idx = -1;
      for (var k = 0; k < Math.max(cfg.n, items.length); k++) {
        var e0 = items[k];
        if (!e0 || !e0.target) { idx = k; break; }
      }
      if (idx < 0) {
        if (items.length >= HARD) break;
        idx = items.length;
      }
      var lb = (t.split("\\").pop() || t).replace(/\.(exe|lnk|url|bat|cmd|msc)$/i, "");
      var it = { label: lb, target: t, emoji: "", icon: null };
      items[idx] = it;
      /* بدونِ سوراخ: خانه‌های خالیِ قبل از idx با شیءِ خالی پر شوند */
      for (var z = 0; z < idx; z++) if (!items[z]) items[z] = { label: "", target: "", emoji: "", icon: null };
      if (items.length > cfg.n) cfg.n = Math.min(HARD, items.length);
      maybeIcon(idx, it);
      added++;
    }
    if (added) {
      sset("n", cfg.n);
      sset("items", JSON.stringify(items));
      lastKey = "";
      render(); measure(); syncWindow();
    }
    return added;
  };

  function loadCfg() {
    cfg.size = clamp(parseInt(sget("size", "56"), 10) || 56, 32, 104);
    cfg.n = clamp(parseInt(sget("n", "6"), 10) || 6, 3, 12);
    cfg.theme = sget("theme", "glass") || "glass";
    cfg.labels = parseInt(sget("labels", "1"), 10) ? 1 : 0;
    cfg.op = clamp(parseInt(sget("op", "255"), 10) || 255, 40, 255);
    try { var raw = sget("items", ""); items = raw ? JSON.parse(raw) : []; } catch (e) { items = []; }
    if (!(items instanceof Array)) items = [];
  }

  function key() { return cfg.size + "|" + cfg.n + "|" + cfg.theme + "|" + cfg.labels + "|" + cfg.op + "|" + JSON.stringify(items); }

  function esc(s) {
    return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }

  function geometry() {
    var gap = Math.round(cfg.size * 0.16);
    var pad = Math.round(cfg.size * 0.22);
    var barH = cfg.size + Math.round(cfg.size * 0.30);
    var W = pad * 2 + cfg.n * (cfg.size + gap) - gap + MARGIN;
    /* ارتفاع پنجره = نوار + کمی حاشیه برای بزرگ‌نماییِ آیکون (نه بیشتر).
       قبلاً ‎size*1.42+pad+16‎ بود و یک نوارِ خالیِ ۲۷px بالای داک می‌ماند. */
    var H = barH + Math.round(cfg.size * 0.30) + 12;
    return { gap: gap, pad: pad, barH: barH, w: W, h: H };
  }

  var geom = { w: 0, h: 0 };

  /* مقیاسِ جا شدن: هر بار که پنجره تغییر کند دوباره حساب می‌شود */
  function applyFit() {
    if (!geom.w || !geom.h) return;
    var s = Math.min(1, (innerWidth - 2) / geom.w, (innerHeight - 2) / geom.h);
    if (!(s > 0)) s = 1;
    var d = $("dock");
    if (!d) return;
    d.style.transformOrigin = "left top";
    d.style.transform = "scale(" + s.toFixed(3) + ")";
  }

  function render() {
    var g = geometry();
    g.size0 = cfg.size;
    document.body.className = (cfg.theme === "dark" ? "dark " : cfg.theme === "solid" ? "solid " : "") + (cfg.labels ? "labels" : "");
    var dock = $("dock"), bar = $("bar"), slots = $("slots");
    dock.style.width = g.w + "px"; dock.style.height = g.h + "px";
    dock.style.left = "0px"; dock.style.right = "auto";       /* RTL جعبه را از راست می‌چید */
    /* اگر پنجره از محتوا کوچک‌تر باشد، کلِ داک یک‌جا کوچک می‌شود (بدونِ بریدگی) */
    geom.w = g.w; geom.h = g.h;
    applyFit();
    bar.style.left = bar.style.right = (MARGIN/2) + "px";
    slots.style.left = slots.style.right = (MARGIN/2) + "px";
    bar.style.height = g.barH + "px";
    bar.style.opacity = (cfg.op / 255).toFixed(3);   /* شفافیت فقط روی پنل، آیکون‌ها شارپ می‌مانند */
    slots.style.height = g.barH + "px";   /* وسط‌چین داخلِ خودِ نوار، نه کلِ پنجره */
    slots.style.gap = g.gap + "px";
    slots.innerHTML = "";
    slotEls = []; cur = []; tgt = []; centres = [];
    for (var i = 0; i < cfg.n; i++) {
      var it = items[i] || null;
      var s = document.createElement("div");
      s.className = "slot" + (it && it.target ? "" : " empty");
      s.setAttribute("data-nodrag", "1");   /* وگرنه هندلرِ کشیدنِ میزبان کلیک را می‌خورد */
      s.setAttribute("data-i", i);
      var t = document.createElement("div");
      t.className = "tile" + (it && it.icon ? " app" : "");
      t.style.width = g.size0 + "px";
      if (it && it.icon) {
        t.setAttribute("data-nodrag", "1");
        var im = document.createElement("img");
        im.src = "icons/" + it.icon;
        im.alt = it.label || "";
        t.appendChild(im);
      } else if (it && it.emoji) {
        var em = document.createElement("span");
        em.className = "em";
        em.textContent = it.emoji;
        em.style.fontSize = Math.round(cfg.size * 0.52) + "px";
        t.appendChild(em);
      } else {
        var tx = document.createElement("span");
        tx.className = "em";
        var has = !!(it && it.target);
        tx.textContent = has ? (String(it.label || "?").trim().charAt(0) || "?") : "+";
        tx.style.fontSize = Math.round(cfg.size * 0.42) + "px";
        t.appendChild(tx);
      }
      s.appendChild(t);
      slots.appendChild(s);
      slotEls.push(s); cur.push(1); tgt.push(1);
    }
    requestAnimationFrame(sizeWindow);
  }

  /* اندازهٔ پنجره: یک فراخوانیِ ساده با اندازهٔ داک × dpr (بدونِ حلقهٔ اصلاح) */
  function sizeWindow() {
    var g2 = geometry();
    var dpr = w.devicePixelRatio || 1;
    rpc("win.size", [Math.round(g2.w * dpr), Math.round(g2.h * dpr)]);
    w.__wantW = g2.w; w.__wantH = g2.h;
  }

  /* ── بزرگ‌نماییِ مغناطیسی: فاصلهٔ نشانگر تا مرکزِ هر جایگاه ───────── */
  var MAG = 1.55;      /* بیشترین بزرگ‌نمایی */
  var RANGE = 150;     /* شعاعِ اثر */

  function measure() {
    centres = [];
    for (var i = 0; i < slotEls.length; i++) {
      var r = slotEls[i].getBoundingClientRect();
      centres.push(r.left + r.width / 2);
    }
  }

  function onMove(ev) {
    if (!centres.length) measure();
    for (var i = 0; i < slotEls.length; i++) {
      var d = Math.abs(ev.clientX - centres[i]);
      var k = d >= RANGE ? 0 : (1 - d / RANGE);
      /* منحنیِ نرم (cosine) مثلِ داکِ مک */
      var target = 1 + (MAG - 1) * (0.5 + 0.5 * Math.cos(Math.PI * (1 - k))) * k;
      tgt[i] = target;
      slotEls[i].classList.toggle("hot", k > 0.55);
    }
    start();
  }

  function onLeave() {
    for (var i = 0; i < tgt.length; i++) tgt[i] = 1;
    for (i = 0; i < slotEls.length; i++) slotEls[i].classList.remove("hot");
    start();
  }

  /* فنرِ ساده: سرعت + شتاب، بدونِ کتابخانه */
  var vel = [];
  function start() { if (!raf) raf = requestAnimationFrame(frame); }
  function frame() {
    var busy = false, g = geometry();
    for (var i = 0; i < slotEls.length; i++) {
      var c = cur[i], t = tgt[i];
      var v = (vel[i] || 0);
      v += (t - c) * 0.22;          /* سختی */
      v *= 0.72;                    /* میرایی */
      c += v;
      if (Math.abs(t - c) < 0.0015 && Math.abs(v) < 0.0015) { c = t; v = 0; }
      else busy = true;
      vel[i] = v; cur[i] = c;
      var s = slotEls[i], tile = s.firstChild;
      tile.style.width = (cfg.size * c) + "px";
      tile.style.height = (cfg.size * c) + "px";
      tile.style.transform = "translateY(" + (-(c - 1) * cfg.size / 2) + "px)";
      s.style.width = g.size0 + "px";
    }
    raf = busy ? requestAnimationFrame(frame) : null;
  }

  /* ── کلیک: اجرا یا بازکردنِ تنظیمات ───────────────────────────── */
  function onClick(ev) {
    if (Date.now() - lastDragEnd < 450) return;   /* بعد از جابه‌جایی، کلیک نادیده */
    var s = ev.target.closest ? ev.target.closest(".slot") : null;
    if (!s) return;
    var i = parseInt(s.getAttribute("data-i"), 10);
    var it = items[i];
    if (!it || !it.target) {
      /* خانهٔ خالی: اول پنجرهٔ انتخابِ فایل (می‌شود .lnk یا exe)، اگر لغو شد ⇒ ستینگ */
      var p1 = null;
      try { p1 = rpc("mgr.pick_file", []); } catch (eP) { }
      if (p1 && String(p1).length > 3) { w.ghDrop([String(p1)]); return; }
      try { System.Gadget.showSettings(); } catch (e) { }
      return;
    }
    if (it.kind === "app") {
      /* برنامه‌های استارت/استور: فقط از مسیرِ shell:AppsFolder اجرا می‌شوند */
      rpc("shell.run", ['explorer.exe "shell:AppsFolder\\' + String(it.target).replace(/^shell:AppsFolder\\/, "") + '"', 1, 1]);
    } else {
      rpc("shell.open", [it.target]);        /* بدونِ پرچمِ explore، وگرنه Explorer باز می‌شود */
    }
    s.classList.add("hot");
    setTimeout(function () { s.classList.remove("hot"); }, 180);
  }

  function onOver(ev) {
    if (!cfg.labels) return;
    var s = ev.target.closest ? ev.target.closest(".slot") : null;
    var tip = $("tip");
    if (!s) { document.body.classList.remove("tipon"); return; }
    var it = items[parseInt(s.getAttribute("data-i"), 10)];
    if (!it || !it.label) { document.body.classList.remove("tipon"); return; }
    tip.textContent = it.label;
    var r = s.getBoundingClientRect(), d = $("dock").getBoundingClientRect();
    tip.style.left = Math.round(r.left - d.left + r.width / 2) + "px";
    tip.style.right = "auto";
    document.body.classList.add("tipon");
  }

  /* ── هم‌گام‌سازیِ زنده با تنظیمات ──────────────────────────────── */
  /* عرضِ پنجره باید دقیقاً اندازهٔ داک باشد وگرنه کاشی‌های کنار بریده می‌شوند.
     صدا زدنِ یک‌باره در init گاهی پیش از آماده‌بودنِ پلِ RPC می‌افتد؛ پس هر پول
     اختلاف را می‌سنجیم و درست می‌کنیم (فقط عرض؛ ارتفاع حدِ کمترِ هاب دارد). */
  var lastSizeAt = 0;
  /* درصدِ زومِ همین گجت از مدیر خوانده می‌شود؛ پنجره باید «CSS × زوم» باشد تا
     محتوا دقیقاً جا شود. قبلاً dpr (که با pct≠۱۰۰ خودش شاملِ زوم است) ضرب
     می‌شد ⇒ هر تغییرِ اندازه پنجره را ناهم‌خوان و داک را نصفه می‌کرد. */
  function zoomFactor() {
    var now = Date.now();
    if (zoomCache && now - zoomAt < 4000) return zoomCache;
    zoomAt = now;
    try {
      var st = rpc("mgr.state", []);
      var arr = (st && st.installed) || [];
      for (var i = 0; i < arr.length; i++) {
        if ((arr[i].path || "").indexOf("MagneticDock.gadget") >= 0) {
          zoomCache = Math.max(0.5, Math.min(2.0, (arr[i].pct || 100) / 100));
          return zoomCache;
        }
      }
    } catch (e) { }
    zoomCache = 1;
    return 1;
  }

  /* درصدِ زومِ این گجت از مدیر خوانده می‌شود؛ پنجره باید «CSS × زوم» باشد تا
     محتوا دقیقاً جا شود. قبلاً dpr ضرب می‌شد که با pct≠۱۰۰ خودش شاملِ زوم است
     ⇒ پنجره ناهم‌خوان و داک نصفه می‌شد. */
  function zoomFactor() {
    var now = Date.now();
    if (zoomCache && now - zoomAt < 4000) return zoomCache;
    zoomAt = now;
    try {
      var st = rpc("mgr.state", []);
      var arr = (st && st.installed) || [];
      for (var i = 0; i < arr.length; i++) {
        if ((arr[i].path || "").indexOf("MagneticDock.gadget") >= 0) {
          zoomCache = Math.max(0.5, Math.min(2.0, (arr[i].pct || 100) / 100));
          return zoomCache;
        }
      }
    } catch (e) { }
    zoomCache = 1;
    return 1;
  }

  /* اندازه را میزبان/ابزارِ بیرونی می‌دهد؛ صفحه درخواست نمی‌فرستد تا با مدیر نجنگد. */
  /* پنجره را به اندازهٔ محتوای خودش می‌برد — فقط وقتی اندازهٔ محتوا عوض شود
     (تغییرِ «اندازهٔ کلی» یا تعداد)، نه در حلقه. */
  var lastWin = { w: 0, h: 0 };
  function syncWindow() {
    var g2 = geometry();
    if (g2.w === lastWin.w && g2.h === lastWin.h) return;
    if (Math.abs(innerWidth - g2.w) <= 2 && Math.abs(innerHeight - g2.h) <= 2) {
      lastWin = { w: g2.w, h: g2.h };
      return;
    }
    lastWin = { w: g2.w, h: g2.h };
    rpc("win.css", [g2.w, g2.h]);
  }


  /* هر رهاکردنی روی صفحهٔ داک را بگیر: WebView2 به‌صورت پیش‌فرض فایلِ رهاشده را
     «باز» می‌کند؛ اگر مسیرش معتبر نباشد ویندوز دیالوگِ «The system cannot find the
     drive specified» با عنوانِ همان مسیر می‌دهد (همان B:/). */
  function ghDropGuard() {
    var block = function (e) { e.preventDefault(); e.stopPropagation(); return false; };
    ["dragenter", "dragover", "dragleave", "drop"].forEach(function (n) {
      document.addEventListener(n, block, true);
      window.addEventListener(n, block, true);
    });
    document.addEventListener("drop", function (e) {
      try {
        var dt = e.dataTransfer, paths = [];
        if (dt && dt.files) for (var i = 0; i < dt.files.length; i++) {
          var f = dt.files[i];
          if (f && f.path) paths.push(f.path);
        }
        if (paths.length && w.ghDrop) w.ghDrop(paths);
      } catch (err) { }
    }, true);
  }
  window.ghDropGuard = ghDropGuard;


  /* ── جابه‌جایی با نگه‌داشتن (long-press) ─────────────────────────────
     نگه‌داشتنِ ۴۶۰ms روی آیکون ⇒ برداشتن؛ حرکت ⇒ جابه‌جایی؛ رها ⇒ ذخیره.
     کلیکِ کوتاه همان اجرا (launch) می‌ماند. */
  var pick = null, lastDragEnd = 0;
  /* آیا نشانگر بیرونِ نوارِ داک است؟ (رهاشدن آن‌جا = حذف) */
  function outsideBar(x, y) {
    var el = document.getElementById("dock") || document.getElementById("slots");
    if (!el) return false;
    var r = el.getBoundingClientRect(), M = 26;
    return (y < r.top - M) || (y > r.bottom + M) || (x < r.left - M) || (x > r.right + M);
  }
  function slotAt(x) {
    for (var i = 0; i < slotEls.length; i++) {
      var r = slotEls[i].getBoundingClientRect();
      if (x >= r.left && x <= r.right) return i;
    }
    return -1;
  }
  function clearZones() {
    for (var k = 0; k < slotEls.length; k++) slotEls[k].classList.remove("dropzone");
  }
  function cancelPick() {
    if (!pick) return;
    clearTimeout(pick.timer);
    if (pick.ghost && pick.ghost.parentNode) pick.ghost.parentNode.removeChild(pick.ghost);
    if (pick.el) pick.el.classList.remove("picked");
    document.body.classList.remove("reordering");
    document.body.classList.remove("trashmode");
    clearZones();
    pick = null;
  }
  function onPickDown(ev) {
    if (ev.button !== undefined && ev.button !== 0) return;
    var s0 = ev.target.closest ? ev.target.closest(".slot") : null;
    if (!s0) return;
    var i0 = parseInt(s0.getAttribute("data-i"), 10);
    var it0 = items[i0];
    if (!it0 || !it0.target) return;
    pick = { i: i0, el: s0, x0: ev.clientX, y0: ev.clientY, active: false, over: -1 };
    pick.timer = setTimeout(function () {
      if (!pick) return;
      pick.active = true;
      s0.classList.add("picked");
      document.body.classList.add("reordering");
      var r = s0.getBoundingClientRect();
      var g = s0.cloneNode(true);
      g.className = "slot ghost";
      g.style.position = "fixed";
      g.style.left = r.left + "px";
      g.style.top = r.top + "px";
      g.style.width = r.width + "px";
      g.style.height = r.height + "px";
      g.style.pointerEvents = "none";
      g.style.zIndex = "9999";
      document.body.appendChild(g);
      pick.ghost = g;
    }, 460);
  }
  function onPickMove(ev) {
    if (!pick) return;
    if (!pick.active) {
      if (Math.abs(ev.clientX - pick.x0) > 8 || Math.abs(ev.clientY - pick.y0) > 8) cancelPick();
      return;
    }
    if (ev.cancelable) ev.preventDefault();
    if (pick.ghost) {
      pick.ghost.style.left = Math.round(ev.clientX - pick.ghost.offsetWidth / 2) + "px";
      pick.ghost.style.top = Math.round(ev.clientY - pick.ghost.offsetHeight / 2) + "px";
    }
    var out = outsideBar(ev.clientX, ev.clientY);
    pick.out = out;
    document.body.classList.toggle("trashmode", !!out);
    if (out) { clearZones(); return; }
    var o = slotAt(ev.clientX);
    if (o !== pick.over) {
      pick.over = o;
      clearZones();
      if (o >= 0 && o !== pick.i && slotEls[o]) slotEls[o].classList.add("dropzone");
    }
  }
  function onPickUp() {
    if (!pick) return;
    var active = pick.active, from = pick.i, to = pick.over, out = pick.out;
    if (active) lastDragEnd = Date.now();
    /* رهاکردن بیرونِ نوار ⇒ حذفِ آیتم */
    if (active && out) {
      var it = items[from];
      if (it && it.target) {
        items.splice(from, 1);
        for (var z = 0; z < items.length; z++) if (!items[z]) items[z] = { label: "", target: "", emoji: "", icon: null };
        sset("items", JSON.stringify(items));
        if (cfg.n > 3 && items.length < cfg.n) cfg.n = Math.max(3, items.length);
        sset("n", cfg.n);
        lastKey = "";
        cancelPick();
        render(); measure(); syncWindow();
        return;
      }
    }
    if (active && to >= 0 && to !== from && items[from] && items[from].target) {
      var moved = items[from];
      items.splice(from, 1);
      items.splice(to, 0, moved);
      for (var z = 0; z < items.length; z++) if (!items[z]) items[z] = { label: "", target: "", emoji: "", icon: null };
      sset("items", JSON.stringify(items));
      lastKey = "";
      cancelPick();
      render(); measure();
      return;
    }
    cancelPick();
  }
  window.ghPickCancel = cancelPick;

  /* هم‌گام‌سازیِ زنده: اگر در دیالوگِ ستینگ چیزی عوض شد (یا آیتمی اضافه شد)
     همین صفحه بدونِ ری‌استارت به‌روز شود. قبلاً این تابع تعریف نشده بود. */
  function poll() {
    try {
      var oldKey = lastKey, oldItems = JSON.stringify(items);
      loadCfg();
      var k = key();
      if (k !== oldKey || JSON.stringify(items) !== oldItems) {
        lastKey = k;
        render(); measure(); applyFit(); syncWindow();
      }
    } catch (e) { }
  }
  window.ghPoll = poll;

  w.__ghOwnOpacity = 1;   /* شفافیت را خودِ گجت روی #bar اعمال می‌کند */
  w.init = function () {
    ghDropGuard();
    loadCfg(); lastKey = key(); render(); measure();
    /* مبنای اندازهٔ هاب = همان جعبهٔ محتوای ما (وگرنه درصد با نسبتِ غلط می‌سازد) */
    try { (function (g0) { rpc("mgr.base", [g0.w, g0.h]); })(geometry()); } catch (eB) { }
    var slots = $("slots");
    slots.addEventListener("mousemove", onMove);
    slots.addEventListener("mouseleave", onLeave);
    slots.addEventListener("click", onClick);
    slots.addEventListener("pointerdown", onPickDown);
    w.addEventListener("pointermove", onPickMove);
    w.addEventListener("pointerup", onPickUp);
    w.addEventListener("pointercancel", function () { cancelPick(); });
    slots.addEventListener("mouseover", onOver);
    w.addEventListener("resize", function () { applyFit(); measure(); });
    setInterval(poll, 2500);
  };
})(window);
