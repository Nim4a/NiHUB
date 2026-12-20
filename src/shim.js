/* GadgetHub compatibility layer v2
   Re-implements the Windows Sidebar / 8GadgetPack gadget JS API inside Chromium
   (WebView2) so legacy .gadget packages run unmodified.
   Host contract (injected before this script):
     window.__GH = { port, token, id, path, name, version, url, role }
   Sync calls go to http://127.0.0.1:<port>/rpc (token header); fire-and-forget
   window ops go over window.ipc.postMessage. */
(function () {
  if (window.__gh_loaded) return;
  window.__gh_loaded = true;
  /* نشانهٔ نسخه: با CDP از داخل صفحه خوانده می‌شود (`window.GH_SHIM_REV`) تا
     هرگز دوباره با شک و حدس نفهمیم کدام نسخهٔ شیم در حال اجراست. اگر مقدارش
     با سورس یکی نبود، یعنی بیلد/ریلود درست انجام نشده. */
  window.GH_SHIM_REV = "GH_SHIM_REV_7";

  var CFG = window.__GH || { port: 0, token: "", id: "", path: "", name: "Gadget", version: "1.0", url: "", role: "main" };
  /* عرض نوار کنترل بیرون از جعبهٔ اسکین. پنجره به اندازهٔ جعبه + این مقدار
     بزرگ می‌شود و نوار فقط در همین نوار (gutter) بیرون از کادر می‌نشیند. */
  var CHROME_W = 22;
  var ERR = [];
  window.__gh_err = ERR;
  window.__gh_log = function (k, e) { if (ERR.length < 200) ERR.push([k, String(e && e.message || e)]); };
  window.addEventListener("error", function (ev) {
    try { if (window.__ghDbg) window.__ghDbg("err", [String(ev.message), String(ev.filename).slice(-40), ev.lineno]); } catch (e) {}
  });

  /* ---------------- transport ---------------- */
    var memSettings = {};
    var memAll = null;
    var useRpc = CFG.port > 0;

    /* ── کش کوتاه‌مدتِ RPC ──────────────────────────────────────────────────
       هر `rpc()` یک XHR سنکرون است و رشتهٔ اصلی صفحه را تا پاسخ میزبان قفل
       می‌کند. گجت‌های قدیمی چند بار در هر تیک عین همان مقدار را می‌پرسند
       (اندازه‌گیری‌شده: `shell.drive C` شش بار پشت‌سرهم، `clip.seq` هر ۲۵۰ms،
       `settings.get` برای هر کلید) و همین «WebView زیاد CPU می‌خورد» را
       می‌ساخت. فقط توابع بی‌عارضه و کوتاه-TTL کش می‌شوند؛ هر نوشتن، کش تنظیمات
       را باطل می‌کند تا مقدار تازه فوراً دیده شود. */
    var RPC_TTL = {
      "settings.get": 2500,
      "file.exists": 700,
      "file.read": 600,
      "shell.drive": 900,
      "machine.procs": 900,
      "clip.seq": 400,
      "env.expand": 60000,
      "net.computer": 600000,
      "net.user": 600000,
      "specialFolderName": 600000
    };
    var RPC_CACHE = {};
    function cacheDrop(prefix) {
      for (var k in RPC_CACHE) {
        if (k.indexOf(prefix) === 0) delete RPC_CACHE[k];
      }
    }

    function rpcRaw(fn, args) {
      if (!useRpc) return null;
      var lastErr = null;
      /* یک خطای شبکهٔ گذرا (در بوت، وقتی ۱۲ وبویو همزمان صدا می‌زنند،
         اتصال‌ها گاهی رد می‌شوند — ERR_NETWORK_IO_SUSPENDED) نباید پل را برای
         همیشه ببندد. قبلاً اولین خطا `useRpc=false` می‌کرد و صفحه برای کل عمرش
         null می‌گرفت (صدا «در دسترس نیست»، تاپ‌فایو خالی) در حالی که میزبان
         سالم بود. حالا سه بار با مکثِ کوتاه تلاش می‌کنیم و فقط بعد از آن
         پل را می‌بندیم. */
      for (var attempt = 0; attempt < 3; attempt++) {
        try {
          /* token rides in the query string and the body is text/plain on purpose:
             that keeps the request "simple" so Chromium never preflights it,
             which synchronous XHR cannot do reliably. */
          var x = new XMLHttpRequest();
          x.open("POST", "http://127.0.0.1:" + CFG.port + "/rpc?t=" + encodeURIComponent(CFG.token), false);
          x.send(JSON.stringify({ fn: fn, id: CFG.id, args: args || [] }));
          var r = JSON.parse(x.responseText);
          return r && Object.prototype.hasOwnProperty.call(r, "v") ? r.v : null;
        } catch (e) {
          lastErr = e;
          if (attempt < 2) {
            var t0 = Date.now();
            while (Date.now() - t0 < 90 * (attempt + 1)) { /* مکثِ همگامِ کوتاه */ }
          }
        }
      }
      useRpc = false;
      window.__gh_log("rpc:" + fn, lastErr);
      return null;
    }

    function rpc(fn, args) {
      var ttl = RPC_TTL[fn];
      var key = null;
      if (ttl) {
        try { key = fn + "|" + JSON.stringify(args || []); } catch (e0) { key = null; }
        if (key) {
          var hit = RPC_CACHE[key];
          if (hit && Date.now() - hit.t < ttl) return hit.v;
        }
      }
      var v = rpcRaw(fn, args);
      /* نوشتن تنظیم: کش خواندن‌ها را باطل کن (وگرنه مقدار قدیمی برمی‌گردد) */
      if (fn === "settings.set" || fn === "settings.forget") {
        cacheDrop("settings.get|");
        return v;
      }
      if (key && v !== null && v !== undefined) RPC_CACHE[key] = { t: Date.now(), v: v };
      return v;
    }
    window.__ghRpc = rpc;
  function send(fn, args) {
    try { window.ipc.postMessage(JSON.stringify({ fn: fn, id: CFG.id, args: args || [] })); return true; }
    catch (e) { return false; }
  }
  window.__ghSend = send;
  /* debug channel: proves over HTTP that the shim booted and what it measured */
  window.__ghDbg = function (k, v) { try { rpc("dbg." + k, v || []); } catch (e) {} };
  window.__ghDbg("boot", [CFG.id, CFG.role]);

  /* ---------------- IE habits: unbound DOM methods ---------------- */
  /* Legacy gadgets do `var O = document.getElementById;` and then call O(id).
     IE allowed it; Chromium throws "Illegal invocation" because `this` is lost
     (All_CPU_Meter: gadget.js:1329). Bind the accessors on document itself, so
     every capture the gadget makes is already safe. Must run before any gadget
     script is parsed — this file is the first script in the page. */
  (function () {
    var doc = document;
    var names = ["getElementById", "getElementsByTagName", "getElementsByClassName",
                 "getElementsByName", "querySelector", "querySelectorAll", "createElement",
                 "createTextNode", "createDocumentFragment", "write", "writeln"];
    for (var i = 0; i < names.length; i++) {
      var n = names[i];
      try {
        if (typeof doc[n] === "function" && !doc[n].__ghBound) {
          var b = doc[n].bind(doc);
          b.__ghBound = true;
          doc[n] = b;
        }
      } catch (e) { /* read-only in some engines: ignore */ }
    }
    try {
      if (doc.body && typeof doc.body.appendChild === "function" && !doc.body.appendChild.__ghBound) {
        var ap = doc.body.appendChild.bind(doc.body);
        ap.__ghBound = true;
        doc.body.appendChild = ap;
      }
    } catch (e) {}
  })();

  /* ---------------- IE habits: case-insensitive element lookup ---------------- */
  /* IE resolved ids WITHOUT regard to case, so a skin whose markup says
     id="sDrive1" happily answers document.getElementById("sdrive1").
     Chromium is strict: the lookup returns null and the gadget's update loop
     dies on its first `O(...).innerHTML = ...` (Drives_Meter gadget.js:703
     never reaches the volume/used/free rows — every slot stayed "EMPTY").
     Mirror IE by scanning ids case-insensitively whenever the exact lookup
     misses; the map is rebuilt on the next miss so nodes added later are
     still found. */
  (function () {
    var real = document.getElementById;
    var map = null;
    function build() {
      map = {};
      var all = document.getElementsByTagName("*");
      for (var i = 0; i < all.length; i++) {
        var v = all[i].getAttribute && all[i].getAttribute("id");
        if (v) { var k = v.toLowerCase(); if (!map[k]) map[k] = all[i]; }
      }
      return map;
    }
    function ciHit(id) {
      if (!map && !build()) return null;
      var el = map[id.toLowerCase()];
      if (el && (el.isConnected === undefined || el.isConnected)) return el;
      build();
      el = map[id.toLowerCase()];
      return el || null;
    }
    document.getElementById = function (id) {
      var el = real.call(document, id);
      if (el || typeof id !== "string") return el;
      return ciHit(id);
    };
  })();

  /* IE also exposed every element as `document.all.someId` (again ignoring
     case, and falling back to name). Chromium dropped document.all entirely;
     skins that reach through it threw "undefined is not an object". */
  (function () {
    if (document.all) return;
    try {
      Object.defineProperty(document, "all", {
        configurable: true,
        get: function () {
          return new Proxy({}, {
            get: function (_, k) {
              if (typeof k !== "string") return undefined;
              var el = document.getElementById(k);
              if (!el) {
                var byName = document.getElementsByName(k);
                el = byName && byName.length ? byName[0] : null;
              }
              return el || undefined;
            },
            has: function (_, k) { return !!document.getElementById(String(k)); }
          });
        }
      });
    } catch (e) {}
  })();

  /* ---------------- paths ---------------- */
  var DIR = String(CFG.path || "").replace(/\\/g, "/").replace(/\/+$/, "");
  function fileUrl(p) { return "file:///" + String(p).replace(/\\/g, "/").replace(/^\/+/, ""); }
  function resolve(p) {
    if (p == null) return "";
    p = String(p);
    if (/^[a-zA-Z]:[\\/]/.test(p)) return fileUrl(p);
    if (/^(file|http|https|data|about|blob):/i.test(p)) return p;
    if (p.charAt(0) === "/") return "http://127.0.0.1:" + CFG.port + "/g/" + CFG.token + p + "";
    var rel = p.replace(/^\.\//, "");
    /* the page itself is served over the local /g/<token>/<id>/ route, so
       relative assets must go through it too — file:// URLs are blocked from an
       http origin (that is what made skin images show up broken), and the token
       has to sit in the PATH: a `?t=` query is dropped on every subresource. */
    if (useRpc) return "http://127.0.0.1:" + CFG.port + "/g/" + CFG.token + "/" + CFG.id + "/" + rel;
    return DIR ? ("file:///" + DIR + "/" + rel) : p;
  }
  window.__ghResolve = resolve;
  function base(p) { p = String(p == null ? "" : p).replace(/[\\/]+$/, ""); var i = Math.max(p.lastIndexOf("\\"), p.lastIndexOf("/")); return i < 0 ? p : p.substr(i + 1); }
  function ext(p) { var b = base(p); var i = b.lastIndexOf("."); return i <= 0 ? "" : b.substr(i + 1); }

  /* اسکین‌های قدیمی `background.src` را به سبک CSS می‌دهند:
     «url(../images/dell.png)» یا با کوتیشن. اگر خام به <img> برسد، آدرس
     url(...) درخواست می‌شود، ۴۰۴ می‌گیرد و گجت «خالی» می‌مانَد. */
  function normUrl(v) {
    var s = String(v == null ? "" : v).trim();
    var m = /^url\(([\s\S]*)\)$/i.exec(s);
    if (m) s = m[1].trim();
    s = s.replace(/^['"]|['"]$/g, "").trim();
    /* در IE آدرس‌ها نسبت به «پوشهٔ گجت» حل می‌شدند، پس «../images/x.png»
       یعنی همان <root>/images/x.png. مسیر با «..» به سرور می‌رسد و سرور
       عمداً ۴۰۴ می‌دهد؛ پله‌های بالا‌رو را همین‌جا برمی‌داریم. */
    s = s.replace(/^(\.\.?[\\/])+/, "");
    return s;
  }

  /* ---------------- settings ---------------- */
  function sget(k) {
    if (!useRpc) return Object.prototype.hasOwnProperty.call(memSettings, k) ? memSettings[k] : "";
    var v = rpc("settings.get", [String(k)]);
    return v === null || v === undefined ? "" : v;
  }
  function sset(k, v) {
    memSettings[k] = v;
    /* rpc سنکرون است ⇒ نوشتن پیش از بسته‌شدنِ دیالوگ قطعاً می‌رسد. */
    if (useRpc) rpc("settings.set", [String(k), v]);
    else if (typeof window.__ghRpc === "function") { try { window.__ghRpc("settings.set", [String(k), v]); } catch (eSS) { send("settings.set", [String(k), v]); } }
    else send("settings.set", [String(k), v]);
    if (memAll) memAll[k] = v;
    return true;
  }

  /* ---------------- <g:background> ---------------- */
  function upgradeBg(bg) {
    if (!bg || bg.__gh) return;
    bg.__gh = 1;
    var img = null;
    try {
      img = document.createElement("img");
      img.className = "gh-gbackground";
      img.style.position = "absolute";
      img.style.left = "0px"; img.style.top = "0px";
      img.style.width = "100%"; img.style.height = "100%";
      img.style.zIndex = "-1";
      img.style.pointerEvents = "none";
      var src = bg.getAttribute("src");
      if (src) img.src = resolve(src);
      bg.__src = img;
      if (bg.parentNode) bg.parentNode.insertBefore(img, bg);
    } catch (e) { window.__gh_log("gbackground", e); }
    try {
      Object.defineProperty(bg, "src", {
        configurable: true,
        get: function () { return img ? img.src : ""; },
        set: function (v) { if (img && v) img.src = resolve(normUrl(v)); }
      });
    } catch (e) {}
    try { Object.defineProperty(bg, "image", { configurable: true, get: function () { return img; } }); } catch (e) {}

    /* ---- سطح گرافیکی گجت (System.Gadget graphics API) ----
       گجت‌های قدیمی همهٔ پس‌زمینه/بافت/پوشش را با addImageObject می‌سازند و
       initLayers() را درون try نمی‌گذارند: اگر این تابع نبود، initLayers با
       TypeError می‌افتد، updateLayers نیمه‌کاره می‌ماند و table_mon هرگز
       display:none نمی‌شود — نتیجه‌اش دیدن نام ماه‌ها روی اعداد تقویم بود
       (همان «ترکیب ریخت به هم»). هر شیء یک <img> واقعی است با left/top/
       width/height/opacity/src، دقیقاً همان چیزی که اسکین می‌خواند/می‌نویسد. */
    var objs = [];
    bg.removeObjects = function () {
      for (var i = 0; i < objs.length; i++) {
        try { if (objs[i].__el && objs[i].__el.parentNode) objs[i].__el.parentNode.removeChild(objs[i].__el); } catch (e) {}
      }
      objs = [];
      return 0;
    };
    bg.addImageObject = function (src, left, top) {
      var el = document.createElement("img");
      el.style.position = "absolute";
      el.style.left = (left || 0) + "px";
      el.style.top = (top || 0) + "px";
      el.style.zIndex = "-1";
      el.style.pointerEvents = "none";
      el.style.border = "0";
      el.setAttribute("unselectable", "on");
      el.src = resolve(src);
      if (bg.parentNode) bg.parentNode.insertBefore(el, bg.nextSibling);
      else document.body.appendChild(el);

      var o = { __el: el, __w: 0, __h: 0, __op: 100, left: left || 0, top: top || 0 };
      function px(v) {
        if (el.complete && el.naturalWidth) return el.naturalWidth;
        return 0;
      }
      var self = o;
      function measure() {
        var w = el.naturalWidth || 0, h = el.naturalHeight || 0;
        if (!w || !h) return;
        if (!self.__w) self.__w = w;
        if (!self.__h) self.__h = h;
        el.style.width = self.__w + "px";
        el.style.height = self.__h + "px";
      }
      Object.defineProperty(o, "width", {
        configurable: true,
        get: function () { return self.__w || el.naturalWidth || 0; },
        set: function (v) { self.__w = Number(v) || 0; el.style.width = self.__w + "px"; }
      });
      Object.defineProperty(o, "height", {
        configurable: true,
        get: function () { return self.__h || el.naturalHeight || 0; },
        set: function (v) { self.__h = Number(v) || 0; el.style.height = self.__h + "px"; }
      });
      Object.defineProperty(o, "opacity", {
        configurable: true,
        get: function () { return self.__op; },
        set: function (v) { self.__op = Number(v); el.style.opacity = Math.max(0, Math.min(100, self.__op)) / 100; }
      });
      Object.defineProperty(o, "src", {
        configurable: true,
        get: function () { return el.src; },
        set: function (v) { el.src = resolve(normUrl(v)); }
      });
      el.addEventListener("load", measure);
      if (el.complete) setTimeout(measure, 0);
      objs.push(o);
      return o;
    };
    if (!bg.addTextObject) {
      bg.addTextObject = function (text, left, top) {
        var d = document.createElement("div");
        d.style.position = "absolute";
        d.style.left = (left || 0) + "px";
        d.style.top = (top || 0) + "px";
        d.textContent = text == null ? "" : text;
        if (bg.parentNode) bg.parentNode.insertBefore(d, bg.nextSibling);
        else document.body.appendChild(d);
        var o = { left: left || 0, top: top || 0, width: 0, height: 0, opacity: 100, fontsize: 10 };
        Object.defineProperty(o, "left", { get: function () { return parseFloat(d.style.left) || 0; }, set: function (v) { d.style.left = v + "px"; } });
        Object.defineProperty(o, "top", { get: function () { return parseFloat(d.style.top) || 0; }, set: function (v) { d.style.top = v + "px"; } });
        Object.defineProperty(o, "opacity", { get: function () { return 100; }, set: function (v) { d.style.opacity = Math.max(0, Math.min(100, Number(v))) / 100; } });
        Object.defineProperty(o, "src", { get: function () { return ""; }, set: function () {} });
        Object.defineProperty(o, "value", { get: function () { return d.textContent; }, set: function (v) { d.textContent = v; } });
        objs.push(o);
        return o;
      };
    }
  }
  function installBackground() {
    var list = document.getElementsByTagName("g:background");
    for (var i = 0; i < list.length; i++) upgradeBg(list[i]);
    try {
      var mo = new MutationObserver(function (recs) {
        for (var r = 0; r < recs.length; r++) {
          var nodes = recs[r].addedNodes || [];
          for (var j = 0; j < nodes.length; j++) {
            var n = nodes[j];
            if (n && n.tagName && String(n.tagName).toLowerCase() === "g:background") upgradeBg(n);
          }
        }
      });
      mo.observe(document.documentElement, { childList: true, subtree: true });
    } catch (e) {}
  }
  if (document.body) installBackground();
  document.addEventListener("DOMContentLoaded", installBackground);
  window.addEventListener("load", installBackground);

  /* ---------------- drag + context menu ---------------- */
  function installInput() {
    /* #gh-chrome هم باید خارج از درگ باشد: این شنونده در فاز capture و روی
       document است، پس پیش از mousedown خودِ دکمه اجرا می‌شود و شروع درگ
       (WM_NCLBUTTONDOWN + SetCapture) کلیک دکمه را می‌بلعید. */
    var NO_DRAG = "a,button,input,select,textarea,area,option,label,[role=button],[contenteditable],.gh-nodrag,[data-nodrag],#gh-chrome";
    document.addEventListener("mousedown", function (e) {
      if (e.button !== 0) return;
      /* کلیک روی خود گجت ⇒ پنل کشویی زیرش بسته شود (رفتار سایدبار واقعی).
         پنجرهٔ WebView2 همیشه فوکوس نمی‌گیرد، پس فقط به رویداد فوکوس
         تکیه نمی‌کنیم. */
      try {
        if (CFG.role === "main" && System.Gadget.Flyout && System.Gadget.Flyout.show) {
          System.Gadget.Flyout.show = false;
        }
      } catch (err) { }
      var t = e.target;
      if (t && t.closest && t.closest(NO_DRAG)) return;
      /* دکمه‌های قدیمی <img onclick=...> بودند نه <button>؛ درگ پنجره
         mousedown/mouseup را می‌بلعید و کلیک هیچ‌وقت کامل نمی‌شد
         (نوار شورتکات AutoShutdown کار نمی‌کرد). */
      if (t && t.closest && t.closest("[onclick]")) return;
      send("drag", []);
    }, true);
    document.addEventListener("contextmenu", function (e) {
      var t = e.target;
      if (t && t.closest && t.closest("input,textarea,[contenteditable]")) return;
      e.preventDefault();
      send("menu", []);
    }, true);
    document.addEventListener("dragstart", function (e) { e.preventDefault(); }, true);
  }
  installInput();

  /* ---------------- FileSystemObject ---------------- */
  function TextStream(path) { this._p = path; this._buf = ""; this._data = null; this._pos = 0; this._closed = false; }
  /* Write/WriteLine نباید Close کنند: Close() بعد از اولین
     خط _closed را true می‌کرد و بقیهٔ خطوط هرگز روی دیسک نمی‌رفتند. نتیجه:
     settings.asr فقط سربرگ داشت و «Load» و INIِ All_CPU_Meter/Drives_Meter
     ناقص ذخیره می‌شدند. FSO واقعی هم تا Close بافر می‌کند. */
  TextStream.prototype.Write = function (s) { this._buf += String(s == null ? "" : s); };
  TextStream.prototype.WriteLine = function (s) { this._buf += String(s == null ? "" : s) + "\r\n"; };
  TextStream.prototype.WriteBlankLines = function (n) { for (var i = 0; i < (n | 0); i++) this._buf += "\r\n"; };
  TextStream.prototype.Close = function () {
    if (this._closed) return;
    this._closed = true;
    if (this._buf.length) { rpc("file.write", [this._p, this._buf]); this._buf = ""; }
  };
  TextStream.prototype._read = function () {
    if (this._data === null) { var d = rpc("file.read", [this._p]); this._data = d == null ? "" : String(d); }
    return this._data;
  };
  TextStream.prototype.ReadAll = function () { var d = this._read(); this._pos = d.length; return d; };
  TextStream.prototype.Read = function (n) { var d = this._read(); var r = d.substr(this._pos, n | 0); this._pos += r.length; return r; };
  TextStream.prototype.ReadLine = function () {
    var d = this._read(), i = d.indexOf("\n", this._pos);
    if (i < 0) { var r0 = d.substr(this._pos); this._pos = d.length; return r0.replace(/\r$/, ""); }
    var line = d.substring(this._pos, i); this._pos = i + 1; return line.replace(/\r$/, "");
  };
  TextStream.prototype.Skip = function (n) { this._pos += (n | 0); };
  TextStream.prototype.SkipLine = function () { this.ReadLine(); };
  Object.defineProperty(TextStream.prototype, "AtEndOfStream", { get: function () { return this._pos >= this._read().length; } });
  Object.defineProperty(TextStream.prototype, "Line", { get: function () { return (this._read().substr(0, this._pos).match(/\n/g) || []).length + 1; } });
  Object.defineProperty(TextStream.prototype, "Column", { get: function () { var d = this._read().substr(0, this._pos); var i = d.lastIndexOf("\n"); return this._pos - i; } });

  function wrap(arr) {
    if (!arr) arr = [];
    arr.Count = function () { return this.length; };
    arr.Item = function (i) { return this[(i | 0) - 1]; };
    /* SystemMonitorII (و چند اسکین دیگر) با ItemIndex(۰-based) آیتم می‌گیرند؛
       نبودش در خط ۲۵ همان فایل خطا می‌داد و کل init گجت می‌مُرد. */
    arr.ItemIndex = function (i) { return this[i | 0]; };
    /* Sidebar collections answer to lowercase too, and gadgets use both spellings
       (All_CPU_Meter reads System.Machine.CPUs.count / .item(i)). Without them
       `coreCount` came out undefined and every meter reading was NaN. */
    if (!arr.item) {
      Object.defineProperty(arr, "item", {
        configurable: true,
        value: function (i) { return this[i | 0]; }
      });
    }
    if (typeof arr.count !== "number") {
      Object.defineProperty(arr, "count", {
        configurable: true,
        get: function () { return this.length; }
      });
    }
    return arr;
  }
  /* JScript's Enumerator over a collection. A fresh enumerator sits on the
     first element, so the stock idiom `(new Enumerator(coll)).item()` yields
     coll[0] — without this class every WMI read in the sidebar skins throws a
     ReferenceError and the caller falls back to its "0MHz" placeholder. */
  function enumItems(coll) {
    if (!coll) return [];
    if (typeof coll.length === "number") return Array.prototype.slice.call(coll, 0);
    if (typeof coll.Count === "function") {
      var out = [];
      for (var i = 0; i < coll.Count(); i++) out.push(coll.Item(i));
      return out;
    }
    return [];
  }
  function Enumerator(coll) {
    var a = enumItems(coll), i = 0;
    return {
      atEnd: function () { return i >= a.length; },
      item: function () { return a[i]; },
      moveFirst: function () { i = 0; return true; },
      moveNext: function () { i++; return i < a.length; }
    };
  }
  function FileEntry(p) {
    this.Path = p; this.Name = base(p); this.ShortPath = p;
    this.Size = rpc("file.size", [p]) || 0;
    this.Type = ext(p) ? ext(p).toUpperCase() + " File" : "File";
    this.Attributes = 32; this.DateCreated = new Date(); this.DateLastModified = new Date();
    this.Delete = function () { rpc("file.delete", [p]); };
    this.Copy = function (d, o) { rpc("file.copy", [p, d, !!o]); };
    this.Move = function (d) { rpc("file.move", [p, d]); };
  }
  function FolderEntry(p) {
    this.Path = p; this.Name = base(p); this.ShortPath = p; this.Size = 0; this.Type = "File Folder";
    this.Files = wrap((rpc("dir.list", [p, "files"]) || []).map(function (f) { return new FileEntry(f); }));
    this.SubFolders = wrap((rpc("dir.list", [p, "folders"]) || []).map(function (d) { return new FolderEntry(d); }));
    this.Items = function () { return wrap(this.Files.concat(this.SubFolders)); };
    this.Delete = function () { rpc("dir.delete", [p]); };
  }

  function FileSystemObject() {}
  FileSystemObject.prototype.CreateTextFile = function (p, overwrite) {
    if (!overwrite && this.FileExists(p)) throw new Error("File already exists: " + p);
    return new TextStream(p);
  };
  FileSystemObject.prototype.OpenTextFile = function (p, mode, create) {
    if (!this.FileExists(p) && !create) throw new Error("File not found: " + p);
    return new TextStream(p);
  };
  FileSystemObject.prototype.OpenTextFileForWriting = function (p) { return new TextStream(p); };
  FileSystemObject.prototype.FileExists = function (p) { return !!rpc("file.exists", [p]); };
  FileSystemObject.prototype.FolderExists = function (p) { return !!rpc("dir.exists", [p]); };
  FileSystemObject.prototype.GetFile = function (p) { if (!this.FileExists(p)) throw new Error("File not found: " + p); return new FileEntry(p); };
  FileSystemObject.prototype.GetFolder = function (p) { return new FolderEntry(p); };
  FileSystemObject.prototype.GetSpecialFolder = function (i) { return new FolderEntry(rpc("specialFolder", [i | 0]) || "C:\\"); };
  FileSystemObject.prototype.GetParentFolderName = function (p) { p = String(p).replace(/[\\/]+$/, ""); var i = Math.max(p.lastIndexOf("\\"), p.lastIndexOf("/")); return i < 0 ? "" : p.substring(0, i); };
  FileSystemObject.prototype.GetBaseName = function (p) { var b = base(p); var i = b.lastIndexOf("."); return i <= 0 ? b : b.substring(0, i); };
  FileSystemObject.prototype.GetExtensionName = ext;
  FileSystemObject.prototype.GetFileName = base;
  FileSystemObject.prototype.GetTempName = function () { return "gh" + Math.floor(Math.random() * 1e9) + ".tmp"; };
  FileSystemObject.prototype.GetAbsolutePathName = function (p) { return rpc("file.absolute", [p]) || String(p); };
  FileSystemObject.prototype.BuildPath = function (a, b) { return String(a).replace(/[\\/]+$/, "") + "\\" + String(b).replace(/^[\\/]+/, ""); };
  FileSystemObject.prototype.CreateFolder = function (p) { rpc("dir.create", [p]); return new FolderEntry(p); };
  FileSystemObject.prototype.DeleteFile = function (p) { rpc("file.delete", [p]); };
  FileSystemObject.prototype.DeleteFolder = function (p) { rpc("dir.delete", [p]); };
  FileSystemObject.prototype.CopyFile = function (a, b, o) { rpc("file.copy", [a, b, !!o]); };
  FileSystemObject.prototype.MoveFile = function (a, b) { rpc("file.move", [a, b]); };
  FileSystemObject.prototype.CopyFolder = function (a, b, o) { rpc("dir.copy", [a, b, !!o]); };
  FileSystemObject.prototype.MoveFolder = function (a, b) { rpc("dir.move", [a, b]); };
  FileSystemObject.prototype.Drives = wrap([]);

  /* ---------------- WScript.Shell / Network ---------------- */
  function WScriptShell() {}
  WScriptShell.prototype.Run = function (cmd, style, wait) {
    var r = rpc("shell.run", [String(cmd), style == null ? 1 : style | 0, !!wait]);
    return wait ? (r && r.code != null ? r.code : 0) : ((r && r.pid) || 0);
  };
  WScriptShell.prototype.Exec = function (cmd) {
    var out = rpc("shell.exec", [String(cmd)]) || { out: "", err: "", code: 0, pid: 0 };
    return {
      StdOut: { ReadAll: function () { return out.out; }, ReadLine: function () { return (out.out || "").split(/\r?\n/)[0] || ""; }, AtEndOfStream: true, Close: function () {} },
      StdErr: { ReadAll: function () { return out.err; }, Close: function () {} },
      ProcessID: out.pid || 0, ExitCode: out.code || 0, Status: 0, Terminate: function () {}, Terminate2: function () {}
    };
  };
  WScriptShell.prototype.Popup = function (text, sec, title, type) { rpc("shell.popup", [String(text), sec | 0, String(title || ""), type | 0]); return 1; };
  WScriptShell.prototype.ExpandEnvironmentStrings = function (s) { return rpc("env.expand", [String(s)]) || String(s); };
  WScriptShell.prototype.SpecialFolders = function (n) { return rpc("specialFolderName", [String(n || "Desktop")]) || ""; };
  WScriptShell.prototype.RegRead = function (p) { return rpc("reg.read", [String(p)]); };
  WScriptShell.prototype.RegWrite = function (p, v, t) { rpc("reg.write", [String(p), String(v), String(t || "REG_SZ")]); };
  WScriptShell.prototype.RegDelete = function (p) { rpc("reg.delete", [String(p)]); };
  WScriptShell.prototype.CreateShortcut = function () {
    return { TargetPath: "", Arguments: "", WorkingDirectory: "", IconLocation: "", Description: "", WindowStyle: 1, Hotkey: "", Save: function () {} };
  };
  WScriptShell.prototype.AppActivate = function () { return true; };
  WScriptShell.prototype.SendKeys = function () { return true; };

  function WScriptNetwork() {}
  WScriptNetwork.prototype.ComputerName = String(rpc("net.computer", []) || "PC");
  WScriptNetwork.prototype.UserName = String(rpc("net.user", []) || "user");
  WScriptNetwork.prototype.UserDomain = String(rpc("net.domain", []) || ".");
  WScriptNetwork.prototype.EnumNetworkDrives = function () { return wrap([]); };
  WScriptNetwork.prototype.MapNetworkDrive = function () {};
  WScriptNetwork.prototype.RemoveNetworkDrive = function () {};

  /* ---------------- legacy XMLHTTP / DOM ---------------- */
  function LegacyXHR() {
    var self = this;
    this._x = new XMLHttpRequest();
    this.readyState = 0; this.status = 0; this.statusText = ""; this.responseText = ""; this.responseXML = null;
    this.onreadystatechange = null; this.onerror = null;
    this._x.onreadystatechange = function () {
      self.readyState = self._x.readyState; self.status = self._x.status;
      try { self.statusText = self._x.statusText; } catch (e) {}
      try { self.responseText = self._x.responseText; } catch (e) { self.responseText = ""; }
      try { self.responseXML = self._x.responseXML; } catch (e) {}
      if (self.onreadystatechange) { try { self.onreadystatechange(); } catch (e) { window.__gh_log("xhr", e); } }
    };
  }
  LegacyXHR.prototype.open = function (m, u, async, user, pass) {
    try { this._x.open(String(m), String(u), async === undefined ? true : !!async, user || undefined, pass || undefined); }
    catch (e) { window.__gh_log("xhr.open", e); }
  };
  LegacyXHR.prototype.setRequestHeader = function (k, v) { try { this._x.setRequestHeader(k, v); } catch (e) {} };
  LegacyXHR.prototype.send = function (b) { try { this._x.send(b === undefined || b === null ? null : b); } catch (e) { window.__gh_log("xhr.send", e); } };
  LegacyXHR.prototype.abort = function () { try { this._x.abort(); } catch (e) {} };
  LegacyXHR.prototype.getAllResponseHeaders = function () { try { return this._x.getAllResponseHeaders(); } catch (e) { return ""; } };
  LegacyXHR.prototype.getResponseHeader = function (k) { try { return this._x.getResponseHeader(k); } catch (e) { return null; } };

  function Dict() { this._m = Object.create(null); this._k = []; }
  Dict.prototype.Add = function (k, v) { if (!(k in this._m)) this._k.push(k); this._m[k] = v; };
  Dict.prototype.Item = function (k) { return this._m[k]; };
  Dict.prototype.Exists = function (k) { return k in this._m; };
  Dict.prototype.Remove = function (k) { delete this._m[k]; var i = this._k.indexOf(k); if (i >= 0) this._k.splice(i, 1); };
  Dict.prototype.RemoveAll = function () { this._m = Object.create(null); this._k = []; };
  Dict.prototype.Count = function () { return this._k.length; };
  Dict.prototype.Keys = function () { return wrap(this._k.slice()); };
  Dict.prototype.Items = function () { var m = this._m; return wrap(this._k.map(function (k) { return m[k]; })); };

  function DomDoc() { this._xml = null; this.readyState = 0; this.onreadystatechange = null; }
  DomDoc.prototype.loadXML = function (s) {
    try { this._xml = new DOMParser().parseFromString(String(s), "text/xml"); } catch (e) { this._xml = null; }
    this.readyState = 4;
    if (this.onreadystatechange) { try { this.onreadystatechange(); } catch (e) {} }
    return !!this._xml;
  };
  DomDoc.prototype.load = function (u) { return this.loadXML(rpc("file.read", [String(u)]) || ""); };
  DomDoc.prototype.selectNodes = function (q) {
    var out = [];
    try {
      var qq = String(q).replace(/\[\d+\]/g, "");
      var nodes = this._xml ? this._xml.querySelectorAll(qq) : [];
      for (var i = 0; i < nodes.length; i++) {
        (function (n) {
          out.push({
            text: n.textContent, nodeName: n.nodeName, tagName: n.tagName,
            xml: n.outerHTML, baseName: n.nodeName,
            getAttribute: function (a) { return n.getAttribute(a); },
            childNodes: wrap([]), attributes: wrap([])
          });
        })(nodes[i]);
      }
    } catch (e) {}
    return wrap(out);
  };
  DomDoc.prototype.selectSingleNode = function (q) { var n = this.selectNodes(q); return n.length ? n[0] : null; };
  DomDoc.prototype.getElementsByTagName = function (t) { try { return this._xml.getElementsByTagName(t); } catch (e) { return []; } };
  DomDoc.prototype.setProperty = function () {};
  DomDoc.prototype.async = false;

  /* ---------------- lightweight ActiveX table ---------------- */
  var AX = {
    "scripting.filesystemobject": FileSystemObject,
    "wscript.shell": WScriptShell,
    "wscript.network": WScriptNetwork,
    "microsoft.xmlhttp": LegacyXHR,
    "msxml2.xmlhttp": LegacyXHR,
    "msxml2.xmlhttp.3.0": LegacyXHR,
    "msxml2.xmlhttp.6.0": LegacyXHR,
    "msxml.xmlhttp": LegacyXHR,
    "microsoft.xmldom": DomDoc,
    "msxml2.domdocument": DomDoc,
    "msxml2.domdocument.3.0": DomDoc,
    "msxml.domdocument": DomDoc,
    "scripting.dictionary": Dict,
    "shell.application": function () {
      return {
        NameSpace: function (p) {
          return {
            Self: { Path: String(p || "") },
            Items: function () { return wrap([]); },
            ParseName: function () { return null; },
            CopyHere: function () {}, MoveHere: function () {}
          };
        },
        Explore: function (p) { rpc("shell.open", [String(p), true]); },
        Open: function (p) { rpc("shell.open", [String(p), false]); },
        ShellExecute: function (f, a) { rpc("shell.run", [String(f) + (a ? " " + a : ""), 1, false]); },
        Windows: function () { return wrap([]); },
        FindFiles: function () { return null; },
        ToggleDesktop: function () {}
      };
    },
    "adodb.stream": function () {
      var o = { Position: 0, Charset: "utf-8", Type: 2, Size: 0 };
      o.Open = function () {}; o.Close = function () {};
      o.ReadText = function () { return ""; }; o.Read = function () { return ""; };
      o.WriteText = function () {}; o.Write = function () {};
      o.SaveToFile = function () {}; o.LoadFromFile = function () {};
      o.SetEOS = function () {};
      return o;
    },
    "wbemscripting.swbemlocator": function () {
      return {
        ConnectServer: function () {
          return {
            ExecQuery: wmiQuery,
            ExecNotificationQuery: function () { return wrap([]); },
            Get: function () { return null; },
            Security_: null,
            InstancesOf: wmiQuery
          };
        }
      };
    },
    "hnetcfg.fwpolicy2": function () { return { FirewallEnabled: false, Rules: wrap([]) }; }
  };
  /* ---------------- WMI, answered from the host snapshot ----------------
     Sidebar skins read every hardware fact through WMI, which Chromium has no
     concept of — an empty stub is what left the CPU meter on NaN%/0MHz. Answer
     only the exact queries the stock skins issue, from the same live snapshot
     System.Machine is built on. Unknown queries stay empty so the gadget's own
     try/catch fallback keeps control. Temperatures and humidity are never
     invented: an empty set makes the skin print its "not running" notice
     instead of a fabricated number. */
  function wmiQuery(q) {
    var s = String(q || "").toLowerCase();
    var p = {};
    try { p = (window.__ghPerf ? window.__ghPerf() : null) || {}; } catch (e) { p = {}; }
    /* Win32_* facts come from the host (registry + kernel), not from guesses.
       The flyout skins print the literal word "undefined" for every projected
       property the shim leaves out, so each class row carries the full field
       set and the class test comes BEFORE the loose per-property tests below
       ("SELECT Manufacturer FROM Win32_BIOS" used to be answered with the CPU
       vendor because "manufacturer" matched first). */
    var si = null;
    function info() {
      if (si !== null) return si;
      try { si = (window.__ghSys ? window.__ghSys() : null) || {}; } catch (e) { si = {}; }
      return si;
    }
    var log = (p.cores && p.cores.length) || p.count || 1;
    var mhz = p.mhz || 0;
    var nm = p.name || "CPU";
    /* PerfDisk: the disk skins diff these CUMULATIVE totals themselves, so hand
       back raw counters (bytes since boot, busy time in 100-ns ticks) for the
       raw class and a rate/percent view for the formatted one. Empty when the
       host could not read the volume's counters. */
    if (s.indexOf("perfdisk") >= 0 || s.indexOf("perf_formatted") >= 0) {
      var raw = s.indexOf("perfrawdata") >= 0;
      var disks = p.disks || {};
      var mine = /name\s*=\s*'?([a-z])\s*:?'?/i.exec(s);
      var want = mine ? mine[1].toUpperCase() : "";
      var now = Date.now();
      var last = window.__ghDiskLast || (window.__ghDiskLast = { t: now, d: {} });
      var dt = Math.max(0.001, (now - last.t) / 1000);
      var rows = [];
      for (var k in disks) {
        if (!Object.prototype.hasOwnProperty.call(disks, k)) continue;
        if (want && k.toUpperCase() !== want) continue;
        var d = disks[k] || {};
        if (raw) {
          rows.push({
            Name: k + ":", DeviceID: k + ":",
            DiskReadBytesPerSec: d.read || 0,
            DiskWriteBytesPerSec: d.write || 0,
            DiskReadsPerSec: d.reads || 0,
            DiskWritesPerSec: d.writes || 0,
            PercentDiskTime: d.busy || 0,
            Timestamp_PerfTime: d.query || 0,
            Frequency_PerfTime: 10000000
          });
        } else {
          var pr = last.d[k] || {};
          var rb = Math.max(0, (d.read || 0) - (pr.read || 0)) / dt;
          var wb = Math.max(0, (d.write || 0) - (pr.write || 0)) / dt;
          last.d[k] = { read: d.read || 0, write: d.write || 0 };
          var pct = d.query > 0 ? Math.min(100, Math.round(((d.busy || 0) * 100) / d.query)) : 0;
          rows.push({ Name: k + ":", DeviceID: k + ":", PercentDiskTime: pct,
                      DiskReadBytesPerSec: Math.round(rb), DiskWriteBytesPerSec: Math.round(wb) });
        }
      }
      last.t = now;
      return wrap(rows);
    }
    if (s.indexOf("win32_processor") >= 0) {
      var c = info();
      return wrap([{
        Name: c.cpuName || nm,
        Caption: c.cpuCaption || c.cpuName || nm,
        Description: c.cpuCaption || nm,
        Manufacturer: c.cpuVendor || (/amd|ryzen|athlon|threadripper|epyc/i.test(nm) ? "AuthenticAMD" : "GenuineIntel"),
        ProcessorId: c.cpuId || "",
        MaxClockSpeed: c.cpuMhz || mhz,
        CurrentClockSpeed: c.cpuMhz || mhz,
        ExtClock: c.cpuExt || 0,
        L2CacheSize: c.cpuL2 || 0,
        L3CacheSize: c.cpuL3 || 0,
        CurrentVoltage: c.cpuVoltage || 0,
        NumberOfCores: c.cpuCores || log,
        NumberOfLogicalProcessors: c.cpuLogical || log,
        DeviceID: "CPU0",
        Status: "OK"
      }]);
    }
    if (s.indexOf("win32_process") >= 0 && s.indexOf("perf") < 0) {
      /* TopFive10: Select * from Win32_Process → پنج پروسهٔ اول را می‌کشد.
         دادهٔ واقعی از میزبان (machine.procs) با کشِ ۱٫۲ ثانیه‌ای. */
      var nowp = Date.now();
      if (!window.__ghProcCache || nowp - window.__ghProcCache.t > 1200) {
        var plist = [];
        try { plist = rpc("machine.procs", []) || []; } catch (eP) { plist = []; }
        /* گجت‌های قدیمی (TopFive10) یک‌بار در لحظهٔ لود کوئری می‌زنند و نتیجه را
           نگه می‌دارند؛ اگر آن یک‌بار پیش از آماده‌شدنِ پلِ RPC بیفتد، لیست
           برای همیشه خالی می‌ماند. پس تا ۳ بار کوتاه دوباره می‌پرسیم. */
        for (var att = 0; att < 3 && (!plist || !plist.length); att++) {
          var t0 = Date.now();
          while (Date.now() - t0 < 120) { /* انتظارِ کوتاهِ همگام */ }
          try { plist = rpc("machine.procs", []) || []; } catch (eP2) { plist = []; }
        }
        if (!plist || !plist.length) send("log", ["win32_process: empty from host"]);
        window.__ghProcCache = {
          t: nowp,
          rows: (plist || []).map(function (x) {
            return {
              Name: x.name || "",
              ProcessId: x.id | 0,
              ThreadCount: x.threads | 0,
              WorkingSetSize: x.workingSet || 0,
              UserModeTime: String(x.userTime || 0),
              KernelModeTime: String(x.kernelTime || 0),
              VirtualSize: x.workingSet || 0,
              PageFileUsage: 0,
              CommandLine: x.name || "",
              ExecutablePath: x.name || ""
            };
          })
        };
      }
      var prows = (window.__ghProcCache.rows || []).slice(0);
      /* WHERE Name='x.exe' یا Name LIKE 'x%' */
      var mw = /name\s*(?:like\s*)?=\s*'([^']+)'/i.exec(q || "");
      if (!mw) mw = /name\s+like\s+'([^']+)'/i.exec(q || "");
      if (mw) {
        var want = String(mw[1]).replace(/%/g, "").toLowerCase();
        prows = prows.filter(function (r) {
          return String(r.Name).toLowerCase().indexOf(want) === 0;
        });
      }
      return wrap(prows);
    }
    if (s.indexOf("win32_operatingsystem") >= 0) {
      var o = info();
      return wrap([{
        Caption: o.osName || "Windows",
        Name: o.osName || "Windows",
        Version: o.osVersion || "",
        BuildNumber: o.osBuild || "",
        CSDVersion: o.csd || "",
        SerialNumber: o.osSerial || "",
        InstallDate: o.osInstall || "",
        LastBootUpTime: o.osBoot || "",
        NumberOfProcesses: o.processes || 0,
        NumberOfUsers: 1,
        OSArchitecture: o.osArch || "64-bit",
        TotalVisibleMemorySize: (p.totalMB || 0) * 1024,
        FreePhysicalMemory: (p.freeMB || 0) * 1024,
        TotalVirtualMemorySize: (p.pageTotalMB || 0) * 1024,
        FreeVirtualMemory: (p.pageFreeMB || 0) * 1024
      }]);
    }
    if (s.indexOf("win32_bios") >= 0) {
      var b = info();
      return wrap([{
        Name: b.biosVendor ? b.biosVendor + " " + (b.biosVersion || "") : (b.biosVersion || ""),
        Manufacturer: b.biosVendor || "",
        Version: b.biosVersion || "",
        ReleaseDate: b.biosDate || "",
        SerialNumber: b.biosSerial || ""
      }]);
    }
    if (s.indexOf("win32_baseboard") >= 0) {
      var bb = info();
      return wrap([{
        Manufacturer: bb.boardVendor || "",
        Product: bb.boardProduct || "",
        Version: bb.boardVersion || "",
        SerialNumber: bb.boardSerial || ""
      }]);
    }
    if (s.indexOf("win32_computersystem") >= 0) {
      /* All_CPU_Meter draws `#username` straight from these two fields: with
         no Name/UserName the skin renders the literal string "undefined". */
      var cs2 = info();
      return wrap([{
        Name: cs2.host || p.host || "PC",
        UserName: cs2.user || p.user || "",
        Manufacturer: cs2.sysVendor || "System manufacturer",
        Model: cs2.sysProduct || "System Product Name",
        SystemType: cs2.sysType || "x64-based PC",
        NumberOfProcessors: 1,
        TotalPhysicalMemory: (p.totalMB || 0) * 1048576
      }]);
    }
    if (s.indexOf("win32_pagefileusage") >= 0) {
      return wrap([{ AllocatedBaseSize: p.pageTotalMB || 0, CurrentUsage: p.pageUsedMB || 0, PeakUsage: p.pageUsedMB || 0 }]);
    }
    if (s.indexOf("numberofprocessors") >= 0) return wrap([{ NumberOfProcessors: 1 }]);
    if (s.indexOf("numberofcores") >= 0) return wrap([{ NumberOfCores: log }]);
    if (s.indexOf("currentclockspeed") >= 0) return wrap([{ CurrentClockSpeed: mhz, Name: nm, DeviceID: "CPU0" }]);
    if (s.indexOf("maxclockspeed") >= 0) return wrap([{ MaxClockSpeed: mhz }]);
    if (s.indexOf("manufacturer") >= 0) {
      return wrap([{ Manufacturer: /amd|ryzen|athlon|threadripper|epyc/i.test(nm) ? "AuthenticAMD" : "GenuineIntel", Name: nm }]);
    }
    if (s.indexOf("win32_battery") >= 0) return wrap([]);
    if (s.indexOf("sensor") >= 0) {
      /* only the CPU clock sensor is something the host can actually read */
      if (s.indexOf("clock") >= 0) return wrap([{ Value: mhz, DeviceId: "/intelcpu/0/clock/1" }]);
      return wrap([]);
    }
    return wrap([]);
  }

  function makeActiveX(name) {
    var key = String(name || "").toLowerCase();
    var Ctor = AX[key];
    if (Ctor) { try { return new Ctor(); } catch (e) { window.__gh_log("ax:" + key, e); return {}; } }
    window.__gh_log("ax-unsupported", name);
    send("log", ["unsupported ActiveXObject: " + name]);
    return { __ghUnsupported: key };
  }
  try {
    Object.defineProperty(window, "ActiveXObject", { configurable: true, writable: true, value: function (n) { return makeActiveX(n); } });
  } catch (e) { window.ActiveXObject = function (n) { return makeActiveX(n); }; }
  /* bare-global helpers the skins expect from JScript */
  try {
    Object.defineProperty(window, "Enumerator", { configurable: true, writable: true, value: Enumerator });
  } catch (e) { window.Enumerator = Enumerator; }
  try {
    window.GetObject = function (moniker) {
      var s = String(moniker || "").toLowerCase();
      if (s.indexOf("winmgmts") >= 0 || s.indexOf("win32") >= 0) {
        return { ExecQuery: wmiQuery, ExecNotificationQuery: function () { return wrap([]); }, InstancesOf: wmiQuery };
      }
      return makeActiveX(moniker);
    };
  } catch (e) {}

  /* ---------------- System.Gadget ---------------- */
  var Flyout = {
    file: "", width: 300, height: 200, autoHide: true,
    onShow: null, onHide: null, onshow: null, onhide: null,
    _open: false,
    document: null,
    _show: function (v) {
      v = !!v;
      this._open = v;
      if (v) { send("flyout.show", [this.file, this.width | 0, this.height | 0]); }
      else { send("flyout.hide", []); }
      var h = v ? (this.onShow || this.onshow) : (this.onHide || this.onhide);
      if (h) { try { h(); } catch (e) { window.__gh_log("flyout.cb", e); } }
    }
  };
  /* legacy gadgets assign .show = true / .show = false; a few call .Show() */
  Object.defineProperty(Flyout, "show", {
    configurable: true,
    get: function () { return this._open; },
    set: function (v) { this._show(v); }
  });
  Object.defineProperty(Flyout, "Show", {
    configurable: true,
    get: function () { return this._open; },
    set: function (v) { this._show(v); }
  });
  Flyout.showFlyout = function () { this._show(true); };
  Flyout.hideFlyout = function () { this._show(false); };

  /* ── قانون یکپارچهٔ درصد (نقطهٔ واحد برای همهٔ گجت‌ها) ─────────────────
     هر گجتی که «pct» را در ستینگ خودش می‌نویسد، باید همان لحظه میزبان را هم
     خبر کند تا کادر و زوم پنجره روی همان درصد برود. قبلاً فقط در فروشگاه
     ذخیره می‌شد: ویجت نه بزرگ می‌شد و نه کوچک، و چون صفحهٔ گجت خودش اندازهٔ
     چیدمان را در pct ضرب می‌کرد، محتوا از ویوپورت سرریز می‌شد و «بهم
     می‌ریخت». اینجا یک‌جا برای شمسی، SoundDeck، IP، تقویم و بقیه حل می‌شود. */
  function applyPctFromSetting(n, v) {
    try {
      if (String(n).toLowerCase() !== "pct") return;
      var p = parseInt(v, 10);
      if (!(p >= 75 && p <= 150)) return;
      if (window.__ghApplyingPct) return;
      CFG.pct = p;
      window.__ghApplyingPct = 1;
      send("size.pct", [p]);
      setTimeout(function () { window.__ghApplyingPct = 0; }, 80);
      var s = document.getElementById("gh-size-val");
      if (s) s.textContent = p + "%";
      var r = document.querySelector("#gh-size input[type=range]");
      if (r) r.value = p;
    } catch (e) {}
  }

  var Settings = {
    read: function (n) { return sget(n); },
    write: function (n, v) { var r = sset(n, v); applyPctFromSetting(n, v); return r; },
    readString: function (n, d) { var v = sget(n); return (v === "" || v == null) ? (d === undefined ? "" : d) : String(v); },
    writeString: function (n, v) { var r = sset(n, v); applyPctFromSetting(n, v); return r; },
    readNumber: function (n, d) { var v = sget(n); var f = parseFloat(v); return isNaN(f) ? (d === undefined ? 0 : d) : f; },
    writeNumber: function (n, v) { var r = sset(n, v); applyPctFromSetting(n, v); return r; },
    all: function () { if (!memAll) memAll = rpc("settings.all", []) || {}; return memAll; }
  };

  var Gadget = {
    /* IE مسیر را بدون اسلش پایانی می‌دهد؛ گجت‌ها خودشان «\\core\\x.exe» را
       می‌چسبانند. با اسلش پایانی، مسیر «...gadget\\core\\...» می‌شد و
       cmd.exe آن را پیدا نمی‌کرد. */
    path: String(CFG.path || "").replace(/[\\/]+$/, ""),
    name: CFG.name || document.title || "",
    version: CFG.version || "1.0",
    docked: true,
    visible: true,
    settingsUI: "",
    document: document,
    Settings: Settings,
    Flyout: Flyout,
    /* نقشِ فرستنده همراه درخواست میرود: از صفحهٔ تنظیمات یعنی «این دیالوگ را
       ببند»، از گجت یعنی «گجت را ببند». بدون این، دکمهٔ بستنِ ستینگهای قدیمی
       خودِ گجت را میکشت. */
    close: function () { send("close", [CFG.role || "main"]); },
    HideAll: function () { send("hideAll", []); },
    showSettings: function () { send("settings.show", []); },
    beginDrag: function () { send("drag", []); },
    endDrag: function () {},
    onDock: null, onUndock: null, onShowSettings: null, onSettingsClosing: null, onSettingsClosed: null,
    onvisibilitychange: null, ondockchanged: null, onmaximize: null, onrestore: null
  };

  /* فرمانِ ویندوز: مسیرهای اسکین‌ها فاصله دارند («Windows Sidebar») و بدون
     کوتیشن، cmd.exe مسیر را نصفه اجرا می‌کند و «هیچ اتفاقی نمی‌افتد».
     اسلشِ دوتایی (path + "\\core") هم اینجا جمع می‌شود. */
  function cmdPath(p) {
    var BS = String.fromCharCode(92);
    var s = String(p == null ? "" : p).trim();
    var unc = s.indexOf(BS + BS) === 0;
    while (s.indexOf(BS + BS) >= 0) s = s.split(BS + BS).join(BS);
    if (unc) s = BS + s;
    if (/^".*"$/.test(s)) return s;
    if (/\s/.test(s)) return '"' + s + '"';
    return s;
  }

  window.__ghCmdPath = cmdPath; /* قلاب دیباگ: بررسی رشتهٔ نهاییِ فرمان */

  var System = {
    Gadget: Gadget,
    Shell: {
      /* گجت‌های دست‌نویس مسیر هلپر را با System.Shell.ExpandEnvironmentStrings
         می‌سازند؛ نسخهٔ اصلی سایدبار این متد را دارد و نبودنش باعث می‌شد
         findHelper داخل try/catch رشتهٔ خالی برگرداند و گجت «helper not found»
         نشان دهد. */
      ExpandEnvironmentStrings: function (s) { return rpc("env.expand", [String(s)]) || String(s); },
      execute: function (a, b) { rpc("shell.run", [cmdPath(a) + (b ? " " + b : ""), 1, false]); return true; },
      executeFile: function (f, a) { rpc("shell.run", [cmdPath(f) + (a ? " " + a : ""), 1, false]); return true; },
      openItem: function (p) { rpc("shell.open", [String(p), false]); },
      showItemInFolder: function (p) { rpc("shell.open", ["/select," + p, false]); },
      chooseFile: function (name, filter, multi) {
        var r = rpc("shell.chooseFile", [String(name || ""), String(filter || ""), !!multi]);
        return r == null ? "" : String(r);
      },
      saveFileDialog: function (name, filter, def) { return String(rpc("shell.saveFile", [String(name || ""), String(filter || ""), String(def || "")]) || ""); },
      itemFromFileDrop: function (p) { return { path: String(p || ""), name: base(p), isFolder: false, isFile: true, extendedProperty: function () { return ""; }, InvokeVerb: function () {} }; },
      itemFromFileDrop: function (p) { return System.Shell.itemFromFileDrop(p); },
      Item: function (p) { return { path: p, name: base(p), isFolder: false, isFile: true, InvokeVerb: function () {} }; },
      Folder: { knownFolders: function () { return wrap([]); } },
      showDesktop: function () { rpc("shell.open", ["shell:Desktop", false]); },
      /* System.Shell.drive(letter) — live Win32 data; the gadget calls this
         with a bare letter and reads .driveType/.volumeLabel/.freeSpace/
         .totalSize/.isReady. Sizes arrive in MB (see rpc.rs drive_json). */
      drive: function (letter) {
        var d = rpc("shell.drive", [String(letter == null ? "" : letter)]);
        if (!d || typeof d !== "object") {
          d = { driveType: 0, volumeLabel: "", freeSpace: 0, totalSize: 0, isReady: false, format: "" };
        }
        d.type = d.driveType;
        return d;
      },
      drives: function () { return wrap(rpc("shell.drives", []) || []); },
      RecycleBin: { folderCount: 0, fileCount: 0, size: 0 },
      NameSpace: function (p) { return System.Shell.Folder; }
    },
    Environment: {
      getEnvironmentVariable: function (n) { return String(rpc("env.get", [String(n)]) || ""); },
      expandEnvironmentStrings: function (s) { return String(rpc("env.expand", [String(s)]) || s); }
    },
    Time: {
      getLocalTime: function () { return new Date(); },
      timeZones: wrap([{ name: "(GMT) Greenwich Mean Time", bias: 0, standardName: "GMT", displayName: "(GMT) Greenwich Mean Time" }])
    },
    Machine: (function () {
      /* System.Machine in real Sidebar came straight from the kernel. Here the
         host samples it and we expose the latest snapshot as live getters, so
         gadgets that read per-core usage / free RAM every tick get real numbers.
         One RPC call at most every 700 ms, however many reads happen. */
      var _p = null, _at = 0;
      function perf() {
        var now = Date.now();
        if (!_p || now - _at > 700) {
          _p = rpc("machine.perf", []) || null;
          _at = now;
        }
        return _p || { cores: [], totalMB: 0, freeMB: 0, name: "CPU", mhz: 0 };
      }
      function cores() {
        var p = perf();
        return wrap((p.cores || []).map(function (c) {
          return {
            name: c.name || "CPU",
            speed: c.mhz || 0,
            mhz: c.mhz || 0,
            usage: c.usage || 0,
            usagePercentage: c.usage || 0
          };
        }));
      }
      var m = {
        processorArchitecture: "AMD64",
        osVersion: String(rpc("machine.os", []) || "10.0")
      };
      Object.defineProperty(m, "totalMemory", { configurable: true, get: function () { return perf().totalMB || 0; } });
      Object.defineProperty(m, "availableMemory", { configurable: true, get: function () { return perf().freeMB || 0; } });
      Object.defineProperty(m, "CPUs", { configurable: true, get: function () { return cores(); } });
      Object.defineProperty(m, "name", { configurable: true, get: function () { return perf().name || "CPU"; } });
      Object.defineProperty(m, "mhz", { configurable: true, get: function () { return perf().mhz || 0; } });
      /* the WMI shim answers from the same snapshot */
      window.__ghPerf = perf;
      /* static Win32_* facts (OS/BIOS/board/CPU identity) — read once per page,
         the host pulls them from the registry so they never change while the
         gadget lives. */
      var _si = null;
      window.__ghSys = function () {
        if (!_si) {
          try { _si = rpc("machine.sysinfo", []) || {}; } catch (e) { _si = {}; }
        }
        return _si;
      };
      return m;
    })(),
    Sound: {
      playSound: function (n) { send("sound", [String(n)]); },
      PlaySound: function (n) { send("sound", [String(n)]); }
    },
    Debug: {
      outputString: function (s) { try { console.log("[gadget]", s); } catch (e) {} send("log", [String(s)]); },
      OutputString: function (s) { System.Debug.outputString(s); },
      fail: function (s) { System.Debug.outputString("FAIL: " + s); },
      assert: function (b, s) { if (!b) System.Debug.fail(s); }
    },
    Network: { online: true, isOnline: true, ConnectionType: "LAN" }
  };
  window.System = System;
  try { if (!window.external) window.external = {}; } catch (e) {}

  /* flyout page lifecycle.
     Legacy flyout docs declare their own size (body's inline width/height, or
     just overflow the small default window) - the host used to keep the flyout
     at a fixed 300x200, so anything wider/taller got clipped. Measure the
     document's real extent and let the host resize to it. */
  if (CFG.role === "flyout") {
    var __ghFlyMsg = function () {
      var w = 0, h = 0;
      var b = document.body;
      /* The body's declared box is the skin's *minimum*: flyout.css says
         350x300 but the skin's own sizeMode() rewrites it to 310x178 and lets
         the rows overflow. Never measure the documentElement here - legacy
         pages stretch <html> to the viewport, so de.scrollHeight just echoes
         back the current window height and every report grew the flyout by
         another few pixels until it hit the work-area ceiling. */
      if (b) {
        var sw = parseInt((b.style && b.style.width) || "", 10);
        var sh = parseInt((b.style && b.style.height) || "", 10);
        if (isFinite(sw) && sw > w) w = sw;
        if (isFinite(sh) && sh > h) h = sh;
      }
      /* Then the real painted extent of the rows, skipping any element that is
         itself stretched to the viewport (wrapper divs). */
      var vw = window.innerWidth || 0, vh = window.innerHeight || 0;
      var all;
      try { all = document.querySelectorAll("body *"); } catch (e) { all = []; }
      for (var i = 0; i < all.length; i++) {
        var e = all[i];
        var t = String(e.tagName || "").toUpperCase();
        if (t === "SCRIPT" || t === "STYLE" || t === "LINK" || t === "META") continue;
        var r;
        try { r = e.getBoundingClientRect(); } catch (e2) { continue; }
        if (!r || (!r.width && !r.height)) continue;
        var cs;
        try { cs = window.getComputedStyle(e); } catch (e3) { cs = null; }
        if (cs && (cs.display === "none" || cs.visibility === "hidden" || cs.position === "fixed")) continue;
        if (vw && vh && r.width >= vw - 2 && r.height >= vh - 2) continue;
        var rx = Math.ceil(r.right + (window.pageXOffset || 0));
        var rb = Math.ceil(r.bottom + (window.pageYOffset || 0));
        if (rx > w) w = rx;
        if (rb > h) h = rb;
      }
      /* آخرین گزینه: جعبهٔ خودِ body — اما فقط اگر به viewport کشیده نشده باشد.
         صفحات فلای‌اوت قدیمی body را بدون عرض/ارتفاع می‌گذارند و مرورگر آن را
         به اندازهٔ پنجره پهن می‌کند؛ خواندنش یعنی «اندازهٔ پنجره = اندازهٔ
         پنجره» و رشد بی‌پایان (پنل Shutdown ۲۹۰×۱۹۴ شده بود). */
      if (b) {
        if (b.offsetWidth > w && (!vw || b.offsetWidth < vw - 2)) w = b.offsetWidth;
        if (b.offsetHeight > h && (!vh || b.offsetHeight < vh - 2)) h = b.offsetHeight;
      }
      /* فلای‌اوت باید دقیقاً به اندازهٔ محتوایش باشد. اگر پنجره از محتوا بلندتر
         شود، آن ناحیه با رنگ پس‌زمینهٔ وب‌ویو (مشکی) پر می‌شود و همان
         «بک‌گراند اضافی»ی می‌شود که کاربر بارها دیده بود؛ اگر کوتاه‌تر شود،
         ردیف‌ها بریده می‌شوند. اسکین هم ردیف‌ها را absolute می‌چیند، پس body
         خودش اسکرول نمی‌خورد و ارتفاع واقعی = انتهای آخرین ردیف. */
      /* رنگ بوم: اسکین فقط جعبهٔ ۱۷۸ پیکسلی <body> را رنگ می‌کند و بقیهٔ
         محتوا (که تا ۶۱۳ می‌رود) بیرون آن جعبه است. اگر بومِ سند هم همان رنگ
         را نگیرد، آن نوار پایینی مشکیِ خام می‌ماند - همان «بک‌گراند اضافی».
         پس رنگ محاسبه‌شدهٔ body را روی <html> هم می‌گذاریم. */
      try {
        if (b) {
          var bcol = window.getComputedStyle(b).backgroundColor;
          if (bcol && bcol !== "transparent" && bcol !== "rgba(0, 0, 0, 0)") {
            document.documentElement.style.background = bcol;
          }
        }
      } catch (e4) {}
      /* خودِ flyout.css می‌گوید body ارتفاع ۳۰۰px و overflow:auto دارد؛
         اسکین بعد از آن ارتفاع را به ۱۷۸ می‌برد ولی ردیف‌ها تا ۶۱۳ می‌روند.
         پنجره‌ای به ارتفاع کل محتوا روی خودِ گجت می‌افتد، پس همان طرح اصلی
         سایدبار را برمی‌گردانیم: ارتفاع محدود + اسکرول داخلی. */
      if (w > 40 && h > 30) {
        var capH = Math.min(h, 320);
        send("flyout.ready", [w, capH, window.devicePixelRatio || 1]);
      } else {
        send("flyout.ready", []);
      }
    };
    document.addEventListener("DOMContentLoaded", __ghFlyMsg);
    window.addEventListener("load", function () { __ghFlyMsg(); setTimeout(__ghFlyMsg, 120); });
    window.addEventListener("keydown", function (e) { if (e.key === "Escape") send("flyout.hide", []); });
  }

  /* Deep content extent: legacy skins nest their rows inside absolutely
     positioned container divs, so a shallow scan of body.children reports the
     container's own CSS box (All_CPU_Meter: 220) and misses the rows that
     overflow past it - the bottom rows got clipped mid-row. Walk *every*
     element and take the furthest rendered edge in document coordinates. */
  function contentExtent() {
    var maxR = 0, maxB = 0;
    var all;
    try { all = document.querySelectorAll("*"); } catch (e) { return [0, 0]; }
    var b0 = document.body;
    var b0w = Math.ceil((b0 && b0.offsetWidth) || 0);
    var b0h = Math.ceil((b0 && b0.offsetHeight) || 0);
    for (var i = 0; i < all.length; i++) {
      var e = all[i];
      var t = String(e.tagName || "").toUpperCase();
      if (t === "SCRIPT" || t === "STYLE" || t === "LINK" || t === "META" || t === "HEAD" || t === "TITLE") continue;
      var r = null;
      try { r = e.getBoundingClientRect(); } catch (e2) { continue; }
      if (!r || (!r.width && !r.height)) continue;
      var cs = null;
      try { cs = window.getComputedStyle(e); } catch (e3) {}
      if (cs && (cs.display === "none" || cs.visibility === "hidden" || cs.position === "fixed")) continue;
      /* Legacy skins park off-screen panels (settings fly-outs, template
         stencils) far to the side or thousands of px below their frame.
         Counting those made the CPU meter claim 442x4848. Only elements that
         live in the gadget's own column may stretch the window: inside the
         frame's x-range, and not parked far below it. */
      if (b0w && r.left > b0w + 24) continue;
      if (b0h && r.top > b0h + 240) continue;
      var x = r.right + (window.pageXOffset || 0);
      var y = r.bottom + (window.pageYOffset || 0);
      if (x > maxR) maxR = x;
      if (y > maxB) maxB = y;
    }
    return [Math.ceil(maxR), Math.ceil(maxB)];
  }

  /* A skin that pins a container's height with overflow:hidden hides its own
     rows permanently - growing the window cannot reveal them. Release only the
     elements that are *actually* clipping visible content. */
  function unclip() {
    var all, n = 0;
    try { all = document.querySelectorAll("*"); } catch (e) { return 0; }
    for (var i = 0; i < all.length; i++) {
      var e = all[i];
      try {
        if (!e.clientHeight || e.scrollHeight <= e.clientHeight + 1) continue;
        var cs = window.getComputedStyle(e);
        if (!cs || cs.overflowY === "visible") continue;
        e.style.overflow = "visible";
        e.style.maxHeight = "none";
        n++;
      } catch (e2) {}
    }
    return n;
  }

  /* one-shot forensic dump: which elements are stretching the box */
  var __ghDomDumped = false;
  function dumpDom() {
    if (__ghDomDumped) return;
    __ghDomDumped = true;
    try {
      var b = document.body;
      var b0w = Math.ceil((b && b.offsetWidth) || 0), b0h = Math.ceil((b && b.offsetHeight) || 0);
      var all = document.querySelectorAll("*"), list = [];
      for (var i = 0; i < all.length; i++) {
        var e = all[i], t = String(e.tagName || "").toUpperCase();
        if (t === "SCRIPT" || t === "STYLE" || t === "LINK" || t === "META" || t === "HEAD" || t === "TITLE") continue;
        var r; try { r = e.getBoundingClientRect(); } catch (x) { continue; }
        if (!r || (!r.width && !r.height)) continue;
        var cs; try { cs = window.getComputedStyle(e); } catch (x2) { cs = null; }
        list.push([Math.round(r.right), Math.round(r.bottom), t, e.id || "",
          String(e.className || "").slice(0, 24), cs ? cs.overflowY : "?", cs ? cs.position : "?"]);
      }
      list.sort(function (a, c) { return (c[1] - a[1]) || (c[0] - a[0]); });
      var out = ["body=" + b0w + "x" + b0h, "n=" + list.length];
      for (var k = 0; k < 6 && k < list.length; k++) out.push("B:" + list[k].join("|"));
      list.sort(function (a, c) { return (c[0] - a[0]) || (c[1] - a[1]); });
      for (var k2 = 0; k2 < 4 && k2 < list.length; k2++) out.push("R:" + list[k2].join("|"));
      window.__ghDbg("dom", out);
    } catch (e) {}
  }

  /* tell the host how big the gadget's body actually wants to be.
     فلای‌اوت‌ها این مسیر را ندارند: آن‌ها اندازهٔ خود را با `flyout.ready`
     جداگانه اعلام می‌کنند و اگر `size` هم بفرستند، میزبان همان عدد را روی
     پنجرهٔ گجت *اصلی* اعمال می‌کند و ویجت تا ارتفاع فلای‌اوت باد می‌کند
     (همان ۲۲۰ → ۶۱۳ پیکسلی که مدام دیده می‌شد). */
  /* اندازهٔ اعلامشدهٔ صفحهٔ ستینگ: اول inline روی body، بعد اولین قاعدهٔ CSS
     که برای body عرض/ارتفاع px تعیین کرده. این «قانون مشترک» است: هر صفحه—
     اسکین قدیمی یا گجت دستنویس—اندازهٔ خودش را همینجا اعلام میکند. */
  function declaredSize() {
    var w = 0, h = 0, sb = document.body;
    if (!sb) return [0, 0];
    if (/px$/.test(sb.style.width)) w = parseFloat(sb.style.width) || 0;
    if (/px$/.test(sb.style.height)) h = parseFloat(sb.style.height) || 0;
    try {
      for (var i = 0; i < document.styleSheets.length; i++) {
        var rs = null;
        try { rs = document.styleSheets[i].cssRules; } catch (e) { rs = null; }
        if (!rs) continue;
        for (var j = 0; j < rs.length; j++) {
          var r = rs[j];
          if (!r.style || !r.selectorText) continue;
          var sel = r.selectorText.replace(/\s+/g, " ");
          if (!/(^|, ?)(html ?[,>] ?)?body ?($|,|:)/.test(sel)) continue;
          if (!w && r.style.width && /px$/.test(r.style.width)) w = parseFloat(r.style.width) || 0;
          if (!h && r.style.height && /px$/.test(r.style.height)) h = parseFloat(r.style.height) || 0;
        }
      }
    } catch (e2) {}
    return [w, h];
  }

  /* ارتفاع نوار دکمههای تأیید/انصراف ته دیالوگ تنظیمات */
  var OKBAR_H = 30;

  /* ── قانون یکپارچهٔ «نوارهای ته پنجره» ────────────────────────────────────
     کاربر: «عدد ۱۰۰٪ روی دکمه‌های تأیید/انصراف افتاده، ستینگ بهم‌ریخته».
     ریشه: هر دو نوار (ردیف اندازه و تأیید/انصراف) با bottom:0 ساخته می‌شدند
     و روی هم می‌افتادند. قانون واحد: دکمه‌های تأیید/انصراف *همیشه* ته
     پنجره‌اند (bottom:0) و ردیف اندازه *همیشه* دقیقاً بالای آن‌ها می‌نشیند
     (bottom:var(--gh-size-b)). این متغیر از حضور واقعی هر دو نوار محاسبه
     می‌شود، پس ترتیب نصب مهم نیست. مجموع ارتفاع رزروشده تغییری نمی‌کند
     (GH_ROW_H سمت Rust + OKBAR_H اینجا = ۶۰px). */

  /* عرض نوارهای پایین را به عرض واقعی پنجره قفل می‌کند (مستقل از vw و
     مقیاس مؤثر صفحه) — «نوار ساز اطرافش کات شده». */
  function ghPinBars() {
    try {
      var vwpx = window.innerWidth || 0;
      if (vwpx < 40) return;
      var scale = 1;
      try {
        var pr = document.createElement("div");
        pr.style.cssText = "position:fixed;left:0;top:0;width:100px;height:1px;visibility:hidden";
        document.body.appendChild(pr);
        var pw = pr.getBoundingClientRect().width;
        document.body.removeChild(pr);
        if (pw > 20) scale = pw / 100;
      } catch (eA) { }
      if (!(scale > 0.2 && scale < 5)) scale = 1;
      /* بدون اسکرول‌بار، نوار دقیقاً به عرض پنجره می‌رسد (۱۰px آخر خالی
         نمی‌ماند). فقط برای دیالوگ‌ها که اندازه‌شان با محتوا تنظیم می‌شود. */
      try {
        var rl = String(CFG.role || "main");
        if (rl === "settings" || rl === "flyout") {
          document.documentElement.style.setProperty("overflow", "hidden", "important");
          document.body.style.setProperty("overflow", "hidden", "important");
          /* اسکرول‌بار کلاسیک حتی با overflow:auto هم ۱۰px از عرض ICB کم
             می‌کند و نوارها کوتاه می‌مانند؛ پنهانش می‌کنیم (پنجره به اندازهٔ
             محتوا ساخته می‌شود، اسکرول لازم نیست). */
          if (!document.getElementById("gh-nosb")) {
            var sb2 = document.createElement("style");
            sb2.id = "gh-nosb";
            sb2.textContent =
              "html,body{scrollbar-width:none !important;-ms-overflow-style:none !important;}" +
              "html::-webkit-scrollbar,body::-webkit-scrollbar{width:0 !important;height:0 !important;display:none !important;}";
            (document.head || document.documentElement).appendChild(sb2);
          }
        }
      } catch (eOv) { }
      var wpx = Math.round(vwpx / scale) + "px";
      var ids = ["gh-size", "gh-okbar"];
      for (var i = 0; i < ids.length; i++) {
        var el = document.getElementById(ids[i]);
        if (!el) continue;
        el.style.setProperty("left", "0px", "important");
        el.style.setProperty("right", "auto", "important");
        el.style.setProperty("width", wpx, "important");
      }
    } catch (eB) { }
  }
  window.__ghPinBars = ghPinBars;

  function syncBottomBars() {
    try {
      var hasOK = !!document.getElementById("gh-okbar");
      var hasSize = !!document.getElementById("gh-size");
      var off = (hasOK && hasSize) ? OKBAR_H : 0;
      document.documentElement.style.setProperty("--gh-size-b", off + "px");
      if (window.__ghSizeBarSet) window.__ghSizeBarSet(off);
      /* عرض نوارها را دستی به عرض واقعی پنجره قفل می‌کنیم: در بعضی صفحات
         `100vw` کمتر از `innerWidth` حساب می‌شود (زوم/مقیاس WebView2) و
         نوار از لبهٔ راست کوتاه می‌ماند — همان «نوار سایز اطرافش کات شده». */
      var vwpx = (window.innerWidth || 0);
      /* بعضی صفحات یک مقیاس مؤثر روی body دارند (زوم/ترنسفورم والد) که
         `vw` و عرض عنصر fixed را کوچک‌تر از innerWidth می‌کند. مقیاس واقعی را
         با یک پروب اندازه می‌گیریم تا نوار دقیقاً لبه‌به‌لبه شود. */
      var gscale = 1;
      try {
        var pr = document.createElement("div");
        pr.style.cssText = "position:fixed;left:0;top:0;width:100px;height:1px;visibility:hidden";
        document.body.appendChild(pr);
        var pw0 = pr.getBoundingClientRect().width;
        document.body.removeChild(pr);
        if (pw0 > 20) gscale = pw0 / 100;
      } catch (e10) { }
      if (gscale < 0.2 || gscale > 5) gscale = 1;
      if (vwpx > 40) {
        var bars = ["gh-size", "gh-okbar"];
        for (var bi = 0; bi < bars.length; bi++) {
          var el = document.getElementById(bars[bi]);
          if (!el) continue;
          el.style.setProperty("left", "0px", "important");
          el.style.setProperty("right", "auto", "important");
          el.style.setProperty("width", Math.round(vwpx / gscale) + "px", "important");
        }
      }
    } catch (e) {}
  }

  /* ── قانون یکپارچهٔ «تأیید/انصراف» ────────────────────────────────────────
     کاربر: «صفحهٔ ستینگ دکمهٔ ok و cancel ندارد». سایدبارِ واقعی هم ته هر
     دیالوگ تنظیمات همین دو دکمه را داشت. یک نوار مشترک برای همهٔ ستینگها
     (گجتهای خودمان و اسکینهای قدیمی) با یک ظاهر واحد.
     – «تأیید»: مقادیر همین حالا در استور نشستهاند؛ فقط دیالوگ بسته میشود.
     – «انصراف»: میزبان عکس فوریِ لحظهٔ باز شدن را برمیگرداند (اندازه و همهٔ
       تنظیمات) و گجت را دوباره بار میکند. */
  function installOkCancelBar() {
    try {
      if (CFG.role !== "settings") return;
      window.__ghOKBar = 1;
      if (!document.body || document.getElementById("gh-okbar")) return;
      var css = document.createElement("style");
      css.id = "gh-okbar-css";
      /* پالتِ نوار بر اساسِ روشن/تیرهٔ خودِ صفحه انتخاب می‌شود. قبلاً همیشه
         تیره بود؛ روی ستینگ‌های قدیمی که سطحشان روشن است، متنِ روشن روی
         دکمهٔ روشن می‌افتاد و خوانده نمی‌شد. */
      var lightPage = false;
      try {
        var noneFn = function (c) { return !c || c === "transparent" || c === "rgba(0, 0, 0, 0)"; };
        var bgv = getComputedStyle(document.body).backgroundColor;
        if (noneFn(bgv)) bgv = getComputedStyle(document.documentElement).backgroundColor;
        var mm = /rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(bgv || "");
        if (mm) lightPage = (0.2126 * (+mm[1]) + 0.7152 * (+mm[2]) + 0.0722 * (+mm[3])) > 140;
      } catch (e3) {}
      /* اگر سطحِ روشنِ ستینگ‌های قدیمی تزریق شده، نوار هم روشن می‌شود
         (body خودش شفاف است و تشخیصِ رنگ گمراه می‌شد). */
      if (document.getElementById("gh-surface")) lightPage = true;
      var btn = lightPage
        ? "background:rgba(255,255,255,.92);border:1px solid rgba(0,0,0,.30);"
          + "color:#101010;text-shadow:none;"
        : "background:rgba(12,16,24,.20);border:1px solid rgba(255,255,255,.22);"
          + "color:#eaf0fa;text-shadow:0 1px 2px rgba(0,0,0,.95);";
      var btnHover = lightPage
        ? "background:#ffffff;color:#000;"
        : "background:rgba(12,16,24,.78);color:#fff;";
      var btnOk = lightPage
        ? "background:#1c7a4e;border-color:#166340;color:#fff;"
        : "background:rgba(20,120,74,.55);border-color:rgba(130,255,185,.38);";
      css.textContent = ""
        + "#gh-okbar{position:fixed;left:0;right:0;bottom:0;height:" + OKBAR_H + "px;"
        + "display:flex;align-items:center;justify-content:flex-end;gap:6px;"
        + "padding:0 8px;box-sizing:border-box;z-index:2147483200;"
        + "font:12px 'Segoe UI',Tahoma,sans-serif;direction:rtl;}"
        + "#gh-okbar>b{border-radius:6px;padding:3px 14px;cursor:pointer;"
        + btn
        + "-webkit-user-select:none;user-select:none;}"
        + "#gh-okbar>b:hover{" + btnHover + "}"
        + "#gh-okbar>b.ghok{" + btnOk + "}";
      (document.head || document.documentElement).appendChild(css);
      var bar = document.createElement("div");
      bar.id = "gh-okbar";
      function mkb(cls, label, title, key) {
        var b = document.createElement("b");
        b.className = cls;
        b.textContent = label;
        b.title = title;
        /* mousedown نه click: نوار روی پنجرهٔ بدون قاب است و mousedown
           سراسریِ درگ نباید این کلیک را بدزدد. */
        b.onmousedown = function (ev) {
          if (ev) { ev.preventDefault(); ev.stopPropagation(); }
          try {
            if (key === "settings.ok") {
              /* مهم: نوشتنِ اسکین‌ها ممکن است async باشد (send/IPC)؛ بستنِ
                 فوریِ پنجره نوشتن‌های در راه را می‌کشد (TopFive10 فقط کلیدِ
                 اول را ذخیره می‌کرد و بقیه گم می‌شد). ۲۰۰ms فرصت می‌دهیم. */
              commitSkinSettings();
              setTimeout(function () { send("settings.ok", []); }, 200);
            } else {
              send(key, []);
            }
          } catch (e) { window.__gh_log("okbar", e); }
          return false;
        };
        return b;
      }
      /* ── قانون یکپارچهٔ «تأیید» ──────────────────────────────────────────
         اسکین‌های 8GadgetPack مقادیر را در `SettingsClosing` می‌نویسند و
         عناصر فرم را از DOMِ *همین* صفحه می‌خوانند (Hours.value، chkShutdown…).
         پس تأیید باید آن قلاب را در context صفحهٔ تنظیمات صدا بزند؛ وگرنه هیچ
         مقداری ذخیره نمی‌شود و «تأیید» فقط دیالوگ را می‌بندد. */
      function commitSkinSettings() {
        try {
          if (CFG.role !== "settings") return;
          var fired = 0;
          var cands = [window.SettingsClosing, window.onSettingsClosing,
                       window.settingsClosing];
          try {
            if (window.System && System.Gadget) cands.push(System.Gadget.onSettingsClosing);
          } catch (e) {}
          for (var i = 0; i < cands.length; i++) {
            try {
              if (typeof cands[i] === "function") {
                /* رویداد واقعیِ سایدبار: اسکینها با event.Action.commit مقایسه
                   میکنند؛ ندادن Action → TypeError → هیچ مقداری ذخیره نمیشد. */
                cands[i]({ Action: { cancel: 0, commit: 1 }, closeAction: 1, cancel: false });
                fired++;
              }
            } catch (e) { window.__gh_log("commit", e); }
          }
          window.__gh_log("ok-commit", "handlers=" + fired);
        } catch (e) { window.__gh_log("commit", e); }
      }
      /* در RTL، فرزند اول سمت راست می‌نشیند؛ پس «تأیید» اول اضافه می‌شود تا
               سمت راست باشد (استاندارد فارسی) و «انصراف» بعدش سمت چپ. */
            bar.appendChild(mkb("ghok", "تأیید", "ذخیره و بستن", "settings.ok"));
            bar.appendChild(mkb("ghcancel", "انصراف", "بازگشت به مقادیر قبلی", "settings.cancel"));
      document.body.appendChild(bar);
      try { if (window.__ghPinBars) { __ghPinBars(); setTimeout(__ghPinBars, 60); } } catch (eC) { }
      syncBottomBars();
      /* اندازه باید یکبار دیگر گزارش شود تا ۳۰px نوار به پنجره اضافه شود */
      window.__ghSetDone = 0;
      reportSize();
    } catch (e) { window.__gh_log("okbar", e); }
  }

  function reportSize() {
    /* فلای‌اوت‌ها هم اندازه گزارش می‌کنند: پنل تأیید وقتی پیام/ردیف تازه
       می‌گیرد باید پنجره‌اش بزرگ شود (قبلاً ثابت می‌ماند و دکمه‌ها بریده
       می‌شدند). فیکس‌پوینتِ «همان اندازهٔ قبلی» جلوی حلقهٔ رشد را می‌گیرد. */
    /* هر عنصری که خودِ شیم تزریق کرده (نوار کنترل، نوار اندازه، نوار تأیید/انصراف،
       سطح پس‌زمینه). زیردرختِ این‌ها هرگز در اندازهٔ محتوا شمرده نمی‌شود: بچه‌های
       نوارِ fixed، خودشان استاتیک‌اند و لبه‌شان (اندازه‌گیری‌شده: 284×500 در
       ستینگ AutoShutdown) اندازهٔ پنجره را به سمت «پهن‌تر/بلندتر از کارت»
       می‌کشید — همان «تیکهٔ اضافهٔ سمت راست» و ارتفاع اضافی. */
    var GH_INJ = "#gh-size,#gh-bgsurf,#gh-chrome,#gh-resize,#gh-okbar,#gh-bgstyle";
    /* صفحهٔ تنظیمات هم مثل گجت جعبهٔ ثابت دارد ولی اندازهٔ خودش را اعلام
       می‌کند تا دیالوگ به محتوا بخورد (settings.css: 300x210). */
    /* ── قانون یکپارچهٔ «اندازهٔ دیالوگ تنظیمات» ───────────────────────────
       اندازه = همان اندازهٔ اعلامشدهٔ خودِ صفحه (inline یا CSSِ body)؛ اگر
       اعلام نشده باشد، یکبار جعبهٔ محتوای «غیرکشسان» اندازهگیری میشود.
       چرا: ستینگهای قدیمی بلوکها را left:10px + width:100% میچینند؛ اندازه-
       گیریِ محتوا عرض viewport را میخواند → پنجره پهنتر → بلوک ۱۰۰٪ پهنتر →
       حلقهٔ رشد (تا ۹۵۱×۱۰۹۱ دیده شد) و دیالوگ بههمریخته/بیرون از مانیتور
       میافتاد («ستینگ auto-shutdown بهم ریخته»). سایدبارِ واقعی هم دیالوگ را
       روی ابعاد اعلامشدهٔ صفحه میساخت، نه روی محتوای کشآمده. یکبار و تمام. */
    if (CFG.role === "settings") {
      try {
        var sb = document.body;
        if (!sb) return;
        /* قانون یکپارچهٔ درصد: dpr با زوم عوض میشود؛ اگر dpr عوض شده باشد
           اندازه باید دوباره گزارش شود، وگرنه یکبار و تمام
           (تکرارِ کورکورانه = همان حلقهٔ رشد). __ghPct همین را صفر میکند. */
        var dprNow = window.devicePixelRatio || 1;
        if (
          window.__ghSetDone &&
          Math.abs(dprNow - (window.__ghLastDpr || 0)) < 0.002
        )
          return;
        /* ── قانون یکپارچهٔ مبدأ مختصات ───────────────────────────────────
           body مبدأ مختصات است تا بلوکهای position:absolute; left:10px;
           width:100% به جعبهٔ خودِ body قفل شوند، نه به viewport. */
        sb.style.position = "relative";
        var decl = declaredSize();
        var dw = decl[0], dh = decl[1];
        /* ── قانون یکپارچهٔ اندازهگیری ─────────────────────────────────────
           (۱) عناصر تزریقیِ خودِ شیم (نوار اندازه/پسزمینه/نوار کنترل) هرگز
               در اندازهٔ محتوا شمرده نمیشوند: آنها position:fixed و
               width:100% هستند، پس body.scrollWidth را برابر viewport
               میکردند → پنجره به اندازهٔ خودش رشد میکرد → حلقهٔ ۹۵۱×۱۰۹۱.
               هنگام اندازهگیری موقتاً display:none میشوند.
           (۲) مبنای اندازه = جعبهٔ body + مارجینهایش.
           (۳) هیچجای اسکین بازنویسی نمیشود (چیدمان دستنخورده میماند)؛ اگر
               فرزندی از جعبهٔ body بیرون بزند، فقط پنجره به همان اندازه
               بزرگ میشود — پنلهای fixed (view-tied) نادیده گرفته میشوند. */
        var inj = sb.querySelectorAll("#gh-size,#gh-bgsurf,#gh-chrome,#gh-resize");
        var saved = [];
        for (var q = 0; q < inj.length; q++) {
          saved.push([inj[q], inj[q].style.display]);
          inj[q].style.display = "none";
        }
        var cbs = getComputedStyle(sb);
        var ml = parseFloat(cbs.marginLeft) || 0, mr = parseFloat(cbs.marginRight) || 0;
        var mt = parseFloat(cbs.marginTop) || 0, mb = parseFloat(cbs.marginBottom) || 0;
        /* جعبهٔ کشسان شاهدِ اندازه نیست: اگر body عرض/ارتفاعش را از viewport
           بگیرد (width:100% یا min-height:100%)، هم offset* و هم scroll*
           همان viewport را برمیگردانند. اندازه‌گیری‌شده در ستینگ AutoShutdown:
           body=180×488 ولی document=291×503 → پنجره ۲۹۱×۵۰۴ گزارش می‌شد و
           دیالوگ ~۱۰۰px پهن‌تر و بلندتر از محتوایش باز می‌شد. پس هر جعبه‌ای که
           به viewport رسیده باشد ۰ گرفته می‌شود و اندازه فقط از اعلامِ خودِ صفحه
           + لبهٔ واقعی فرزندان می‌آید. */
        var vw0 = window.innerWidth || 0, vh0 = window.innerHeight || 0;
        var boxW0 = sb.offsetWidth + ml + mr, boxH0 = sb.offsetHeight + mt + mb;
        if (vw0 && boxW0 >= vw0) boxW0 = 0;
        if (vh0 && boxH0 >= vh0) boxH0 = 0;
        var w = Math.ceil(Math.max(dw, boxW0));
        var h = Math.ceil(Math.max(dh, boxH0));
        /* لبهٔ واقعیِ فرزندان (بدون fixed و بدون عناصر خودِ شیم) */
        var sbx = sb.getBoundingClientRect();
        var rEdge = sbx.left + (boxW0 ? boxW0 - ml - mr : 0);
        var bEdge = sbx.top + (boxH0 ? boxH0 - mt - mb : 0);
        /* فرزندانِ یک ظرفِ اسکرول (overflow-y:auto/scroll) از جریانِ سند بیرون‌اند
           و نباید لبهٔ اندازه‌گیری را بلندتر کنند؛ وگرنه ارتفاع پنجره = ارتفاع
           محتوای اسکرول‌شده (کلیپ‌بورد: ۳۶۶ به‌جای ۲۹۶) و «تغییر سایز» خراب
           می‌شود. */
        var inScroller = function (el) {
          for (var p2 = el.parentElement; p2 && p2 !== document.body; p2 = p2.parentElement) {
            var oy = "";
            try { oy = getComputedStyle(p2).overflowY; } catch (eS) {}
            if (oy === "auto" || oy === "scroll") return 1;
          }
          return 0;
        };
        var all1 = sb.querySelectorAll("*");
        for (var k = 0; k < all1.length; k++) {
          var el1 = all1[k];
          if (el1.closest(GH_INJ)) continue;
          if (inScroller(el1)) continue;
          if (getComputedStyle(el1).position === "fixed") continue;
          var r1 = el1.getBoundingClientRect();
          if (r1.width <= 0 && r1.height <= 0) continue;
          if (r1.right > rEdge) rEdge = r1.right;
          if (r1.bottom > bEdge) bEdge = r1.bottom;
        }
        w = Math.ceil(Math.max(w, (rEdge - sbx.left) + ml + mr));
        h = Math.ceil(Math.max(h, (bEdge - sbx.top) + mt + mb));
        for (var q2 = 0; q2 < saved.length; q2++) {
          saved[q2][0].style.display = saved[q2][1];
        }
        /* اسکین قدیمی: جعبهٔ اعلام‌شدهٔ خودش مرجع است؛ فرزندانی که چند پیکسل
                   بیرون می‌زنند نباید پنجره را پهن‌تر کنند (وگرنه یک نوار خالی سمت
                   راست می‌ماند و خطوط جداکننده «بیرون از کادر» دیده می‌شوند). */
                var OURS2 = { sounddeck: 1, audioswitch: 1, ipinfo: 1, shamsi: 1, agenda: 1, niclip: 1, notes: 1 };
                if (!OURS2[String(CFG.id || "").toLowerCase()] && !document.getElementById("gh-form")) {
                  if (dw > 40) w = Math.ceil(dw) + 26;   /* + گاترِ ۱۰px‌ی بخش‌ها و حاشیهٔ بدنه */
                                    /* ارتفاع: بزرگ‌تر از جعبهٔ بدنه + ۱۲px حاشیهٔ امن؛ چند اسکین
                                       (All CPU، AudioOutput) ۹px از کادر بیرون می‌زدند. */
                                    /* ارتفاع = بزرگ‌تر از جعبهٔ اعلام‌شده و لبهٔ واقعیِ
                                       فرزندان (bEdge). قبلاً فقط dh بود و هر فیلدی که
                                       بیرون می‌زد زیر دو نوارِ fixed گم می‌شد. */
                                    if (dh > 40) {
                                      var realH = bEdge > 0 ? (bEdge - sbx.top + mt + mb) : 0;
                                      h = Math.ceil(Math.max(dh, boxH0, realH)) + 12;
                                    }
                }
                /* کفِ اندازه: هیچ دیالوگ ستینگی کوچکتر از این نمی‌شود؛ سقف ۹۰۰ است
           تا اسکینهای ۱۸۰px بیجهت پهن نشوند. */
        w = Math.min(Math.max(w, 140), 900);
        h = Math.min(Math.max(h, 120), 900);
        /* نوار «تأیید/انصراف» ته دیالوگ: ارتفاع پنجره = محتوا + نوار.
           خودِ نوار position:fixed است و در اندازهگیری بالا display:none
           میشود، پس این ۳۰px بیرون از محتوا میماند و چیزی را نمیپوشاند. */
        /* گجت‌های خودمان: شیم خودش ۶۰px پَدینگ ته body می‌گذارد (جای دو نوار)
           و میزبان هم ۳۰px دیگر اضافه می‌کند؛ نتیجه یک نوار خالی می‌شد.
           پس پَدینگِ خودمان را کم می‌کنیم و فقط یک بار نوار را حساب می‌کنیم. */
        /* ── محتوای بلندتر از پنجره ────────────────────────────────────────────
           اگر body از viewport بزرگ‌تر باشد، boxH0 عمداً صفر می‌شود (ضدِ حلقهٔ
           رشد) و ارتفاعِ واقعیِ محتوا گم می‌شد؛ نتیجه: پنجره کوتاه و دو نوارِ
           fixed روی آخرین فیلدها (AudioOutput: «Refresh every (seconds)»).
           در این حالت فقط ارتفاعِ اسکرولِ body مرجع می‌شود. */

        /* ── رزروِ ته دیالوگ: تعدادِ واقعیِ نوارهای روی صفحه ─────────────────
           دو نوار روی هم می‌نشینند (نوار اندازه در bottom:30px، نوار
           تأیید/انصراف در bottom:0) ⇒ ۶۰px. قبلاً فقط ۳۰ حساب می‌شد و نوار
           اندازه آخرین فیلدهای ستینگ را می‌پوشاند (AudioSwitch: «Refresh
           every (seconds)» زیر نوار). پَدینگِ خودِ body اگر باشد کم می‌شود. */
        var barsH = 0;
        try { if (document.getElementById("gh-size")) barsH += 30; } catch (e9b) { }
        if (window.__ghOKBar) barsH += 30;
        if (barsH > 0) {
          var padB = 0;
          try { padB = parseFloat(getComputedStyle(sb).paddingBottom) || 0; } catch (e8) { }
          h = Math.min(Math.max(h - padB, 120) + barsH, 940);
        }
        window.__ghSetDone = 1;
        window.__ghLastSize = [w, h];
        window.__ghLastDpr = dprNow;
        window.__ghSizeReports = (window.__ghSizeReports || 0) + 1;
        /* دیالوگ ستینگ بعد از «Advanced Options» بلند می‌شود؛ نخستین اندازه-
           گیری فقط یک‌بار است، پس تغییر محتوا باید دوباره گزارش شود (با سقف). */
        /* این بلوک برای **همهٔ نقش‌ها** لازم است، نه فقط ستینگ: گجت‌هایی مثل
           تقویم با کلیک پنل باز می‌کنند و باید دوباره اندازه بگیرند. قبلاً داخل
           شرطِ `__ghSizeReports === 1` بود و برای نقش main هیچ‌وقت نصب نمی‌شد
           (شمارنده‌ها در مسیر main افزایش نمی‌یابند) ⇒ پنجره هیچ‌وقت بزرگ نمی‌شد
           و پنلِ تقویم بریده می‌ماند. نصب یک‌باره با نگهبان. */
        if (!window.__ghRelisten) {
          window.__ghRelisten = 1;
          try {
            var __ghRe = function () {
              /* تعاملِ کاربر بودجهٔ تازهٔ اندازه‌گیری می‌گیرد. بدون این ریست،
                 سقفِ ۶ گزارشِ نقش main تمام می‌شد و بازکردنِ پنلِ تقویم با
                 کلیک، پنجره را بزرگ نمی‌کرد (پنل بریده می‌ماند). فیکس‌پوینتِ
                 همان‌اندازه همچنان از گزارش تکراری جلوگیری می‌کند. */
          /* سقفِ بلندی که برای ضدِ حلقه نگه می‌داریم یک‌طرفه است و نمی‌گذارد
             پنجره کوچک شود (پنلِ تقویم بسته می‌شد ولی پنجره بلند می‌ماند).
             اگر خودِ صفحه ارتفاعش را با px اعلام کرده و از سقف کمتر است،
             سقف را به همان می‌رسانیم؛ اسکین‌های قدیمی که ارتفاع اعلام نمی‌کنند
             دست‌نخورده می‌مانند. */
          try {
            var bh0 = parseFloat(String((document.body && document.body.style && document.body.style.height) || "").replace("px", ""));
            if (bh0 > 30 && (window.__ghMaxH || 0) > bh0) window.__ghMaxH = bh0;
          } catch (eSh) { }
              window.__ghSends = 0;
              window.__ghSizeReports = 0;
              window.__ghSetDone = 0;
              window.__ghLastDpr = -1;
              reportSize();
            };
            document.addEventListener("click", function () { setTimeout(__ghRe, 260); }, true);
            document.addEventListener("change", function () { setTimeout(__ghRe, 260); }, true);
            /* پنجرهٔ گجت ممکن است با دستِ کاربر (چرخ‌دندهٔ میزبان) هم عوض شود. */
            window.addEventListener("resize", function () { setTimeout(__ghRe, 200); });
            /* محتوای بعضی اسکین‌ها (All CPU، Drives، CustomCalendar) چند
               فریم بعد از لود کامل می‌شود و پنجره کوتاه می‌ماند → اسکرول‌بار
               ۱۰pxی و نوارهای کوتاه. سه بار دوباره اندازه می‌گیریم. */
            setTimeout(__ghRe, 320);
            setTimeout(__ghRe, 900);
            setTimeout(__ghRe, 1600);
            setTimeout(__ghRe, 2600);
          } catch (eR) { }
        }
        /* سقف سخت: حداکثر ۶ گزارش در هر صفحه — بیمه در برابر هر حلقه. */
        window.__ghSends = (window.__ghSends || 0) + 1;
        /* سقف گزارش: ستینگ‌ها چند مرحله (نوار تأیید + محتوای دیرساخته) اندازه
           می‌گیرند؛ با سقف ۶ گزارش آخر رد می‌شد و پنجره ۳۰-۶۰px کوتاه می‌ماند
           (اسکرول‌بار ۱۰pxی و نوار کوتاه). */
        /* فیکس‌پوینت: اگر همان اندازهٔ قبلی است، دوباره نمی‌فرستیم (ضدِ حلقهٔ
           رشد)؛ در غیر این صورت در نقش settings سقف نداریم — گزارشِ آخر
           (وقتی نوارها ساخته شدند و محتوا کامل شد) باید برسد، وگرنه پنجره
           ۴۴px کوتاه می‌ماند و نوارها روی فیلدها می‌افتند. */
        var __ls = window.__ghLastSent;
        var same = __ls && __ls[0] === w && __ls[1] === h && Math.abs(__ls[2] - dprNow) < 0.002;
        if (!same) {
          window.__ghLastSent = [w, h, dprNow];
          if (String(CFG.role) === "settings" || (window.__ghSends || 0) <= 6) {
            send("size", [w, h, dprNow, CFG.role || "main"]);
          }
        }

      } catch (e) {}
      return;
    }
    try {
      var b = document.body;
      if (!b) return;
      /* legacy CSS pins the body box (All_CPU_Meter: 130x135). Chromium's
         scrollHeight is meaningless here (it reported 1456px for that gadget),
         so trust the body box and only expand to the real content extent */
      /* اندازهٔ پنجره فقط از جعبهٔ خودِ body میآید: طرح گجت همانجا ثابت است
         (Drives_Meter 130x102، All_CPU_Meter 130x220، Agenda 135x160).
         قبلاً contentExtent اضافه میشد و چون رشد پنجره خودش چیدمان را
         بزرگتر میکرد، حلقهٔ بازخورد تا سقف 400x800 بالا میرفت. */
      /* ── قانون یکپارچهٔ اندازه (نقش main) ────────────────────────────────
         scrollWidth/scrollHeight روی bodyِ میزبان اندازهٔ *سند* را برمیگردانند،
         نه کارت را (اندازه‌گیری‌شده: کارت ۱۳۰×۲۲۰ در برابر سند ۲۹۱×۵۰۳)، پس
         پنجره همیشه به اندازهٔ خودش گزارش می‌شد و در همهٔ گجت‌ها یک «تیکهٔ
         اضافهٔ سمت راست» (نوار پس‌زمینهٔ تیره/مگنتا) بیرون کادر باز می‌شد.
         جعبهٔ کشسانِ رسیده به viewport هم ۰ گرفته می‌شود؛ اندازه فقط از جعبهٔ
         body یا لبهٔ واقعی فرزندانِ غیر-fixed می‌آید — هیچ ورودیِ وابسته به
         اندازهٔ خود پنجره در محاسبه نمی‌ماند. */
      var vw1 = window.innerWidth || 0, vh1 = window.innerHeight || 0;
      var bW = b.offsetWidth || 0, bH = b.offsetHeight || 0;
      /* اگر body عرض/ارتفاع را با px ثابت اعلام کرده باشد، همان مرجع است.
         با زوم درصدی، جعبهٔ body از viewport بزرگ‌تر می‌شود و قاعدهٔ «برابر
         viewport ⇒ صفر» اندازه را صفر می‌کرد و پنجره تا ۳۹px جمع می‌شد. */
      var cssW1 = 0, cssH1 = 0;
      try {
        var cs1 = getComputedStyle(b);
        cssW1 = parseFloat(cs1.width) || 0;
        cssH1 = parseFloat(cs1.height) || 0;
      } catch (eC1) {}
      if (cssW1 > 40 && cssW1 < 2000) bW = cssW1;
      else if (vw1 && bW >= vw1 - 1) bW = 0;
      if (cssH1 > 40 && cssH1 < 2000) bH = cssH1;
      else if (vh1 && bH >= vh1 - 1) bH = 0;
      var w = Math.ceil(bW), h = Math.ceil(bH);
      /* offsetWidth جعبهٔ layout است، ولی body می‌تواند با margin یا فرزندِ
         absolute کمی بیرون‌تر برود (Agenda: offsetWidth=135، rect.right=143).
         همان ۸px باعث می‌شد نوار کنترل روی لبهٔ جعبه بیفتد. پس تا لبهٔ واقعی
         فرزندان هم گسترش می‌دهیم. */
      try {
        var br0 = b.getBoundingClientRect();
        var cb0 = getComputedStyle(b);
        var ml1 = parseFloat(cb0.marginLeft) || 0, mt1 = parseFloat(cb0.marginTop) || 0;
        /* فرزندانِ ظرف اسکرول (مثل #list کلیپ‌بورد) از جریانِ سند بیرون‌اند و
           نباید لبهٔ اندازه را بلند کنند؛ وگرنه پنجره = ارتفاعِ محتوای اسکرول‌شده
           (۳۹۷ به‌جای ۲۹۶) و «تغییر سایز» خراب می‌شود. */
        var scrolled0 = function (el) {
          for (var q0 = el.parentElement; q0 && q0 !== document.body; q0 = q0.parentElement) {
            var oy0 = "";
            try { oy0 = getComputedStyle(q0).overflowY; } catch (e0x) {}
            if (oy0 === "auto" || oy0 === "scroll") return 1;
          }
          return 0;
        };
        var w0 = w, h0 = h, kids0 = b.querySelectorAll("*");
        for (var k0 = 0; k0 < kids0.length; k0++) {
          var e0 = kids0[k0];
          if (e0.closest(GH_INJ)) continue;
          if (scrolled0(e0)) continue;
          if (getComputedStyle(e0).position === "fixed") continue;
          var r0 = e0.getBoundingClientRect();
          if (r0.width <= 0 && r0.height <= 0) continue;
          if (r0.right - br0.left + ml1 > w0) w0 = r0.right - br0.left + ml1;
          if (r0.bottom - br0.top + mt1 > h0) h0 = r0.bottom - br0.top + mt1;
        }
        w = Math.ceil(Math.max(w, w0));
        h = Math.ceil(Math.max(h, h0));
        /* حاشیهٔ body را به اندازهٔ پنجره اضافه نمی‌کنیم: آن حاشیه فضای
           خالی است، نه محتوا. Agenda با body ۱۳۵×۱۶۰ و margin=8 تا
           ۱۶۶×۱۷۶ گزارش می‌داد ولی محتوایش تا ۱۶۸ بود و هیچ چیز واقعی
           بریده نمی‌شد؛ افزودن حاشیه فقط پنجره را ۱۲px پهن‌تر می‌کرد. */
      } catch (e) {}
      /* ته‌بریدگیِ واقعی: اگر خودِ body اسکرولِ عمودی دارد (محتوا بلندتر از
         جعبه است) و این اختلاف در حد منطقی است، همان کفِ ارتفاع است.
         Agenda جعبهٔ ۱۶۰px دارد ولی محتوایش ۱۷۶ است و ۱۵px ته کارت بریده
         می‌شد. نسبتِ بند عمدی است: All_CPU_Meter به‌غلط ۱۴۵۶ گزارش می‌دهد
         (۶.۶ برابرِ جعبه) و نباید پنجره را بکشد. */
      if (CFG.role !== "manager") {
        try {
          var shv = b.scrollHeight || 0, ohv = b.offsetHeight || 0;
          if (ohv > 30 && shv > ohv && shv <= ohv * 1.35) {
            h = Math.max(h, Math.ceil(shv));
          }
        } catch (e) {}
      }
      /* Sanity gate: a sidebar *gadget* is a small box. A reading far outside
         that is a measurement artefact (off-screen panel, mid-layout pass) and
         must never be locked in - grow-only would then pin the window huge
         forever. The manager pane is a real page and sizes itself freely, so the
         gate applies to gadget pages only. */
      /* سقفِ «گجت کوچک» برای نوارها/داک‌های پهن شکسته بود: داکِ ۷۲۸px
         رد می‌شد («size.bad») و هاب اندازه را ۴۰۰px می‌گرفت ⇒ داک نصفه. */
      /* سقفِ پهن/بلند برای گجت‌های کوچک + نسبتِ تصویر: گزارشِ حقه‌ایِ
         All_CPU_Meter (۱۴۵۶ در برابر جعبهٔ ۲۲۰) نباید پنجره را بکشد؛ داک
         ۷۹۱×۹۸ (نسبت ۸) مجاز است. */
      if (CFG.role !== "manager" && (w > 1600 || h > 1200 || (h > 0 && (w / h) > 12))) {
        window.__ghDbg("size.bad", [w, h]);
        dumpDom();
        w = Math.min(w, 400); h = Math.min(h, 800);
      }
      /* Skins pin their own geometry in JS *after* the skin's data loop runs
         (All_CPU_Meter sets body.style.height from its row count), and that
         can land a second or two after load. So keep the biggest box ever
         seen and re-report whenever it grows - one shot at load+80ms leaves
         the window stuck at the pre-data height and clips the bottom rows. */
      var pw = window.__ghMaxW || 0, ph = window.__ghMaxH || 0;
      var mgr = (CFG.role === "manager");
      /* پنجره باید دقیقاً جعبهٔ خودِ اسکین باشد. قبلاً ۱۰×۴ پیکسل «پن» اضافه
         می‌شد تا گلیفِ بیرون‌زده بریده نشود، ولی همان نوار باریک جایی است که
         پس‌زمینهٔ اسکین نمی‌رسد و به‌شکل جعبه/متن سفید بیرونِ فریم دیده می‌شد
         (Core 32 در All_CPU_Meter و مستطیل سفید در Drives). میزبان اصلی
         سایدبار هم پن ندارد؛ اسکین‌ها برای همان جعبه طراحی شده‌اند. */
      var pen = 0, penY = 0;
      var capW = mgr ? 4000 : 400, capH = mgr ? 8000 : 800;
      if (w > 0 && h > 0) {
        /* قانون یکپارچه — گاتر همیشه صفر.
           نوارِ کنترلِ hover دیگر «لِین» نمیگیرد: پنجره در همهٔ حالتها
           دقیقاً همان کادرِ اسکین است و نوار روی لبهٔ راستِ خود کادر
           مینشیند. علتِ رگرسیون «تیکهٔ اضافه / نوار صورتی-مگنتا سمت
           راست همهٔ ویجتها» همین گاترِ شرطی بود: پنجره بهاندازهٔ
           CHROME_W پهنتر از body میشد و آن ۲۲px خالی (یا نیمهرنگشده
           توسطِ لایهٔ رنگِ اسکین) بهشکل نواری بیرونِ کارت دیده میشد —
           هم نسبتِ ابعاد را خراب میکرد، هم «تکهٔ اضافه» میساخت.
           حالا هیچکدام از این محاسبات به hover وابسته نیست، پس هیچ
           ویجتی با ورود/خروج موس تغییر اندازه نمیدهد (بدون چشمک). */
        var gut = 0;
        window.__ghMaxW = Math.max(pw, Math.min(w - gut, capW));
        window.__ghMaxH = Math.max(ph, Math.min(h, capH));
        /* نوار کنترل CHROME_W سمت راست را اشغال می‌کند؛ اگر پنجره همان
           اندازهٔ body بماند نوار روی محتوای اسکین می‌افتد. پس عرض پنجره =
           عرض اسکین + عرض نوار.
           مهم: مقایسه بر اساس *اندازهٔ پنجرهٔ ارسال‌شده* است نه رشد body.
           با منطق «فقط رشد»، گجتی که body‌اش همان اندازه مانده بود پنجره‌اش
           با عرض قدیمی می‌ماند و نوار ۴px روی جعبه می‌افتاد (Agenda). */
        /* اگر خودِ اسکین عرض جعبه را با px قفل کرده (body 130px در
           All_CPU_Meter)، همان مرجع است. «فقط رشد» اینجا غلط است: اولین
           اندازه‌گیری قبل از اجرای JS اسکین انجام می‌شود و body هنوز عرض
           پنجره را دارد، پس پنجره برای همیشه ۴۰px پهن‌تر از کارت می‌ماند و
           محتوای راست‌چین داخل گاتر/بیرون کادر می‌افتد. */
        var pinW = 0;
        try {
          var bwRaw = String((b.style && b.style.width) || "");
          if (/px\s*$/.test(bwRaw)) pinW = parseFloat(bwRaw) || 0;
          if (!(pinW > 40)) {
            /* فقط «نوارِ نازک»: اگر کارت در استایل‌شیت با px قفل شده و از
               ویوپورت تنها ۱ تا ۴px باریک‌تر است، همان مرجع پنجره است.
               سقف ۴px عمدی است: AudioOutput بدنه‌اش را در یک پاس زودتر ۱۷۲
               گزارش می‌کند و کارت واقعی ۲۱۰ است؛ با قاعدهٔ بازتر پنجره‌اش
               ۳۹px کوچک و محتوا بریده می‌شد. نوار ۲پیکسلی شمسی اما همان
               «تیکهٔ اضافه سمت راست» است و باید حذف شود. */
            var cwRaw = String(getComputedStyle(b).width || "");
            var cwv = /px\s*$/.test(cwRaw) ? (parseFloat(cwRaw) || 0) : 0;
            var sliver = vw1 - cwv;
            if (cwv > 40 && sliver > 0 && sliver <= 4) pinW = cwv;
          }
        } catch (e) {}
        /* همان منطق برای ارتفاع: اسکین‌های قدیمی جعبه را با px قفل می‌کنند
           (CustomCalendar: body 130x141 در حالت docked). scrollHeight آن‌ها
           محتوای بیرون‌زده (table با top:-55) را هم می‌شمارد و ۱۹۷ می‌داد،
           پس پنجره ۵۶px بلندتر از کارت می‌شد و ته کادر یک نوار خالی تیره
           می‌ماند. اگر body ارتفاع px دارد، همان مرجع است. */
        var pinH = 0;
        try {
          var bhRaw = String((b.style && b.style.height) || "");
          if (/px\s*$/.test(bhRaw)) pinH = parseFloat(bhRaw) || 0;
        } catch (e) {}
        if (pinH > 30) { h = Math.ceil(pinH); }
        /* گاتر فقط برای نقشِ main (گجتِ سایدبار): پنجره = کارت + CHROME_W تا
           نوارِ کنترلِ hover بیرون از کادر جا شود. نقشهای settings/flyout/
           manager نوار ندارند؛ اگر گاتر بگیرند، ۲۲px فضای مرده در سمت راستِ
           پنجره میماند (و با سطحِ رنگی، یک نوار تیرهٔ اضافه). */
        /* ── گجت‌هایی که جعبهٔ خودشان را اعلام می‌کنند ──────────────────────
           تا اینجا اندازه از «سقفِ تاریخی» (__ghMaxH) و اندازه‌گیریِ صفحه
           ساخته می‌شد؛ اگر پنجره یک‌بار بلند شده باشد، سقف هم بلند می‌ماند و
           دیگر پایین نمی‌آید (ساعت سایبرپانک: کارت ۱۱۲px، پنجره ۱۷۶px). گجت
           می‌تواند با window.__ghSizeBox() جعبهٔ واقعی‌اش را بدهد؛ در این حالت
           هیچ حدس و سقفی به کار نمی‌رود. */
        try {
          var sb = (typeof window.__ghSizeBox === "function") ? window.__ghSizeBox() : null;
          if (sb && sb.w > 40 && sb.h > 30) {
            var bwx = Math.ceil(sb.w), bhy = Math.ceil(sb.h);
            window.__ghMaxW = bwx; window.__ghMaxH = bhy;
            /* گیتِ ضدِ چشمک: همان اندازه‌ای که قبلاً فرستاده‌ایم را دوباره
               نفرست. قبلاً هر MutationObserver/ریسایز یک win.fit تازه می‌فرستاد
               و میزبان پنجره را لحظه‌ای به اندازهٔ اشتباه می‌برد و برمی‌گشت —
               روی بعضی درایورها به‌شکل چشمکِ سیاهِ کل صفحه دیده می‌شد.
               مقایسه با آخرین اندازهٔ *فرستاده‌شده* است، نه مقدار محاسبه‌شده. */
            var __ls2 = window.__ghLastSentBox;
            if (!(__ls2 && __ls2[0] === bwx && __ls2[1] === bhy)) {
              window.__ghLastSentBox = [bwx, bhy];
              send("size", [bwx, bhy, (window.devicePixelRatio || 1), CFG.role || "main"]);
            }
            return;
          }
        } catch (eSb) { }

        var tw = (pinW > 40 ? Math.ceil(pinW) : window.__ghMaxW) + pen + gut;
        /* ارتفاع: جعبهٔ قفل‌شده کف است، نه سقف. Agenda بدنهٔ ۱۶۰px دارد ولی
           محتوایش تا ۱۷۶ می‌رود؛ قبلاً pinH پنجره را روی ۱۶۰ قفل می‌کرد و
           ۱۵px ته کارت بریده می‌شد (همان «بهم‌ریختگی» ته ویجت). */
        var th = Math.max(pinH > 30 ? Math.ceil(pinH) : 0, window.__ghMaxH) + penY;
         /* تعاملِ کاربر (کلیک/تغییر) باید اندازه را دوباره بگیرد: گجت‌هایی مثل
            تقویم با کلیک پنل باز می‌کنند و ارتفاع عوض می‌شود؛ بدون این، پنجره
            بزرگ نمی‌شد و پنل بریده می‌ماند. یک‌بار نصب، با نگهبان. */
         if (!window.__ghRelisten) {
           window.__ghRelisten = 1;
           try {
             var __ghRe2 = function () {
          /* سقفِ بلندی که برای ضدِ حلقه نگه می‌داریم یک‌طرفه است و نمی‌گذارد
             پنجره کوچک شود (پنلِ تقویم بسته می‌شد ولی پنجره بلند می‌ماند).
             اگر خودِ صفحه ارتفاعش را با px اعلام کرده و از سقف کمتر است،
             سقف را به همان می‌رسانیم؛ اسکین‌های قدیمی که ارتفاع اعلام نمی‌کنند
             دست‌نخورده می‌مانند. */
          try {
            var bh0 = parseFloat(String((document.body && document.body.style && document.body.style.height) || "").replace("px", ""));
            if (bh0 > 30 && (window.__ghMaxH || 0) > bh0) window.__ghMaxH = bh0;
          } catch (eSh) { }
               window.__ghSetDone = 0; reportSize();
             };
             document.addEventListener("click", function () { setTimeout(__ghRe2, 260); }, true);
             document.addEventListener("change", function () { setTimeout(__ghRe2, 260); }, true);
           } catch (eR2) { }
         }
        if (tw !== window.__ghWinW || th !== window.__ghWinH) {
          window.__ghWinW = tw; window.__ghWinH = th;
          send("size", [tw, th, (window.devicePixelRatio || 1)]);
          window.__ghDbg("size", [w, h, window.__ghMaxW, window.__ghMaxH, window.devicePixelRatio || 1]);
        }
      }
    } catch (e) {}
  }
  window.addEventListener("load", function () {
    var delays = [40, 120, 300, 700, 1400, 2500, 4000, 6000];
    for (var i = 0; i < delays.length; i++) setTimeout(reportSize, delays[i]);
  });
  window.addEventListener("resize", reportSize);
  try {
    if (window.MutationObserver) {
      new MutationObserver(reportSize).observe(document.documentElement, {
        subtree: true, childList: true, attributes: true, attributeFilter: ["style", "class"]
      });
    }
  } catch (e) {}

  /* ---------------- نوار کنترل کنار گجت (مثل 8GadgetPack) ----------------
     در سایدبار اصلی، با بردن موس روی گجت یک نوار باریک سمت راست ظاهر می‌شد:
     بستن (×)، گزینه‌ها (چرخ‌دنده) و دستهٔ درگ. آن نوار بخشی از خودِ گجت
     نیست؛ میزبان آن را می‌سازد. اینجا هم همان کار را می‌کنیم — یک لایهٔ
     fixed بیرون از جعبهٔ body اسکین که فقط با hover دیده می‌شود، بنابراین
     چیدمان اسکین و اندازهٔ اندازه‌گیری‌شده دست‌نخورده می‌ماند. */
  function installChrome() {
    if (CFG.role === "flyout" || CFG.role === "manager" || CFG.role === "settings") return;
    try {
      if (!document.body || document.getElementById("gh-chrome")) return;
      var css = document.createElement("style");
      css.id = "gh-chrome-css";
      css.textContent = ""
        /* قانون یکپارچه: نوار روی لبهٔ راستِ *خودِ کادر* مینشیند.
           دیگر هیچ «فضای خالی کنار کادر» وجود ندارد (پنجره = کادر)، پس
           right:1px یعنی یک پیکسل داخلِ لبهٔ کارت — همانجایی که سایدبارِ
           اصلی هم نوارش را میگذاشت. بکگراند خودِ نوار کاملاً شفاف است
           (هیچ پنلی نیست) تا خودِ کارت از پشتش دیده شود؛ فقط هر دکمه یک
           قرصِ شیشهایِ نیمهشفاف دارد که گلیف روی هر والپیپری خوانا بماند.
           دکمهها از بالا چیده میشوند و ارتفاعِ نوار ۱۰۰٪ است، پس تهیٔ
           ستون بیاثر است و روی ردیفِ «اندازه» (پایین) نمیافتد. */
        + "#gh-chrome{position:fixed;top:0;right:1px;width:16px;height:100%;"
        + "display:flex;flex-direction:column;align-items:center;padding-top:3px;"
        + "gap:4px;z-index:2147483000;opacity:0;pointer-events:none;"
        + "transition:opacity .13s ease;background:none !important;"
        + "border:0 !important;box-shadow:none !important;"
        + "box-sizing:border-box;font-family:'Segoe UI',Tahoma,sans-serif;}"
        + "html.gh-hover #gh-chrome{opacity:1;pointer-events:auto;}"
        + "#gh-chrome div.ghb{width:16px;height:16px;display:flex;"
        + "align-items:center;justify-content:center;border-radius:5px;"
        + "cursor:pointer;color:#eaf0fa;font-size:10px;line-height:1;"
        + "background:rgba(12,16,24,.13);backdrop-filter:blur(2px);"
        + "-webkit-backdrop-filter:blur(3px);"
        + "text-shadow:0 1px 2px rgba(0,0,0,.95),0 0 3px rgba(0,0,0,.75);"
        + "user-select:none;-webkit-user-select:none;}"
        + "#gh-chrome div.ghb:hover{background:rgba(12,16,24,.72);color:#fff;}"
        + "#gh-chrome div.ghb:active{background:rgba(12,16,24,.9);}"
        + "#gh-chrome div.ghgrip{cursor:move;height:22px;color:#c8d6ea;}"
        + "#gh-chrome div.ghsep{width:10px;height:1px;background:rgba(255,255,255,.2);}"
        /* RTL: بدنهٔ کارت سمت راستِ پنجره است و گاتر سمت چپ؛ نوار کنترل همان‌جا
           می‌رود وگرنه ۱۶px روی لبهٔ کارت می‌افتد و دکمه‌های گجت را می‌پوشاند. */
        + 'html[dir="rtl"] #gh-chrome{right:auto;left:1px;}';
      /* ⚠ ASI: خط بعدی با «(» شروع میشود؛ اگر رشتهٔ بالا با «;» تمام نشود،
         موتور جاوااسکریپت آن را فراخوانی رشته میبیند
         («...is not a function») و کلِ installChrome میترکد — نتیجه: هیچ
         گجتی نوار را نمیگرفت و فقط تقویم شمسی (اپ جدا) نوار داشت. */
      /* دستهٔ تغییر اندازه حذف شد — اندازه از ستینگ درصدی میآید */
      (document.head || document.documentElement).appendChild(css);

      var bar = document.createElement("div");
      bar.id = "gh-chrome";
      bar.setAttribute("unselectable", "on");

      function mk(cls, glyph, title, fn) {
        var d = document.createElement("div");
        d.className = "ghb " + cls;
        d.innerHTML = glyph;
        d.title = title;
        d.setAttribute("unselectable", "on");
        /* mousedown، نه click: این دکمه‌ها روی ناحیهٔ کاملاً شفافِ پنجره
           می‌نشینند و ویندوز/WebView2 گاهی mouseup را به همان عنصر نمی‌رساند،
           بنابراین click هرگز fired نمی‌شد (فقط mousedown می‌رسید). */
        var fired = 0;
        d.onmousedown = function (ev) {
          if (ev) { ev.stopPropagation(); ev.preventDefault(); }
          if (fired) return false;
          fired = 1;
          setTimeout(function () { fired = 0; }, 400);
          try { fn(); } catch (e) { window.__gh_log("chrome", e); }
          return false;
        };
        return d;
      }

      /* دستهٔ درگ بالای نوار: نگه‌داشتن و کشیدن، پنجره را جابه‌جا می‌کند */
      var grip = mk("ghgrip", "&#10303;", "جابه‌جایی", function () {});
      grip.onmousedown = function (ev) {
        if (ev) { ev.preventDefault(); ev.stopPropagation(); }
        send("drag", []);
        return false;
      };
      bar.appendChild(grip);
      bar.appendChild(mk("ghsettings", "&#9881;", "تنظیمات", function () {
        /* گجت‌هایی که پنل تنظیماتِ خودشان را داخل کارت دارند (مثل کلیپ‌بورد):
           به‌جای پنجرهٔ جداگانه — که روی گجت می‌افتاد و «باکس‌ها روی هم» دیده
           می‌شد — همان پنل را باز می‌کنیم. */
        if (typeof window.__ghInlineSettings === "function") {
          try { window.__ghInlineSettings(); return; } catch (e) {}
        }
        send("settings.open", []);
      }));
      bar.appendChild(mk("ghsize", "&#8634;", "اندازهٔ طبیعی", function () {
        send("size.reset", []);
      }));
      bar.appendChild(mk("ghclose", "&#10005;", "بستن", function () {
        send("close", []);
      }));
      document.body.appendChild(bar);
      try { if (window.__ghPinBars) { __ghPinBars(); setTimeout(__ghPinBars, 60); } } catch (eC) { }

      /* ── چسبیدنِ نوارِ کنترل به *خودِ کادر*، نه به لبهٔ پنجره ──────────────
         تا وقتی پنجره دقیقاً اندازهٔ کارت باشد `right:1px` کافی است، ولی گجت‌هایی
         که کارتشان تمامِ پنجره را پر نمی‌کند (ساعت سایبرپانک/ورقی: کارت ۲۰۰px و
         پنجره ۳۴۳px) دکمه‌ها ۱۴۰px دورتر روی خالیِ شفاف می‌افتادند — «دکمه‌ها
         به ویجت نچسبیده». گجت می‌تواند جعبهٔ دیداری‌اش را با
         window.__ghVisualBox() اعلام کند؛ نوار روی همان جعبه می‌نشیند. */
      var placeBar = function () {
        try {
          var box = (typeof window.__ghVisualBox === "function") ? window.__ghVisualBox() : null;
          if (!box || typeof box.right !== "number") return;
          var vw = document.documentElement.clientWidth || window.innerWidth || 0;
          var rtl = false;
          try { rtl = (getComputedStyle(document.documentElement).direction === "rtl"); } catch (eR) { }
          if (rtl) {
            bar.style.setProperty("right", "auto", "important");
            bar.style.setProperty("left", Math.max(0, Math.round(box.left)) + "px", "important");
          } else {
            bar.style.setProperty("left", "auto", "important");
            bar.style.setProperty("right", Math.max(0, Math.round(vw - box.right)) + "px", "important");
          }
          bar.style.setProperty("top", Math.max(0, Math.round(box.top)) + "px", "important");
          bar.style.setProperty("height", Math.max(28, Math.round(box.bottom - box.top)) + "px", "important");
        } catch (eP) { }
      };
      window.__ghPlaceBar = placeBar;
      placeBar();
      setTimeout(placeBar, 80);
      setTimeout(placeBar, 400);
      window.addEventListener("resize", placeBar);

      /* دسته‌های کشیدن لبه حذف شدند: کاربر اندازه را درصدی از ستینگ
         می‌خواهد (۱۱۰ تا ۱۵۰٪)، نه کشیدن لبه. کشیدن لبه با زوم‌شدن
         WebView وسط درگ هم‌خوان نبود و «ریسایز نمی‌شن» می‌داد. */
      /* hover روی کل پنجره، نه فقط نوار: در سایدبار هم لبهٔ گجت کافی بود.
         از mousemove استفاده می‌کنیم چون mouseenter روی document.body با
         عناصر absolute اسکین که بیرون جریان‌اند قابل اتکا نیست. */
      /* سایدبار اصلی نوار را با hover روی *کل* گجت نشان می‌داد، نه فقط لبه.
         هر mousemove داخل پنجره = نمایش؛ خروج موس از سند = پنهان. */
      var hideT = 0;
      function setHover(v) {
        v = !!v;
        if (window.__ghHover === v) return;
        window.__ghHover = v;
        try {
          if (v) {
            document.documentElement.classList.add("gh-hover");
            try { if (window.__ghPlaceBar) window.__ghPlaceBar(); } catch (ePl) { }
          } else { document.documentElement.classList.remove("gh-hover"); }
        } catch (e) {}
        /* قانون یکپارچه: hover فقط کلاس/visibility را عوض میکند.
           هیچ resize، هیچ گاتر، هیچ اندازهگیری دوباره — چون هر تغییری
           در پنجره با ورود موس، هم نسبتِ ابعاد را لحظهای بههم میریخت
           (چشمکِ لبهٔ راستِ شمسی و بقیه) و هم نوارِ اضافه میساخت. */
        try {
          send("hover", [v ? 1 : 0]);
        } catch (e2) {}
      }
      document.addEventListener("mousemove", function () {
        setHover(true);
        if (hideT) { clearTimeout(hideT); hideT = 0; }
      }, true);
      document.addEventListener("mouseleave", function () {
        if (hideT) clearTimeout(hideT);
        hideT = setTimeout(function () { setHover(false); hideT = 0; }, 320);
      });
      window.addEventListener("blur", function () { setHover(false); });
      bar.onmouseenter = function () { setHover(true); };
      bar.onmouseleave = function () {
        if (hideT) clearTimeout(hideT);
        hideT = setTimeout(function () { setHover(false); hideT = 0; }, 320);
      };
      window.__ghDbg("chrome", ["installed"]);
    } catch (e) { window.__gh_log("chrome", e); }
  }

  /* ---------------- ردیف «اندازه» در ستینگ گجت‌های خودمان ----------------
     گجت‌های 8GadgetPack ستینگ خودشان را دارند و دست نمی‌زنیم؛ فقط آن‌هایی که
     خودمان نوشتیم (SoundDeck، AudioOutput، AudioSwitch، IP، AutoShutdown).
     ردیف با position:fixed در نوار اضافهٔ پایین پنجره می‌نشیند تا چیدمان
     ستینگ خود گجت (که با ارتفاع ثابت و absolute چیده شده) به‌هم نریزد. */
  /* legacy skins are built for the Sidebar's fixed, scrollbar-free host box */
  function installCss() {
    try {
      var head = document.head || document.documentElement;
      if (!head || head.querySelector("#gh-css")) return;
      var s = document.createElement("style");
      s.id = "gh-css";
      /* Legacy skins use <hr> as the used-space fill bar and colour it via
         style.color.  Chromium's UA sheet adds `margin:.5em auto` (a 4px
         downward shift that knocks the bar off its track) and a hollow
         `border:1px inset` (which renders as an empty white outline).  IE's
         mshtml took the hr's colour from `color`, so restoring that gives the
         skin its solid fill bar back, aligned with usedBlackBar/usedTopBar. */
      /* پنجرهٔ گجت روی دسکتاپ شفاف است، پس بومِ html باید شفاف بمانَد.
         ولی دیالوگ تنظیمات پنجرهٔ مات است: اگر بومش شفاف بمانَد، رنگِ سفیدِ
         پیش‌فرض ویندوز از گوشه‌ها بیرون می‌زند («حاشیهٔ اضافهٔ سفید»). پس در
         نقش settings بوم را دست نمی‌زنیم و خودِ صفحه رنگش را می‌دهد. */
      s.textContent = (CFG.role === "settings" ? "" : "html{background:transparent !important;}")
        + (CFG.role === "flyout"
            ? "body{overflow-y:auto !important;overflow-x:hidden !important;}"
            : CFG.role === "settings"
              /* جعبهٔ تنظیمات اسکین‌ها ثابت است (۳۰۰×۴۰۰) و فوتر/بنر دانیت
                 چند پیکسل از آن بیرون می‌زند. با overflow:hidden بریده
                 می‌شد؛ اینجا اجازه می‌دهیم قد واقعی اندازه‌گیری شود. */
              ? "html,body{height:auto !important;overflow:visible !important;}"
              /* پنجرهٔ میزبان = کارت + گاتر CHROME_W. اگر body تمام عرض پنجره
                 بماند، هر عنصری که با right/درصد چیده شده در گاتر می‌افتد و
                 بیرون از کادر دیده می‌شود (اسکین فرض می‌کند عرض بدنه = کارت). */
              /* body باید هم عرض کارت باشد و هم containing block باشد:
                 اسکین‌ها همه‌چیز را position:absolute می‌گذارند و در حالت
                 quirks مرجعشان viewport (کل پنجره، شامل گاتر) است — نتیجه:
                 usgTotal/cpuSpeed در گاتر می‌افتند و «بیرون‌زدگی» می‌شود. */
              : "html{overflow:hidden !important;}"
                + "body{position:relative !important;overflow:hidden !important;}")
        + "::-webkit-scrollbar{width:0px;height:0px;}"
        /* هکِ <hr> مالِ اسکین‌های گجت است (نوارِ مصرف). روی صفحهٔ تنظیمات،
           خطوط جداکنندهٔ خودِ صفحه را از لبهٔ راست بیرون می‌زد. */
        + (CFG.role === "settings"
            ? ""
            : "hr{margin:0 !important;padding:0 !important;border:1px solid currentColor !important;background-color:currentColor !important;box-sizing:border-box !important;}");
      head.appendChild(s);
      ensureReadableSurface();
      installEntrance();
    } catch (e) {}
  }

  /* ── سطحِ خوانا برای ستینگ‌های قدیمی ────────────────────────────────────
     اسکین‌های 8GadgetPack ستینگ را روشن نوشته‌اند: متن مشکی و تیتر آبی روی
     پس‌زمینهٔ سفیدِ خودِ مرورگر. ولی اینجا html شفاف است و پشتش سطحِ تیرهٔ
     میزبان دیده می‌شود ⇒ مشکی روی تیره = ناخوانا («ستینگش مشکل رنگ فونت داره»).
     قاعده: فقط اگر خودِ صفحه هیچ پس‌زمینه‌ای اعلام نکرده باشد، یک سطحِ روشن
     می‌گذاریم. صفحه‌ای که پس‌زمینهٔ خودش را دارد (گجت‌های خودمان) دست‌نخورده
     می‌ماند — تمِ خودمان با تمِ اسکین قاطی نمی‌شود. */
  function ensureReadableSurface() {
    try {
      if (CFG.role !== "settings") return;
      var html = document.documentElement, b = document.body;
      if (!b || document.getElementById("gh-surface")) return;
      var none = function (c) { return !c || c === "transparent" || c === "rgba(0, 0, 0, 0)"; };
      var inlineBg = (b.style && b.style.backgroundColor) || (html.style && html.style.backgroundColor);
      if (!none(getComputedStyle(b).backgroundColor) || !none(getComputedStyle(html).backgroundColor)) return;
      if (inlineBg) return;
      /* گیتِ قطعی: ستینگِ گجت‌های خودمان (که CSS تیرهٔ خودشان را دارند) و
         اسکین‌های قدیمی (که روشن‌اند) با «شناسه» از هم جدا می‌شوند، نه با
         حدسِ رنگ. قبلاً هم حدسِ «CSS پیوندی» و هم حدسِ «رنگ متن» خطا می‌داد. */
      var OURS = { sounddeck: 1, audioswitch: 1, ipinfo: 1, shamsi: 1, agenda: 1, audioswitch2: 1, niclip: 1, notes: 1 };
      if (OURS[String(CFG.id || "").toLowerCase()]) return;
      var st = document.createElement("style");
      st.id = "gh-surface";
      st.textContent =
        "html,body{background:#f2f2f2 !important;}"
        + "body{color:#101010;font-family:'Segoe UI',Tahoma,Verdana,Arial,sans-serif;}"
        + "select,input[type=text],input[type=number],textarea{background:#ffffff;color:#101010;"
        + "border:1px solid #9a9a9a;border-radius:3px;}"
        + "input[type=button],button{background:#e9e9e9;color:#101010;border:1px solid #9a9a9a;"
                + "border-radius:4px;}"
                /* فیلدِ غیرفعال باید «غیرفعال» دیده شود؛ وگرنه کاربر فکر می‌کند
                   کلیک‌شدنی است و باز نشدن لیست را باگ می‌بیند. */
                + "select:disabled,input:disabled{background:#e6e6e6 !important;color:#8a8a8a !important;"
                + "border-color:#c2c2c2 !important;opacity:.75;cursor:not-allowed !important;}"
        + "hr{border-color:#c9c9c9 !important;background-color:#c9c9c9 !important;}"
        /* دو اصلاحِ چیدمانِ اسکین‌های قدیمی که در Blink بدتر از IE دیده می‌شوند:
           (۱) بلوک‌های بخش‌ها با left:10px و width:100% ده پیکسل از بدنه
               بیرون می‌زدند و خط جداکننده از لبهٔ راست بیرون می‌افتاد.
           (۲) در ستینگ AutoShutdown چک‌باکس Repeat روی برچسب hours می‌افتاد
               (top:78 در برابر top:72)؛ ۱۲px پایین‌تر می‌رود. */
        /* این قاعده برای قالب‌های قدیمی بود ولی نوارهای خودمان را هم
           ۱۰px کوتاه می‌کرد (نوار سایز/تأیید از لبهٔ راست جا می‌ماند). */
        + "body>div:not(#gh-size):not(#gh-okbar){max-width:calc(100% - 10px) !important;}"
        + "#Timer div[style*='top: 78px']{top:90px !important;}"
        + "div[style*='width: 100%']{max-width:100% !important;}"
        /* نوار تأیید/انصراف روی سطح روشن: متن تیره با نوار روشن (قبلاً متن
           روشن روی پس‌زمینهٔ روشن بود و دیده نمی‌شد). */
        + "#gh-okbar>b{background:rgba(255,255,255,.92) !important;color:#101010 !important;"
        + "border-color:rgba(0,0,0,.30) !important;text-shadow:none !important;}"
        + "#gh-okbar>b:hover{background:#ffffff !important;}"
        + "#gh-okbar>b.ghok{background:#1c7a4e !important;color:#ffffff !important;"
        + "border-color:#166340 !important;}";
      (document.head || html).appendChild(st);
      /* لایهٔ #gh-bgsurf با z-index منفی روی پشتِ body رنگ تم را می‌کشد و
         سطحِ روشن را می‌پوشاند؛ پس همان لایه هم روشن می‌شود (inline +
         !important تا بازنویسیِ bgSweep هم نتواند تیره‌اش کند). */
      var surf = document.getElementById("gh-bgsurf");
      if (surf) {
        surf.style.setProperty("background-color", "#f2f2f2", "important");
        surf.style.setProperty("background-image", "none", "important");
      }
      /* بخش‌های صفحه با left:10px و width:100% ده پیکسل از بدنه بیرون می‌زنند.
         به‌جای دست‌زدن به چیدمانِ خودِ صفحه (که حاشیه‌ها را کات می‌کرد)،
         پنجره ۱۸px پهن‌تر گرفته می‌شود؛ صفحه دست‌نخورده و کامل دیده می‌شود. */
    } catch (e) {}
  }

  /* ── ورودِ نرم برای دیالوگ ستینگ ────────────────────────────────────────
     ۱۵۰ms, ease-out، از scale(0.98) — سبک و سریع؛ دیالوگ «پریدن» نداشته باشد.
     حرکت فقط ورودی است؛ بستن باید سریع‌تر از باز شدن باشد، پس خروجی انیمیشن
     ندارد. احترام به prefers-reduced-motion. */
  function installEntrance() {
    try {
      if (CFG.role !== "settings" || document.getElementById("gh-in-css")) return;
      var reduce = false;
      try { reduce = matchMedia("(prefers-reduced-motion: reduce)").matches; } catch (e2) {}
      var st = document.createElement("style");
      st.id = "gh-in-css";
      st.textContent = reduce
        ? "@keyframes ghIn{from{opacity:0}to{opacity:1}}"
          + "body{animation:ghIn 120ms ease-out both;}"
        /* فقط fade — هر transform روی body حتی scale(1) باعث می‌شود
           position:fixed نسبت به body محاسبه شود نه viewport، و نوارهای
           اندازه/تأیید به عرض body (۱۷۰px) درمی‌آمدند و کنارهٔ پنجره خالی
           می‌ماند («نوار سایز اطرافش کات شده»). */
        : "@keyframes ghIn{from{opacity:0}to{opacity:1}}"
          + "body{animation:ghIn 150ms cubic-bezier(.23,1,.32,1) both;}";
      (document.head || document.documentElement).appendChild(st);
    } catch (e) {}
  }
  /* ── شفافیتِ صفحهٔ گجت (تنظیم opacity در فروشگاه) ───────────────────────
     هر گجت با انتخابگرِ «شفافیت» در نوار اندازه، صفحه‌اش نیمه‌شفاف می‌شود؛
     گجت‌هایی که خودشان ردیف شفافیت دارند با __ghOwnOpacity علامت می‌زنند تا
     دوبار اعمال نشود. */
  function applyOpacity() {
    try {
      if (CFG.role !== "main") return;
      if (window.__ghOwnOpacity) return;      /* گجت‌های خودمان: ردیفِ خودشان */
      if (!document.body) return;
      var v = parseInt(sget("opacity") || "", 10);
      if (!(v >= 40 && v <= 255)) v = 255;
      var a = (v / 255).toFixed(3);
      /* نشانهٔ «اعمال شد» فقط بعد از موفقیت ست می‌شود؛ وگرنه اجرای اول (که
         body هنوز نبود) همهٔ اجراهای بعدی را رد می‌کرد و هیچ شفافیتی اعمال
         نمی‌شد. اسکین‌های قدیمی لایهٔ پس‌زمینه‌شان (#gh-gbackground) را
         دیرتر می‌سازند؛ پس اگر لایه‌ای هست که هنوز آلفا نگرفته، دوباره اعمال کن. */
      var opNeed = false;
      var opIds = ["back_", "gh-bgsurf", "gh-gbackground"];
      for (var q = 0; q < opIds.length; q++) {
        var qe = document.getElementById(opIds[q]);
        if (qe && qe.style.opacity !== a) { opNeed = true; break; }
      }
      if (!opNeed) {
        var qarts = document.querySelectorAll(".gh-bgart");
        for (var q2 = 0; q2 < qarts.length; q2++) {
          if (qarts[q2].style.opacity !== a) { opNeed = true; break; }
        }
      }
      if (!opNeed && window.__ghOpA === a && document.getElementById("gh-op-css")) return;

      /* ── قانونِ «شفافیت» نه «کم‌رنگی» ──────────────────────────────────
         کم‌کردن opacity روی خودِ صفحه، متن را هم محو می‌کند. کاربر این را
         نمی‌خواهد؛ می‌خواهد مثل گجت‌های خودمان فقط *پس‌زمینه* نیمه‌شفاف شود
         و والپیپر از پشتش دیده شود، با متنِ شارپ. پس:
           ۱) لایه‌های پس‌زمینهٔ اختصاصی (#back_، #gh-bgsurf) کمرنگ می‌شوند؛
           ۲) پس‌زمینهٔ خودِ html/body به یک لایهٔ ::before منتقل می‌شود و
              بدنه شفاف می‌ماند. */
      var lay = ["back_", "gh-bgsurf", "gh-gbackground"];
      for (var i = 0; i < lay.length; i++) {
        var el = document.getElementById(lay[i]);
        if (el) el.style.setProperty("opacity", a, "important");
      }
      /* اسکین‌های قدیمی چند لایهٔ تصویری دارند (کلاسِ gh-bgart) که با شناسه
         تنها یکیشان کم‌رنگ می‌شد و بقیه مات می‌ماندند. */
      try {
        var arts = document.querySelectorAll(".gh-bgart");
        for (var j = 0; j < arts.length; j++) arts[j].style.setProperty("opacity", a, "important");
      } catch (eArt) { }
      /* اسکین‌های قدیمی تصویرِ پس‌زمینه‌شان را بی‌شناسه می‌سازند
         (`<img>` تمام‌صفحهٔ بدونِ id) ⇒ همان‌ها را بر اساسِ اندازه پیدا کن. */
      try {
        var imgs = document.getElementsByTagName("img");
        for (var ii = 0; ii < imgs.length; ii++) {
          var im = imgs[ii];
          var rr = im.getBoundingClientRect();
          if (rr.width >= (window.innerWidth - 3) && rr.height >= (window.innerHeight - 3)) {
            im.style.setProperty("opacity", a, "important");
          }
        }
      } catch (eImg) { }

      var st = document.getElementById("gh-op-css");
      if (!st) {
        st = document.createElement("style");
        st.id = "gh-op-css";
        (document.head || document.documentElement).appendChild(st);
      }
      var hb = document.documentElement, bd = document.body;
      var csB = getComputedStyle(bd), csH = getComputedStyle(hb);
      var col = csB.backgroundColor;
      if (!col || col === "transparent" || col === "rgba(0, 0, 0, 0)") col = csH.backgroundColor;
      var img = csB.backgroundImage;
      if (!img || img === "none") img = csH.backgroundImage;
      if (!img || img === "none") img = "";
      if ((!col || col === "transparent" || col === "rgba(0, 0, 0, 0)") && !img) {
        /* پس‌زمینه‌ای برای کمرنگ‌کردن نیست (صفحه خودش شفاف است) — همان
           سطحِ میزبان می‌ماند و کاری لازم نیست. */
        /* لَچ نکن: بعضی گجت‌ها پس‌زمینه‌شان را دیرتر می‌سازند (SoundDeck تصویر
           پوست را پس از خواندنِ وضعیت می‌گذارد)؛ اگر «هیچ پس‌زمینه‌ای نبود» را
           نهایی بگیریم، هیچ‌وقت اعمال نمی‌شود. */
        st.textContent = "";
        return;
      }
      st.textContent =
        "html,body{background:transparent !important;background-image:none !important;}" +
        "body::before{content:'';position:fixed;left:0;top:0;right:0;bottom:0;z-index:-1;" +
        "pointer-events:none;opacity:" + a + " !important;" +
        (col && col.indexOf("rgba(0, 0, 0, 0)") !== 0 ? "background-color:" + col + ";" : "") +
        (img ? "background-image:" + img + ";background-size:cover;background-position:center;" : "") +
        "}";
      window.__ghOpA = a;
    } catch (e) { }
  }
  try {
    if (CFG.role === "main") {
      var opKick = function () { applyOpacity(); setTimeout(applyOpacity, 600); };
      if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", opKick);
      else opKick();
      setInterval(applyOpacity, 3000);
    }
  } catch (eO2) { }

  /* ── سازگاریِ IE: عناصرِ نام‌دار مثل <select name="Az"> در IE متغیرِ
     سراسری بودند (`Az.value`). در Blink فقط id سراسری می‌شود؛ نتیجه: اسکین‌هایی
     مثل TopFive10 در SettingsClosing روی خط دوم TypeError می‌خوردند و فقط
     کلیدِ اولشان ذخیره می‌شد («ستینگ‌ها اعمال نمی‌شود»). همان رفتار را برمی‌گردانیم. */
  function ghExposeLegacyNames() {
    try {
      var els = document.querySelectorAll("[name]");
      for (var i = 0; i < els.length; i++) {
        var n = els[i].getAttribute("name");
        if (!n || !/^[A-Za-z_$][A-Za-z0-9_$]*$/.test(n)) continue;
        if (typeof window[n] === "undefined") {
          try { window[n] = els[i]; } catch (eN) { }
        }
      }
    } catch (eN2) { }
  }
  try {
    ghExposeLegacyNames();
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", ghExposeLegacyNames);
    }
  } catch (eN3) { }

  /* میزبان بعد از بستنِ دیالوگ تنظیمات این را صدا می‌زند تا اسکین مقدارهای
     تازه را بازبخواند (onSettingsClosed در خودِ گجت). */
  try {
    window.__ghSettingsClosed = function () {
      try { cacheDrop("settings.get|"); } catch (eSC) { }
      try {
        var f = (typeof Gadget !== "undefined" && (Gadget.onSettingsClosed || Gadget.onsettingsclosed)) || window.onSettingsClosed;
        if (typeof f === "function") f();
      } catch (e) { }
    };
  } catch (eO3) { }

  installCss();
  document.addEventListener("DOMContentLoaded", installCss);
  window.addEventListener("load", installCss);

  /* ---------- onDock در بارگذاری ----------
     سایدبارِ واقعی وقتی گجت docked بالا می‌آمد کالبک onDock را صدا می‌زد؛
     خیلی از اسکین‌های 8GadgetPack فقط همین‌جا تصویر/اندازهٔ خودشان را
     می‌سازند (مثل Monitor Off: background.src را در dockStateChanged ست
     می‌کند). بدون این صدا زدن، پنجره باز می‌شد ولی «خالی» می‌ماند. */
  function fireDock() {
    try {
      if (CFG.role === "settings" || CFG.role === "flyout") return;
      if (window.__ghDockFired) return;
      window.__ghDockFired = 1;
      var G = window.System && System.Gadget;
      if (!G) return;
      G.docked = true;
      if (typeof G.onDock === "function") G.onDock();
    } catch (e) { window.__gh_log("ondock", e); }
  }
  window.__ghDock = function (docked) {
    try {
      var G = window.System && System.Gadget;
      if (!G) return;
      G.docked = !!docked;
      var f = docked ? G.onDock : G.onUndock;
      if (typeof f === "function") f();
    } catch (e) {}
  };
  window.addEventListener("load", function () { setTimeout(fireDock, 80); });
  document.addEventListener("DOMContentLoaded", function () { setTimeout(fireDock, 260); });

  /* نوار کنترل باید بعد از ساخته‌شدن body بیاید؛ DOMContentLoaded کافی است
     ولی بعضی اسکین‌ها body را دیر می‌سازند، پس onload هم دوباره صدا می‌زنیم. */
  /* اندازهٔ دیالوگ تنظیمات دیر تثبیت می‌شود (تصاویر/فوتر بعد از چیده‌شدن
     می‌آیند). چند بار دوباره اندازه می‌گیریم تا ارتفاع نهایی گرفته شود. */
  if (CFG.role === "settings") {
    /* نوار تأیید/انصراف باید همان اول علامتگذاری شود تا اولین گزارش اندازه
       ۳۰px آن را هم حساب کند (وگرنه نوار روی ته محتوا میافتد). */
    window.__ghOKBar = 1;
        installSelectFallback();
        [0, 250, 700, 1400, 2400].forEach(function (ms) { setTimeout(reportSize, ms); });
    /* ردیف یکپارچهٔ اندازه در همهٔ ستینگها (اسکین قدیمی یا گجت دستنویس).
       چند بار صدا میزنیم چون بعضی اسکینها body را دیر میسازند. */
    [0, 250, 900, 1800, 2600].forEach(function (ms) {
      setTimeout(function () { ensureReadableSurface(); try { __ghLegacyTextFix(); __ghFillGutter(); } catch (eF) { } installSizeRow(); installOkCancelBar(); reskinLegacySettings(); try { if (window.__ghPinBars) __ghPinBars(); } catch (eP) { } reportSize(); }, ms);
    });
  }

  /* ── قانون یکپارچهٔ درصد (سمت صفحه) ────────────────────────────────────
     میزبان بعد از تغییر زوم همین را صدا میزند: عدد ردیف اندازه بهروز
     میشود و صفحه با dpr جدید دوباره اندازه میفرستد؛ وگرنه دیالوگ با
     dpr قدیمی رزرو میشد و نوار ۳۰px روی فوتر/OK میافتاد. */
  window.__ghPct = function (p) {
    try {
      var v = parseInt(p, 10);
      if (v >= 75 && v <= 150) {
        CFG.pct = v;
        var s = document.getElementById("gh-size-val");
        if (s) s.textContent = v + "%";
        var r = document.querySelector("#gh-size input[type=range]");
        if (r) r.value = v;
      }
      window.__ghSetDone = 0;
      window.__ghLastDpr = 0;
      setTimeout(reportSize, 40);
      setTimeout(reportSize, 300);
    } catch (e) {}
  };

  /* ---------- ردیف یکپارچهٔ «اندازه» (قانون مشترک همهٔ ستینگها) ----------
     تنها کنترل اندازه همین است: در ستینگِ هر گجت، پایین پنجره، یک ردیف با
     همان ظاهر. عدد از CFG.pct میآید و با size.pct به میزبان میرود؛ میزبان
     زوم و اندازهٔ فیزیکی پنجرهٔ گجت را روی همان درصد میگذارد و در Entry ذخیره
     میکند، پس ستینگ NiHUB و ردیف خود گجت همیشه یکی هستند.
     ۱۰۰٪ = اندازهٔ طبیعی اسکین. */
  /* ── بازچینشِ ستینگِ اسکین‌های قدیمی ────────────────────────────────────
     صفحه‌های settings.html این گجت‌ها با position:absolute و استایل درون‌خطی
     برای IE نوشته شده‌اند؛ در Blink روی هم می‌افتند و خطوطشان بیرون می‌زند.
     اینجا «خودِ» کنترل‌ها (نه کپی) از دل چیدمان قدیمی بیرون کشیده و در یک
     فرم تمیز راست‌به‌چپ چیده می‌شوند: idها، valueها و onchangeهای خودِ صفحه
     سرجایشان می‌مانند، پس منطق ذخیره‌سازی گجت دست‌نخورده کار می‌کند.
     ستینگ گجت‌های خودمان (که UI مدرن دارند) دست نمی‌خورد. */
  /* ── گاترِ سمت راستِ دیالوگ‌های قدیمی ────────────────────────────────────
     اندازهٔ پنجره برای اسکین‌های قدیمی ۲۶px پهن‌تر از بدنه گرفته می‌شود
     (dw + 26) و اگر صفحه پس‌زمینهٔ خودش را روی html نگذارد، آن ۲۶px شفاف
     می‌ماند و والپیپر از لبهٔ راست دیده می‌شود. رنگِ خودِ بدنه را روی html
     می‌گذاریم تا گاتر هم‌رنگ صفحه شود. */
  function ghFillGutter() {
    try {
      if (CFG.role !== "settings") return;
      var OURS5 = { sounddeck: 1, audioswitch: 1, ipinfo: 1, shamsi: 1, agenda: 1, niclip: 1, notes: 1 };
      if (OURS5[String(CFG.id || "").toLowerCase()]) return;
      var html = document.documentElement, b = document.body;
      if (!b) return;
      var bg = getComputedStyle(b).backgroundColor;
      if (!bg || bg === "transparent" || bg === "rgba(0, 0, 0, 0)") bg = "#f2f2f2";
      if (html.style.backgroundColor !== bg) html.style.setProperty("background-color", bg, "important");
    } catch (eG) { }
  }
  window.__ghFillGutter = ghFillGutter;

  /* چیدمانِ شکستهٔ <p> مطلق در قالب‌های IE: بدون width، در Blink بلوکی و
     تمام‌عرض می‌شود، می‌شکند و روی دکمه‌های زیرش می‌افتد (متن سبز «Add Force
     Sleep Shortcut» در Advanced Options روی دو دکمهٔ Hibernation). */
  function ghLegacyTextFix() {
    try {
      if (document.getElementById("gh-textfix")) return;
      var st = document.createElement("style");
      st.id = "gh-textfix";
      /* متن سبز «Add Force Sleep Shortcut…» در قالب اصلی یک خط بود؛ در Blink
         دو خط می‌شود و روی دو دکمهٔ Hibernation می‌افتد. به‌جای nowrap (که متن
         را از لبهٔ راست می‌بُرید) همان دو خط می‌ماند و دکمه‌ها ۱۴px پایین‌تر
         می‌روند — پنل جا دارد. */
      st.textContent =
        /* برچسبِ چک‌باکس «Force Sleep for Suspend Mode» بدون width و با
           position:absolute در Blink به ستونِ ۳۸px تبدیل می‌شد و پنج خط
           می‌شد (۶۷px) — روی آیکن و متن سبز و حتی دکمهٔ Hibernation می‌افتاد.
           چپ و تک‌خطی‌اش می‌کنیم. */
        "#chkForceSleep_text{left:20px !important;width:auto !important;white-space:nowrap !important;}" +
        "#FSOLayer>p{width:auto !important;}" +
        "#enableHib{top:195px !important;}" +
        "#disableHib{top:214px !important;}" +
        /* IE ارتفاع هر ردیفِ نام را ۲۴px می‌گرفت و tr{height:9} جمعش می‌کرد؛
           در Blink همان ۲۴px اعمال می‌شد و ردیف سومِ TopFive10 از کارت
           ۱۳۰×۸۰ بیرون می‌زد. */
        "div.divname{height:auto !important;line-height:12px !important;}" +
        /* کارتِ پس‌زمینهٔ ۱۳۰×۸۰ گجت را به اندازهٔ پنجره می‌کشیم تا ردیف‌ها
           وقتی ارتفاع را زیاد می‌کنیم روی زمینهٔ خالی نیفتند. */
        "#back_{width:100% !important;height:100% !important;}" +
        /* بدنهٔ TopFive10 با height:80px قفل شده بود؛ کارت با پنجره
           کشیده نمی‌شد و ته پنجره نوار سیاه می‌ماند. فقط برای همین گجت. */
        (String(CFG.id || "").toLowerCase() === "topfive10"
          ? "html,body{height:100% !important;}"
          : "");
      (document.head || document.documentElement).appendChild(st);
    } catch (eT) { }
  }
  window.__ghLegacyTextFix = ghLegacyTextFix;

  function reskinLegacySettings() {
      /* ⛔ خاموش: هر بار بازچینشِ صفحهٔ قدیمی روی سیستمِ واقعی بدتر شد. تا
         تصمیمِ بعدی، چیدمانِ صفحات تنظیمات را دست نمی‌زنیم؛ فقط سطحِ روشن
         (خوانایی) و نوارهای تأیید/اندازه می‌مانند. */
      return;
    try {
      if (CFG.role !== "settings") return;
      var OURS = { sounddeck: 1, audioswitch: 1, ipinfo: 1, shamsi: 1, agenda: 1 };
      if (OURS[String(CFG.id || "").toLowerCase()]) return;
      if (document.getElementById("gh-reflow")) return;
      var b = document.body;
      if (!b) return;
      var blocks = [], i;
      var kids = [].slice.call(b.children);
      for (i = 0; i < kids.length; i++) {
        var c = kids[i];
        if (c.id === "gh-bgsurf" || c.id === "gh-size" || c.id === "gh-okbar" || c.id === "gh-form") continue;
        if (c.tagName !== "DIV" && c.tagName !== "TABLE") continue;
        var cs = getComputedStyle(c);
        if (cs.display === "none" || cs.visibility === "hidden") continue;
        var txt = (c.textContent || "").replace(/\s+/g, "");
        if (!txt) continue;
        blocks.push(c);
      }
      if (blocks.length < 2) return;
      var mark = document.createElement("span");
      mark.id = "gh-reflow";
      mark.style.display = "none";
      b.appendChild(mark);
      /* ارتفاع واقعی هر بلوک از گسترهٔ فرزندانِ دیده‌شدنی‌اش */
      for (i = 0; i < blocks.length; i++) {
        var r = blocks[i].getBoundingClientRect();
        var maxB = r.bottom;
        var ds = blocks[i].querySelectorAll("*");
        for (var j = 0; j < ds.length; j++) {
          var s2 = getComputedStyle(ds[j]);
          if (s2.display === "none" || s2.visibility === "hidden") continue;
          var rr = ds[j].getBoundingClientRect();
          if (rr.width <= 0 && rr.height <= 0) continue;
          if (rr.bottom > maxB) maxB = rr.bottom;
        }
        blocks[i].__ghH = Math.max(22, Math.round(maxB - r.top));
      }
      var y = 8, gap = 12;
      for (i = 0; i < blocks.length; i++) {
        var e = blocks[i];
        e.style.setProperty("position", "absolute", "important");
        e.style.setProperty("left", "10px", "important");
        e.style.setProperty("right", "10px", "important");
        e.style.setProperty("width", "auto", "important");
        e.style.setProperty("margin", "0", "important");
        e.style.setProperty("top", y + "px", "important");
        y += e.__ghH + gap;
      }
      b.style.setProperty("position", "relative", "important");
            /* ۶۰px رزرو = ۳۰px ردیف اندازه + ۳۰px نوار تأیید/انصراف؛ وگرنه این دو
               نوار روی بلوک آخر (Skins) می‌افتند. */
            b.style.setProperty("height", (y + 60) + "px", "important");
      b.style.setProperty("min-height", "0", "important");
      b.style.setProperty("padding", "0", "important");
      window.__ghSetDone = 0;
      setTimeout(reportSize, 60);
    } catch (e9) {}
  }

  /* ── لیستِ کشوییِ خودمان برای <select> ──────────────────────────────────
     popup بومیِ <select> در WebView2 وقتی وب‌ویو با SetParent داخل پنجرهٔ
     میزبان جاسازی شده باشد ساخته نمی‌شود («تایمر عددش باز نمی‌شود»). پس
     لیست را خودمان می‌سازیم: کلیک روی سلکت → یک listbox، انتخاب → مقدار و
     رویداد change همان عنصر. ظاهرش هم با تمِ ستینگ هماهنگ است. */
  var SEL_OPEN = null;
  function closeSelList() {
    if (SEL_OPEN && SEL_OPEN.parentNode) SEL_OPEN.parentNode.removeChild(SEL_OPEN);
    SEL_OPEN = null;
  }
  function openSelList(sel) {
    closeSelList();
    var r = sel.getBoundingClientRect();
    var box = document.createElement("div");
    box.id = "gh-sellist";
    box.style.cssText =
      "position:fixed;z-index:2147483600;min-width:" + Math.max(70, r.width) + "px;" +
      "max-height:230px;overflow:auto;background:#ffffff;color:#101010;" +
      "border:1px solid #8a8a8a;border-radius:4px;box-shadow:0 6px 18px rgba(0,0,0,.22);" +
      "font:12px Tahoma,'Segoe UI',sans-serif;direction:ltr;padding:2px 0;";
    /* ارتفاعِ واقعیِ لیست را حساب کن تا برای سلکت‌های نوارِ پایین، درست بالای
       خودش باز شود (نه چسبیده به لبهٔ بالای پنجره). */
    var listH = Math.min(230, sel.options.length * 21 + 6);
    var top = r.bottom + 2;
    if (top + listH > innerHeight) top = Math.max(2, r.top - listH - 2);
    box.style.left = Math.max(2, Math.min(r.left, innerWidth - Math.max(70, r.width) - 4)) + "px";
    box.style.top = top + "px";
    for (var i = 0; i < sel.options.length; i++) {
      (function (idx) {
        var o = sel.options[idx];
        var it = document.createElement("div");
        it.textContent = o.text;
        it.style.cssText = "padding:3px 10px;cursor:pointer;white-space:nowrap;" +
          (idx === sel.selectedIndex ? "background:#1c5fa8;color:#fff;" : "");
        it.onmouseenter = function () { if (idx !== sel.selectedIndex) it.style.background = "#e8eef7"; };
        it.onmouseleave = function () { if (idx !== sel.selectedIndex) it.style.background = ""; };
        it.onmousedown = function (ev2) {
          ev2.preventDefault(); ev2.stopPropagation();
          sel.selectedIndex = idx;
          try { sel.dispatchEvent(new Event("change", { bubbles: true })); } catch (e) {}
          if (sel.onchange) { try { sel.onchange(); } catch (e2) {} }
          closeSelList();
        };
        box.appendChild(it);
      })(i);
    }
    document.body.appendChild(box);
    SEL_OPEN = box;
    var sel0 = sel;
    setTimeout(function () {
      box.scrollTop = Math.max(0, (sel0.selectedIndex - 3) * 20);
    }, 0);
  }
  function installSelectFallback() {
    try {
      if (CFG.role !== "settings") return;
      if (window.__ghSelFix) return;
      window.__ghSelFix = 1;
      document.addEventListener("mousedown", function (ev) {
        var t = ev.target;
        var s = t && t.closest ? t.closest("select") : null;
                if (!s) return;
                if (s.disabled) return;   /* گجت خودش تا انتخاب عملیات غیرفعالش می‌کند */
                /* سلکت‌های نوارِ اندازه (مثل «شفافیت») هم همین لیست را می‌گیرند:
                   پاپ‌آپِ بومیِ <select> در WebView2 ساخته نمی‌شود و کلیک،
                   لیست را فوراً می‌بست («دراپ‌دان سریع بسته می‌شود»). */
        ev.preventDefault();
        ev.stopPropagation();
        openSelList(s);
      }, true);
      document.addEventListener("mousedown", function (ev) {
              /* کلیکِ روی خودِ سلکت نباید همان لیستی را که تازه باز شده ببندد. */
              if (ev.target && ev.target.closest && ev.target.closest("select")) return;
              if (SEL_OPEN && !SEL_OPEN.contains(ev.target)) closeSelList();
            }, true);
      document.addEventListener("keydown", function (ev) {
        if (ev.key === "Escape") closeSelList();
      }, true);
    } catch (e) {}
  }

  function installSizeRow() {
    try {
      if (CFG.role !== "settings") return;
      if (!document.body) return;
      /* همهٔ ستینگها ردیف اندازه دارند (خواستهٔ کاربر). در دیالوگهای باریکِ
               اسکینهای قدیمی، فقط اسلایدر و درصد می‌مانند و برچسب/دکمهٔ «پیش‌فرض»
               پنهان می‌شوند تا در ۱۸۰px جا شود و بریده نشود. */
      if (document.getElementById("gh-size")) return;
      var cur = parseInt(CFG.pct, 10);
      if (!(cur >= 40 && cur <= 300)) cur = 100;
      if (!document.getElementById("gh-size-css")) {
        var css = document.createElement("style");
        css.id = "gh-size-css";
        css.textContent =
          "#gh-size{position:fixed;left:0;right:0;bottom:var(--gh-size-b,0px);" +
          "z-index:2147483000;" +
          "height:30px;box-sizing:border-box;display:flex;align-items:center;gap:6px;" +
          "padding:0 8px;direction:rtl;font:11px Tahoma,'Segoe UI',sans-serif;" +
          "color:#e9e9e9;background:rgba(18,20,24,.92);" +
          "border-top:1px solid rgba(255,255,255,.14);}" +
          "#gh-size b{font-weight:600;opacity:.85;}" +
          "#gh-size input[type=range]{flex:1 1 auto;min-width:60px;height:14px;" +
          "accent-color:#4aa3ff;cursor:pointer;}" +
          "#gh-size span{min-width:36px;text-align:center;" +
          "font-variant-numeric:tabular-nums;}" +
          "#gh-op{flex:0 0 auto;height:20px;padding:0 2px;font:11px Tahoma,sans-serif;" +
          "color:#e9e9e9;background:rgba(255,255,255,.10);border:1px solid rgba(255,255,255,.28);" +
          "border-radius:4px;cursor:pointer;}" +
          "#gh-op option{background:#20242b;color:#f0f0f0;}" +
          "#gh-size button{font:11px Tahoma,sans-serif;color:#e9e9e9;" +
          "background:rgba(255,255,255,.08);border:1px solid rgba(255,255,255,.18);" +
          "border-radius:4px;padding:2px 6px;cursor:pointer;}" +
          "#gh-size button:hover{background:rgba(255,255,255,.16);}" +
          /* پنجرهٔ باریک (ستینگ گجت‌های قدیمی ۱۸۰-۲۱۰px): برچسب حذف و دکمهٔ
             بازنشانی آیکنی می‌شود تا هیچ چیز بیرون از کادر کات نشود. */
          "#gh-size b{flex:0 1 auto;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}" +
          "#gh-size span,#gh-size button{flex:0 0 auto;white-space:nowrap;}" +
          "@media (max-width:262px){" +
          "  #gh-size{padding:0 6px;gap:4px;}" +
          "  #gh-size b{display:none;}" +
          "  #gh-size button{font-size:10px;padding:2px 5px;}" +
          "}" +
          /* قانون یکپارچه: نوار اندازه fixed است و جای خودش را میزبان با
             GH_ROW_H رزرو میکند. padding روی body اینجا ممنوع — همان
             padding باعث میشد اندازهٔ گزارششده با هر بار اعمال پنجره
             بزرگتر شود (حلقهٔ رشد). */
          "";
        (document.head || document.documentElement).appendChild(css);
      }
      var bar = document.createElement("div");
      bar.id = "gh-size";
      /* شفافیت (transparency) در همین نوار و برای «همهٔ» گجت‌ها: هر گجتی که
         ردیف شفافیتِ خودش را ندارد، این انتخابگر را می‌گیرد و شیم روی صفحهٔ
         خودِ گجت اعمالش می‌کند. */
      /* اگر خودِ صفحهٔ ستینگ ردیف شفافیت دارد (گجت‌های خودمان)، انتخابگرِ
         تکراری نمی‌سازیم. */
      var hasOpUI = false;
      try {
        if (document.querySelector("#sOpacity")) hasOpUI = true;
        else {
          var labs = document.querySelectorAll("label,span,div,b,td");
          for (var li = 0; li < labs.length && li < 500; li++) {
            var t = (labs[li].textContent || "").trim().toLowerCase();
            /* «شفافیت کارت» و «شفافیت» و «Card opacity» همه یعنی خودِ گجت ردیف
               شفافیت دارد؛ تطبیقِ دقیق («== شفافیت») در Notes جا می‌افتاد و شیم
               یک انتخابگرِ ۱۰۰٪ تکراری کنارِ ردیفِ خودش می‌گذاشت. */
            if (t === "opacity" || t.indexOf("\u0634\u0641\u0627\u0641\u06cc\u062a") === 0 || t === "transparency") { hasOpUI = true; break; }
          }
        }
      } catch (eH) { }
      var opHtml = hasOpUI ? "" :
        ("<select id='gh-op' title='\u0634\u0641\u0627\u0641\u06cc\u062a'>" +
         "<option value='255'>\u06f1\u06f0\u06f0\u066a</option><option value='235'>\u06f9\u06f2\u066a</option>" +
         "<option value='220'>\u06f8\u06f6\u066a</option><option value='180'>\u06f7\u06f1\u066a</option>" +
         "<option value='120'>\u06f4\u06f7\u066a</option><option value='60'>\u06f2\u06f4\u066a</option>" +
         "</select>");
      bar.innerHTML =
        "<b>\u0627\u0646\u062f\u0627\u0632\u0647</b>" +
        "<input type='range' min='50' max='150' step='5' value='" + cur + "'>" +
        "<span id='gh-size-val'>" + cur + "%</span>" +
        opHtml +
        "<button id='gh-size-reset' title='\u0628\u0627\u0632\u06af\u0634\u062a \u0628\u0647 \u0627\u0646\u062f\u0627\u0632\u0647\u0654 \u0637\u0628\u06cc\u0639\u06cc'>\u067e\u06cc\u0634\u200c\u0641\u0631\u0636</button>";
      document.body.appendChild(bar);
      try { if (window.__ghPinBars) { __ghPinBars(); setTimeout(__ghPinBars, 60); } } catch (eC) { }
      syncBottomBars();
      var rng = bar.querySelector("input");
      var val = bar.querySelector("#gh-size-val");
      var tmr = 0;
      rng.addEventListener("input", function () {
        val.textContent = rng.value + "%";
        clearTimeout(tmr);
        var v = parseInt(rng.value, 10);
        tmr = setTimeout(function () {
          send("size.pct", [v]);
          setTimeout(reportSize, 80);
        }, 90);
      });
      /* دیالوگِ باریک (اسکین قدیمی ۱۸۰px): برچسب و دکمهٔ «پیش‌فرض»
         برداشته می‌شوند تا اسلایدر و درصد کامل جا شوند. */
      try {
        if (innerWidth < 260) {
          /* فقط برچسب متن حذف می‌شود؛ دکمهٔ «پیش‌فرض» باید بماند — حذفش
             باعث می‌شد کاربر راهی برای برگشت به ۱۰۰٪ نداشته باشد. */
          var lab0 = bar.querySelector("b");
          if (lab0) lab0.style.display = "none";
        }
      } catch (e6) {}
      /* ردیف ۳۰pxی اندازه فضای خودش را هم باید رزرو کند، وگرنه روی ۳۰px
         آخرِ محتوای صفحه می‌افتد (بعد از افزودنِ دوبارهٔ ردیف، همین شد).
         padding-bottom روی body ارتفاعِ اندازه‌گیری‌شده را ۳۰px بالا می‌برد
         و چیدمانِ absolute داخل صفحه دست‌نخورده می‌ماند. */
      /* دو نوار ته دیالوگ ۶۰px جا می‌خواهند (اندازه ۳۰ + تأیید/انصراف ۳۰)؛
         رزروِ ۳۰px باعث می‌شد ردیف آخرِ صفحه زیر نوار اندازه برود
         («پیش‌نمایش رفته زیر»). برای گجت‌های خودمان ۶۰ رزرو می‌کنیم و در
         اندازه‌گیری هم همان را کم می‌کنیم تا پنجره دو بار بلند نشود. */
      try {
        var rowRes = 30;
        var OURS4 = { sounddeck: 1, audioswitch: 1, ipinfo: 1, shamsi: 1, agenda: 1, niclip: 1, notes: 1 };
        if (String(CFG.role) === "settings" && OURS4[String(CFG.id || "").toLowerCase()]) rowRes = 60;
        /* در دیالوگ ستینگ پنجره دقیقاً به اندازهٔ محتوا + نوارها ساخته می‌شود،
           پس پَدینگ اضافه فقط اسکرول‌بار ۱۰pxی می‌سازد و نوارها را از لبهٔ
           راست کوتاه می‌کند. فقط در پنجرهٔ خود گجت رزرو لازم است. */
        if (String(CFG.role) === "main") {
          document.body.style.setProperty("padding-bottom", rowRes + "px", "important");
        } else {
          /* پنجرهٔ ستینگ/فلای‌اوت به اندازهٔ محتوا ساخته می‌شود؛ اسکرول‌بار
             ۱۰pxی هم فقط نوارها را از لبهٔ راست کوتاه می‌کرد. */
          try { document.documentElement.style.overflow = "hidden"; } catch (e9) { }
        }
      } catch (e7) {}
      bar.querySelector("#gh-size-reset").addEventListener("click", function () {
        rng.value = 100;
        val.textContent = "100%";
        send("size.pct", [100]);
        setTimeout(reportSize, 80);
      });
      /* شفافیت: در فروشگاه ذخیره و روی صفحهٔ خودِ گجت اعمال می‌شود (شیم هر ۳
         ثانیه می‌خواند تا تغییر فوری دیده شود). */
      var opSel = bar.querySelector("#gh-op");
      if (opSel) {
        /* مقدارِ ذخیره‌شده ممکن است بعد از ساختِ نوار عوض شده باشد (مثلاً از
           پنل مدیر)؛ یک‌بار دیرتر هم هم‌تراز می‌شود. */
        var syncOp = function () {
          try { opSel.value = String(sget("opacity") || "255"); } catch (eO0) { }
        };
        syncOp();
        setTimeout(syncOp, 900);
        opSel.addEventListener("change", function () {
          try { Settings.write("opacity", opSel.value); } catch (eO) { }
        });
      }

    } catch (e) {}
  }

  installChrome();
  document.addEventListener("DOMContentLoaded", function () { setTimeout(installChrome, 0); });
  window.addEventListener("load", function () { setTimeout(installChrome, 30); });

  /* ---------------- IE createPopup ---------------- */
  /* Legacy gadgets (Agenda) use window.createPopup() for hover tooltips.
     Full IE semantics (a window that escapes the gadget box) need a real
     second window; inside the WebView we render an in-page fixed layer and
     clamp it into the viewport so the gadget's code stops crashing. */
  if (!window.createPopup) {
    window.createPopup = function () {
      var el = document.createElement("div");
      el.style.cssText = "position:fixed;left:0;top:0;width:0;height:0;display:none;overflow:auto;z-index:2147483647;margin:0;padding:0;";
      var host = document.body || document.documentElement;
      host.appendChild(el);
      var doc = { body: el, documentElement: el, write: function (h) { el.innerHTML = h; }, close: function () { el.innerHTML = ""; } };
      return {
        document: doc,
        isOpen: false,
        show: function (x, y, w, h) {
          el.style.display = "block";
          el.style.width = Math.max(1, w || 0) + "px";
          el.style.height = h ? h + "px" : "auto";
          el.style.visibility = "hidden";
          el.style.left = "0px"; el.style.top = "0px";
          var bw = el.offsetWidth, bh = el.offsetHeight;
          var vw = window.innerWidth || 200, vh = window.innerHeight || 200;
          var lx = Math.max(0, Math.min(x || 0, vw - bw));
          var ly = Math.max(0, Math.min(y || 0, vh - bh));
          el.style.left = lx + "px"; el.style.top = ly + "px";
          el.style.visibility = "visible";
          this.isOpen = true;
        },
        hide: function () { el.style.display = "none"; this.isOpen = false; }
      };
    };
  }

  /* ── VML compatibility layer ──────────────────────────────────────────────
     The IE-era skins draw every graph with VML (<g:shape>, <g:group>,
     <g:background>) and rely on `behavior:url(#default#VML)`. Chromium has no
     VML engine, which produced two failures for EVERY skin, not one gadget:
       1. a shape nested inside another shape stays a plain CSS box, so its own
          top/left ADD to the parent's -> grids/boxes cascade down the page
          (floating white frame, "stray Core 32", 6900px-tall documents).
          IE's VML parser ignores the nested offset and paints the child inside
          the parent's coordinate space.
       2. the geometry arrives at runtime through the behaviour's property API
          (`shape.path = "m 8,100 l 8,0"`). That is a dead JS property in
          Chromium - no attribute, no paint - so the graphs were empty forever.
     This layer normalises nesting the way IE did, emulates the property API,
     and paints each shape with a 1:1 <svg> overlay built from its own
     path/points + coordsize. Pure compat: it never touches the skins. */
  var VML_SHAPE = /^(g|v):(shape|group|line|polyline|curve|rect|roundrect|oval|arc|image)$/i;
  var VML_ATTRS = ["path", "points", "from", "to", "coordsize", "coordorigin",
                   "fillcolor", "strokecolor", "strokeweight", "filled", "stroked",
                   "opacity", "dashstyle", "adj", "arcsize", "startangle", "endangle"];
  var vmlPending = false;

  /* فهرست عناصر VML کش می‌شود: پیمایش کل DOM + رجکس روی هر تگ، در صفحاتی مثل
     All CPU Meter صدها گره دارد و هر سوییپ تکرار می‌شد. تگ‌های بدون «:» هرگز
     VML نیستند، پس اول همان شرط ارزان چک می‌شود؛ لیست هر ۸ سوییپ یا وقتی تعداد
     گره‌های صفحه عوض شود بازسازی می‌گردد (اسکین‌ها DOM را بازسازی می‌کنند). */
  var __vmlSweeps = 0;
  function vmlAll() {
    var all = document.getElementsByTagName("*"), n = all.length;
    var cache = document.__ghVmlCache;
    __vmlSweeps++;
    if (cache && cache.len === n && cache.gen > __vmlSweeps - 8) {
      var live = [], cl = cache.list;
      for (var k = 0; k < cl.length; k++) if (cl[k].parentNode) live.push(cl[k]);
      return live;
    }
    var out = [];
    for (var i = 0; i < n; i++) {
      var t = all[i].tagName;
      if (t.indexOf(":") < 0) continue;          /* DIV/SPAN/... هرگز VML نیست */
      if (VML_SHAPE.test(t)) out.push(all[i]);
    }
    document.__ghVmlCache = { len: n, list: out, gen: __vmlSweeps };
    return out;
  }
  function vmlNested(el) {
    var p = el.parentNode;
    while (p && p.tagName) { if (VML_SHAPE.test(p.tagName)) return true; p = p.parentNode; }
    return false;
  }
  function vmlR(n) { return Math.round(n * 100) / 100; }

  /* VML path -> SVG path, scaled from coordsize into the element's own pixel box
     (a VML shape stretches its coordinate space over its CSS box). */
  function vmlPathData(el, rect) {
    var d = el.getAttribute("path"), pts = el.getAttribute("points");
    if ((!d || !d.length) && pts) {                      /* <g:polyline points="x,y x,y"> */
      var a = String(pts).split(/[\s,;]+/), o = [];
      for (var j = 0; j + 1 < a.length; j += 2) o.push((j ? "L" : "M") + a[j] + "," + a[j + 1]);
      d = o.join(" ");
    }
    if (!d || !d.length) {
      var fr = el.getAttribute("from"), to = el.getAttribute("to");   /* <g:line from= to= > */
      if (fr && to) d = "M " + fr + " L " + to;
    }
    if (!d || !d.length) return "";
    var cs = String(el.getAttribute("coordsize") || "").split(/[ ,]+/);
    var r = rect || el.getBoundingClientRect();
    var cw = parseFloat(cs[0]) || r.width || 1, ch = parseFloat(cs[1]) || r.height || 1;
    var sx = (r.width > 0 ? r.width : cw) / cw, sy = (r.height > 0 ? r.height : ch) / ch;
    if (!isFinite(sx) || !isFinite(sy) || sx <= 0 || sy <= 0) { sx = sy = 1; }
    var toks = String(d).match(/[a-z]+|-?\d*\.?\d+(?:e-?\d+)?/gi) || [];
    var out = [], i = 0, mode = "M";
    while (i < toks.length) {
      var t = toks[i];
      if (/[a-z]/i.test(t)) {
        var c = t.toLowerCase();
        if (c === "x" || c === "e") { out.push("Z"); i++; continue; }
        if (c === "nf" || c === "ns") { i++; continue; }
        mode = (c === "m") ? "M" : (c === "l") ? "L" : (c === "c") ? "C"
             : (c === "qe" || c === "qb") ? "Q" : "";
        i++; continue;
      }
      if (!mode) { i++; continue; }
      var need = (mode === "C") ? 6 : (mode === "Q") ? 4 : 2, nums = [];
      while (nums.length < need && i < toks.length && !/[a-z]/i.test(toks[i])) { nums.push(parseFloat(toks[i])); i++; }
      if (nums.length < need) break;
      var pairs = [];
      for (var k = 0; k + 1 < nums.length; k += 2) pairs.push(vmlR(nums[k] * sx) + "," + vmlR(nums[k + 1] * sy));
      out.push(mode + pairs.join(" "));
    }
    return out.join(" ");
  }

  /* امضای هندسی/رنگی: اگر هیچ‌چیز عوض نشده باشد، پارسِ مسیر و setAttribute‌ها
     کاملاً حذف می‌شود. قالب‌های ثابتِ اسکین (قاب، پس‌زمینه، شبکه) هر سوییپ
     دوباره پارس می‌شدند و همین ~۱۰٪ CPU صفحه را می‌خورد. */
  function vmlSig(el, r) {
    var sg = "";
    for (var i = 0; i < VML_ATTRS.length; i++) sg += (el.getAttribute(VML_ATTRS[i]) || "") + "|";
    return sg + Math.round(r.width * 100) + "x" + Math.round(r.height * 100);
  }

  function vmlPaint(el) {
    var r = el.getBoundingClientRect();
    var sig = vmlSig(el, r);
    if (el.__vmlSig === sig && el.__ghSvg && el.__ghSvg.parentNode) return;
    el.__vmlSig = sig;
    var d = vmlPathData(el, r);
    var stroked = el.getAttribute("stroked") !== "false";
    var filled = el.getAttribute("filled") !== "false";
    var old = el.__ghSvg;
    if (!d || (!stroked && !filled) || r.width <= 0 || r.height <= 0) {
      if (old && old.parentNode) old.parentNode.removeChild(old);
      el.__ghSvg = null;
      return;
    }
    var NS = "http://www.w3.org/2000/svg";
    var wrap = old, fresh = false;
    if (!wrap || !wrap.parentNode) {
      wrap = document.createElementNS(NS, "svg");
      wrap.setAttribute("class", "gh-vml");
      wrap.style.cssText = "position:absolute;left:0;top:0;width:100%;height:100%;overflow:visible;pointer-events:none;";
      el.appendChild(wrap); el.__ghSvg = wrap; fresh = true;
    }
    var p = fresh ? null : wrap.firstChild;
    if (!p) { p = document.createElementNS(NS, "path"); wrap.appendChild(p); }
    var sw = String(el.getAttribute("strokeweight") || "");
    var wn = parseFloat(sw);
    if (!isFinite(wn) || wn <= 0) wn = 1;                       /* VML default is 1pt */
    var wpx = /pt/i.test(sw) ? wn * 1.3333 : wn;
    p.setAttribute("d", d);
    p.setAttribute("fill", filled ? (el.getAttribute("fillcolor") || "black") : "none");
    p.setAttribute("stroke", stroked ? (el.getAttribute("strokecolor") || "black") : "none");
    p.setAttribute("stroke-width", vmlR(Math.max(0.5, wpx)));
    p.setAttribute("shape-rendering", "crispEdges");
    var op = parseFloat(el.getAttribute("opacity"));
    if (isFinite(op)) p.setAttribute("stroke-opacity", String(op));
  }

  function vmlApi(el) {
    if (el.__ghVmlApi) return;
    el.__ghVmlApi = true;
    for (var i = 0; i < VML_ATTRS.length; i++) {      /* recover geometry the skin already set as a bare JS property */
      try {
        var n = VML_ATTRS[i], v = el[n];
        if (v !== undefined && v !== null && typeof v !== "object" && !el.hasAttribute(n)) el.setAttribute(n, String(v));
      } catch (e) {}
    }
    for (i = 0; i < VML_ATTRS.length; i++) (function (name) {
      try {
        Object.defineProperty(el, name, {
          configurable: true,
          get: function () { return el.getAttribute(name) || ""; },
          set: function (val) {
            var s = (val == null) ? "" : String(val);
            if (el.getAttribute(name) === s) return;
            el.setAttribute(name, s);
            vmlSchedule();
          }
        });
      } catch (e) { ERR.push("vml-prop:" + name + ":" + e); }
    })(VML_ATTRS[i]);
  }

  function vmlSweep() {
    var list = vmlAll();
    for (var i = 0; i < list.length; i++) {
      var el = list[i];
      if (vmlNested(el)) {                       /* IE painted this inside the parent's space, no offset of its own */
        var s = el.style;
        if (s.position !== "absolute") s.position = "absolute";
        if (s.top !== "0px") s.top = "0px";
        if (s.left !== "0px") s.left = "0px";
        if (s.width !== "100%") s.width = "100%";
        if (s.height !== "100%") s.height = "100%";
        if (s.margin !== "0px") s.margin = "0px";
      }
      vmlApi(el);
      vmlPaint(el);
    }
    return list.length;
  }
  function vmlSchedule() {
    if (vmlPending) return;
    vmlPending = true;
    var run = function () { vmlPending = false; vmlSweep(); };
    if (window.requestAnimationFrame) requestAnimationFrame(run); else setTimeout(run, 30);
  }
  /* Parked template rows. The skins pre-create one row per possible core/drive
     and hide the unused ones with `for (t = coreCount + 1; t < maxCoreCount; t++)`
     - an off-by-one leaves the LAST row (Core 32) visible, parked at 0,0. In IE
     it was invisible because black text sat on the frame's opaque corner; with
     real transparency the text leaks onto the desktop. Same shape of bug in the
     drive skins (`sDriveUsed2`). Generic rule: a row whose id is `<name><digits>`
     and which sits at exactly 0,0 while siblings of the same name ARE placed
     elsewhere is a leftover template, not content. */
  function parkSweep() {
    var all = document.getElementsByTagName("*"), fam = {}, i, hid = 0;
    for (i = 0; i < all.length; i++) {
      var e = all[i];
      if (!e.id || !e.style) continue;
      var m = /^([a-zA-Z_]+)\d+$/.exec(e.id);
      if (!m) continue;
      var r = e.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) continue;
      var f = fam[m[1]] || (fam[m[1]] = { parked: [], placed: 0 });
      if (r.left === 0 && r.top === 0) f.parked.push(e); else f.placed++;
    }
    for (var k in fam) {
      var g = fam[k];
      if (!g.placed) continue;
      for (i = 0; i < g.parked.length; i++) {
        var el = g.parked[i];
        try {
          if (getComputedStyle(el).visibility !== "hidden") { el.style.visibility = "hidden"; hid++; }
        } catch (err) {}
      }
    }
    window.__ghPark = hid;
    return hid;
  }

  function installVml() {
    var n = vmlSweep();
    window.__ghVml = n;
    try {
      if (window.MutationObserver && !window.__ghVmlObs) {
        window.__ghVmlObs = new MutationObserver(vmlSchedule);
        window.__ghVmlObs.observe(document.documentElement, { childList: true, subtree: true, attributes: true });
      }
    } catch (e) { ERR.push("vml-obs:" + e); }
    /* نگهبان «جای‌نگهدار تایمر»: اسکین‌های قدیمی مقدار اولیهٔ تایمر را در
       مارک‌آپ 99:99 می‌گذارند و با z-index منفی آن را پشتِ پس‌زمینهٔ
       نیمه‌شفاف پنهان می‌کنند. در میزبان ما آن پس‌زمینه وجود ندارد، پس
       «99:99» به‌صورت متن سرگردان روی دسکتاپ می‌افتد (همان چیزی که در
       گجت Agenda دیده می‌شد). تا وقتی گجت مقدار واقعی ننوشته پنهانش
       می‌کنیم؛ به‌محض نوشتن، خودش برمی‌گردد. */
    function placeholderSweep() {
      var all = document.getElementsByTagName("*"), i;
      for (i = 0; i < all.length; i++) {
        var e = all[i];
        if (!e.firstChild || e.firstChild.nodeType !== 3) continue;
        var t = String(e.textContent || "").replace(/\s+/g, "");
        if (t === "99:99") {
          if (!e.__ghPh) { e.__ghPh = 1; e.style.visibility = "hidden"; }
        } else if (e.__ghPh) {
          e.__ghPh = 0;
          e.style.visibility = "";
        }
      }
    }
    window.__ghPlaceholderSweep = placeholderSweep;
    if (!window.__ghPhTick) {
      window.__ghPhTick = setInterval(function () {
        if (document.visibilityState === "hidden") return;
        placeholderSweep();
      }, 2400);
    }
    setTimeout(placeholderSweep, 300);

    if (!window.__ghVmlTick) {
      window.__ghVmlTick = setInterval(function () {
        if (document.visibilityState === "hidden") return;
        vmlSweep();
        parkSweep();
      }, 2600);
    }
    if (!window.__ghParkTick) { window.__ghParkTick = setTimeout(parkSweep, 2500); }
    return n;
  }
  document.addEventListener("DOMContentLoaded", installVml);
  /* اصلاح‌های چیدمانِ قالب‌های IE برای همهٔ نقش‌ها (نه فقط ستینگ):
     TopFive10 پنج ردیفِ ۲۴px می‌سازد که از کارت ۸۰px بیرون می‌زد. */
  try { ghLegacyTextFix(); document.addEventListener("DOMContentLoaded", ghLegacyTextFix); } catch (eLT) { }
  window.addEventListener("load", installVml);
  if (document.readyState !== "loading") installVml();

  send("boot", []);
  window.__ghReady = true;
  window.__ghDbg("ready", [ERR.length]);

  /* ---------------- ظاهر پسزمینه: رنگ + شفافیت (زنده از میزبان) ----------------
     میزبان bgc/bga را در __GH میدهد و بعداً با evaluate_script
     window.__ghApplyStyle(color, alpha) را صدا میزند (بدون ریاستارت گجت). */
  /* حالت پیش‌فرض «خودکار» است: میزبان هیچ سطحی روی گجت نمی‌کشد تا آرت،
     گردی گوشه و آلفای خودِ گجت دست‌نخورده بمانَد. رنگ فقط وقتی «رنگ» می‌شود
     که کاربر در تنظیمات NiHUB صریحاً یک رنگ انتخاب کند (bg_color غیرخالی). */
  var BG = { c: (CFG.bgc && String(CFG.bgc).charAt(0) === "#") ? String(CFG.bgc) : "", a: 1 };
  BG.a = (typeof CFG.bga === "number") ? Math.max(0, Math.min(1, CFG.bga / 255)) : 1;

  function hexA(hex, a) {
    var h = String(hex || "#11151e").replace("#", "");
    if (h.length === 3) h = h.charAt(0) + h.charAt(0) + h.charAt(1) + h.charAt(1) + h.charAt(2) + h.charAt(2);
    var n = parseInt(h, 16);
    if (isNaN(n)) n = 0x11151e;
    return "rgba(" + ((n >> 16) & 255) + "," + ((n >> 8) & 255) + "," + (n & 255) + "," + (+a).toFixed(3) + ")";
  }

  /* لایههای پوشانندهٔ کل گجت را پیدا میکند:
     - art: تصویر/پسزمینهٔ تصویریِ تمامقاب (اسکین) → با آلفا محو میشود
     - clear: سطح رنگیِ ماتِ تمامقاب (مثل #backgc) → شفاف میشود تا رنگ/آلفای ما بمانَد
     فقط عنصرهای بدون متن؛ متن گجت هیچوقت نیمهشفاف نمیشود. */
  function coverEls() {
    var vw = window.innerWidth, vh = window.innerHeight;
    var art = [], clear = [], skip = { HTML: 1, BODY: 1, HEAD: 1, SCRIPT: 1, STYLE: 1, LINK: 1 };
    if (!vw || !vh) return { art: art, clear: clear };
    var all = document.querySelectorAll('*');
    for (var i = 0; i < all.length; i++) {
      var e = all[i], tn = e.tagName;
      if (skip[tn]) continue;
      if (e.id === "gh-bgsurf" || e.id === "gh-bgstyle") continue;
      var r = e.getBoundingClientRect();
      if (r.width < vw * 0.6 || r.height < vh * 0.6) continue;
      var cs = getComputedStyle(e);
      var txt = String(e.textContent || "").replace(/\s+/g, "").length;
      if (tn === "IMG") { art.push(e); continue; }
      if (cs.backgroundImage !== "none" && txt === 0) { art.push(e); continue; }
      /* پایداریِ تصمیم: اگر همین حالا با gh-bgclear شفافش کردهایم، رنگِ محاسبهشده
         rgba(0,0,0,0) است — اگر همان را مبنا بگیریم عنصر از این فهرست بیرون
         میافتد، کلاس در پاس بعدی برداشته میشود، رنگ برمیگردد و حلقهٔ چشمک
         (شفاف↔کدر) تا ابد تکرار میشود. پس همیشه از رنگِ اصلی تصمیم بگیر. */
      var bgsrc = cs.backgroundColor;
      if (e.__ghOrig && e.classList.contains("gh-bgclear")) bgsrc = e.__ghOrig;
      var m = /rgba?\((\d+)[,\s]+(\d+)[,\s]+(\d+)(?:[,\s\/]+([\d.]+))?\)/.exec(bgsrc);
      var al = m ? (m[4] === undefined ? 1 : parseFloat(m[4])) : 0;
      if (al >= 0.9) {
        /* پاککردن فقط background است، پس متنِ فرزندان دستنخورده میماند؛
           تنها متنِ مستقیمِ خودِ عنصر مهم است (نه متنِ نوادگان). */
        var own = 0, cn = e.childNodes;
        for (var k = 0; k < cn.length; k++) if (cn[k].nodeType === 3) own += String(cn[k].nodeValue || "").replace(/\s+/g, "").length;
        if (own === 0) {
          if (typeof e.__ghLum !== "number") e.__ghLum = (0.299 * +m[1] + 0.587 * +m[2] + 0.114 * +m[3]) / 255;
          if (!e.__ghOrig) e.__ghOrig = cs.backgroundColor;
          clear.push(e);
        }
      }
    }
    return { art: art, clear: clear };
  }

  function bgRadius() { return 8; }

  /* رنگِ اصلیِ body (یکبار، پیش از هر تزریقی) تا رنگِ سطح از خودِ اسکین گرفته شود */
  function base() {
    if (base.v) return base.v;
    var r = 0, g = 0, b = 0, a0 = 0, lum = 0;
    try {
      var bc = (document.body && getComputedStyle(document.body).backgroundColor) || "";
      var m = /rgba?\((\d+)[,\s]+(\d+)[,\s]+(\d+)(?:[,\s/]+([\d.]+))?\)/.exec(bc);
      if (m) {
        r = +m[1]; g = +m[2]; b = +m[3];
        a0 = (m[4] === undefined ? 1 : parseFloat(m[4]));
        lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
        if (a0 < 0.5) lum = 0; /* رنگِ تقریباً بیرنگ = پایهٔ تیره */
      }
    } catch (e) { ERR.push("base:" + e); }
    var hx = "#" + ((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1);
    base.v = { r: r, g: g, b: b, a0: a0, lum: lum, hex: hx };
    return base.v;
  }

  function bgSurf() {
    var d = document.getElementById("gh-bgsurf");
    if (!d) {
      d = document.createElement("div");
      d.id = "gh-bgsurf";
      var host = document.body || document.documentElement;
      if (!host) return null;
      host.appendChild(d);
    }
    return d;
  }

  function bgLum(e) {
    if (typeof e.__ghLum === "number") return e.__ghLum;
    var l = 0;
    try {
      if (e.tagName === "IMG" && e.naturalWidth) {
        var cv = document.createElement("canvas"); cv.width = 8; cv.height = 8;
        var g = cv.getContext("2d");
        g.drawImage(e, 0, 0, 8, 8);
        var px = g.getImageData(0, 0, 8, 8).data, s = 0, n = 0;
        for (var i = 0; i < px.length; i += 4) { if (px[i + 3] < 24) continue; s += (0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2]); n++; }
        if (n) l = s / n / 255;
      }
    } catch (err) { ERR.push("lum:" + err); }
    e.__ghLum = l;
    return l;
  }

  function bgSweep() {
    if (window.__ghBgOff) return;
    var t = coverEls(), i;
    bgSurf();
    var haveArt = document.querySelectorAll(".gh-bgart");
    for (i = haveArt.length - 1; i >= 0; i--) if (t.art.indexOf(haveArt[i]) < 0) { haveArt[i].classList.remove("gh-bgart"); try { haveArt[i].style.removeProperty("opacity"); haveArt[i].__ghWrote = ""; haveArt[i].__ghBase = undefined; } catch (e2) {} }
    for (i = 0; i < t.art.length; i++) {
      var e = t.art[i];
      if (!e.classList.contains("gh-bgart")) e.classList.add("gh-bgart");
      var dark = bgLum(e) < 0.35;
      /* قانونِ یکپارچه (لبهٔ مگنتا در CustomCalendar): چند لایهٔ art روی هم‌اند
         (bg_black/bg_pink/over_N/cover_*) و خودِ اسکین با inline-opacity فقط یکی را
         روشن می‌کند و بقیه را ۰. اگر ما مقدارِ یکنواخت بنویسیم، لایهٔ خاموشِ اسکینِ
         دیگر (bg_pink = مگنتا) روشن می‌شود و از زیر کادر بیرون می‌زند.
         پس پایهٔ خودِ اسکین را نگه می‌داریم و فقط در آلفای پس‌زمینه ضرب می‌کنیم. */
      var own = e.style.getPropertyValue("opacity");
      if (e.__ghWrote === undefined || own !== e.__ghWrote) e.__ghBase = (own === "" ? 1 : parseFloat(own));
      if (e.__ghBase === undefined || isNaN(e.__ghBase)) e.__ghBase = 1;
      var v = "";
      if (e.__ghBase === 0) v = "0";
      else if (BG.a < 0.999) v = dark ? "0" : String(e.__ghBase * BG.a);
      /* نوشتنِ idempotent: اگر مقدار همان است دست نزن؛ وگرنه هر ۸۰۰ms یک mutation
         مصنوعی می‌سازیم که ناظرِ تغییرات را دوباره بیدار می‌کند (حلقهٔ CPU و چشمک). */
      try {
        if (v === "") { if (own) e.style.removeProperty("opacity"); e.__ghWrote = ""; }
        else if (own !== v) { e.style.setProperty("opacity", v, "important"); e.__ghWrote = v; }
        else { e.__ghWrote = v; }
      } catch (e3) {}
    }
    var haveClr = document.querySelectorAll(".gh-bgclear");
    for (i = haveClr.length - 1; i >= 0; i--) if (t.clear.indexOf(haveClr[i]) < 0) { haveClr[i].classList.remove("gh-bgclear"); try { haveClr[i].style.removeProperty("background-color"); } catch (e4) {} }
    for (i = 0; i < t.clear.length; i++) {
      var f = t.clear[i];
      if (bgLum(f) < 0.35) {
        if (!f.classList.contains("gh-bgclear")) f.classList.add("gh-bgclear");
      } else {
        if (f.classList.contains("gh-bgclear")) f.classList.remove("gh-bgclear");
        var fm = /rgba?\((\d+)[,\s]+(\d+)[,\s]+(\d+)/.exec(f.__ghOrig || "");
        if (fm) {
          if (f.__ghOrig === undefined) f.__ghOrig = fm[0];
          try {
            var want = "rgba(" + fm[1] + "," + fm[2] + "," + fm[3] + "," + (BG.a >= 0.999 ? 1 : BG.a).toFixed(3) + ")";
            if (f.style.getPropertyValue("background-color") !== want) f.style.setProperty("background-color", want, "important");
          } catch (e5) {}
        }
      }
    }
    window.__ghBgArts = t.art.length;
    window.__ghBgClears = t.clear.length;
  }

  /* آفستِ راستِ سطحِ رنگی از یک متغیر CSS میآید تا با تغییرِ hover بیدرنگ
     (بدون بازنویسی کل استایل) جابهجا شود: در حالت عادی ۰ (سطح = کل کارت)،
     هنگام hover برابر CHROME_W تا گاترِ نوار ترنسپرنت بماند. */
  window.__ghSurfSet = function (px) {
    window.__ghSurfR = px;
    try {
      var de = document.documentElement;
      if (de && de.style) de.style.setProperty("--gh-surf-r", px + "px");
    } catch (e) {}
  };

  /* برگرداندنِ کاملِ گجت به ظاهر خودش: سطح تزریقی حذف، کلاس‌های
     gh-bgclear/gh-bgart برداشته و رنگ/شفافیتِ اصلی برگردانده می‌شود. */
  function bgReset() {
    try {
      var w = document.querySelectorAll(".gh-bgclear,.gh-bgart"), i;
      for (i = 0; i < w.length; i++) {
        var e = w[i];
        e.classList.remove("gh-bgclear");
        e.classList.remove("gh-bgart");
        try { if (e.__ghOrig) e.style.backgroundColor = e.__ghOrig; } catch (e1) {}
        try {
          if (e.__ghBase !== undefined) {
            if (e.__ghBase === 1) e.style.removeProperty("opacity");
            else e.style.setProperty("opacity", String(e.__ghBase));
          }
        } catch (e2) {}
        e.__ghWrote = "";
      }
      var st = document.getElementById("gh-bgstyle");
      if (st && st.parentNode) st.parentNode.removeChild(st);
      var s2 = document.getElementById("gh-bgsurf");
      if (s2 && s2.parentNode) s2.parentNode.removeChild(s2);
    } catch (e3) {}
  }

  function applyStyle(color, alpha) {
    /* ⛔ پنجرهٔ ستینگ/مدیریت ظاهر خودش را عوض نمی‌کند. قاعده: تغییرِ ستینگ
       فقط روی خودِ ویجت اثر دارد؛ دیالوگ باز باید ثابت و خوانا بماند. */
    if (CFG.role === "settings" || CFG.role === "manager") return;
    /* «خودکار»: هیچ سطحی نکش و هر چه قبلاً کشیده شده بود را برگردان. */
    var raw = String(color == null ? "" : color).trim();
    if (!raw || raw === "auto" || raw === "none") {
      window.__ghBgOff = true;
      BG.c = ""; BG.a = 1;
      bgReset();
      return;
    }
    window.__ghBgOff = false;
    var c = (raw.charAt(0) === "#") ? raw : BG.c;
    var a = (typeof alpha === "number" && isFinite(alpha)) ? Math.max(0, Math.min(1, alpha)) : BG.a;
    var same = (c === BG.c && a === BG.a);
    BG.c = c; BG.a = a;
    if (same) { bgSweep(); return; }
    var st = document.getElementById("gh-bgstyle");
    if (!st) {
      st = document.createElement("style");
      st.id = "gh-bgstyle";
      var host = document.head || document.documentElement;
      if (!host) { setTimeout(function () { applyStyle(color, alpha); }, 80); return; }
      host.appendChild(st);
    }
    var bodyBg = "", surf = c, surfA = a;
    try {
      var O = base();
      if (O.lum >= 0.5) {
        /* اسکینِ روشن: رنگِ خودِ گجت پایهٔ سطح شود تا متنِ تیره خوانا بماند.
           آلفا هم کامل می‌شود: کارتِ روشن با ۸۴٪ شفافیت، متنِ تیرهٔ
           دسکتاپ/ویجتِ پشت را از زیر نشان می‌داد (کارت IP و «November
           2026» که از پشتش دیده می‌شد). شفافیت فقط برای اسکین‌های تیره
           معنا دارد؛ سطحِ روشن مات می‌ماند. */
        surf = O.hex;
        surfA = 1;
        bodyBg = "body{background-color:transparent !important}";
      } else {
        var bc = (document.body && getComputedStyle(document.body).backgroundColor) || "";
        var m = /rgba?\((\d+)[,\s]+(\d+)[,\s]+(\d+)(?:[,\s/]+([\d.]+))?\)/.exec(bc);
        if (m) {
          var ba = (m[4] === undefined ? 1 : parseFloat(m[4])) * a;
          if (ba > 0.01) {
            bodyBg = "body{background-color:rgba(" + m[1] + "," + m[2] + "," + m[3] + "," + ba.toFixed(3) + ") !important}";
          }
        }
      }
    } catch (e) { ERR.push("bg-body:" + e); }
    /* یک سطح رنگیِ گرد و نیمهشفاف، پشتِ همهٔ محتوا: تنها لایهٔ رنگیِ گذرگاه.
       آرت/فیلِ مات اسکین خنثی میشوند تا دسکتاپ واقعاً دیده شود. */
    /* دیالوگ تنظیمات نوار کنترل ندارد؛ اگر سطح رنگی هم CHROME_W از راست
       فاصله بگیرد، ۲۲px آخرِ پنجره بی‌سطح می‌ماند و خط‌چین‌های hr که تا عرض
       کامل می‌روند از کادر تیره بیرون می‌زنند (auto-shutdown). */
    /* قانون یکپارچه: سطحِ رنگی دقیقاً به اندازهٔ *کادر* است، نه پنجره.
       پنجرهٔ نقش «main» = کارت + گاترِ CHROME_W (۲۲px) که میزبانِ نوارِ
       کنترلِ hover است؛ آن گاتر باید کاملاً ترنسپرنت بماند وگرنه یک
       نوارِ تیرهٔ اضافه سمت راستِ همهٔ ویجتها دیده میشود.
       نقشهای settings/flyout/manager نوار ندارند و پنجرهشان هم (بهشرطِ
       پچِ reportSize) به اندازهٔ محتواست، پس گاترشان صفر است. */
    var surfR = 0;
    window.__ghSurfSet(surfR);
    st.textContent = "html{background-color:transparent !important}"
      + "#gh-bgsurf{position:fixed;left:0;top:0;right:var(--gh-surf-r,0px);bottom:0;pointer-events:none;"
      + "z-index:-2147483647;border-radius:" + bgRadius() + "px !important;"
      + "background-color:" + hexA(surf, surfA) + " !important}"
      + ".gh-bgclear{background-color:transparent !important;background-image:none !important}";
    if (bodyBg) st.textContent += bodyBg;
    bgSweep();
    window.__ghBgState = { c: c, a: a, surf: surf, lum: (function () { try { return base().lum; } catch (e2) { return -1; } })(), arts: window.__ghBgArts || 0 };
    /* رنگ متنِ قابل خواندن روی همین بستر: ستینگ‌های دست‌نویس ما رنگ ثابت
       #333 داشتند و روی بکگراند تیره ناخوانا می‌شدند. این متغیرها یک منبع
       واحدند؛ هر CSSی که var(--gh-fg) را بخواند با تم هماهنگ می‌ماند. */
    try {
      var L = window.__ghBgState.lum;
      var dark = !(L >= 0.5);
      var el = document.documentElement.style;
      el.setProperty("--gh-fg", dark ? "#ececec" : "#222222");
      el.setProperty("--gh-fg-dim", dark ? "#b9b9b9" : "#4a4a4a");
      el.setProperty("--gh-fg-mute", dark ? "#8d8d8d" : "#6b6b6b");
      el.setProperty("--gh-line", dark ? "#ffffff2e" : "#00000024");
    } catch (e3) {}
  }
  window.__ghApplyStyle = applyStyle;
  window.__ghBgTick = bgSweep;

  function bgBoot() {
    try {
      if (!BG.c) { window.__ghBgOff = true; bgReset(); return; }
      var c0 = BG.c, a0 = BG.a;
      BG.c = ""; BG.a = -1;          /* سنتینل: اولین اعمال حتماً اجرا شود */
      applyStyle(c0, a0);
      if (!window.__ghBgLoop)
        window.__ghBgLoop = setInterval(function () {
          if (document.visibilityState === "hidden") return;
          bgSweep();
        }, 1600);
      /* اسکینهایی که DOM را بازسازی میکنند، کلاس/استایل را از دست میدهند:
         یک ناظرِ تغییرات، پاکسازی را بیدرنگ (با دیبانس) برمیگرداند. */
      if (!window.__ghBgMo && window.MutationObserver) {
        var tm = 0;
        window.__ghBgMo = new MutationObserver(function () {
          if (tm) return;
          tm = setTimeout(function () { tm = 0; try { bgSweep(); } catch (e2) {} }, 120);
        });
        try {
          window.__ghBgMo.observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ["class", "style"] });
        } catch (e3) {}
      }
    } catch (e) { ERR.push("bg-boot:" + e); }
  }
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", function () { setTimeout(bgBoot, 60); });
  } else { setTimeout(bgBoot, 60); }
})();