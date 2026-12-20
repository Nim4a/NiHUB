/* تنظیماتِ یادداشت — هر تغییر همان لحظه با settings.set نوشته می‌شود و پیش‌نمایشِ
   پایین صفحه زنده به‌روز می‌شود. کلیدها: fs / th / op / ct (همه رشته) و body. */
(function () {
  "use strict";
  var w = window;
  var FA = "۰۱۲۳۴۵۶۷۸۹";
  function fa(n) { return String(n).replace(/[0-9]/g, function (c) { return FA[+c]; }); }
  function rpc(fn, args) {
    try { return w.__ghRpc ? w.__ghRpc(fn, args || []) : null; }
    catch (e) { return null; }
  }
  function $(id) { return document.getElementById(id); }

  /* فونتِ بسته‌بندی‌شدهٔ NiHUB (مثل بقیهٔ دیالوگ‌های ستینگ) */
  (function fonts() {
    try {
      var t = (w.__GH && w.__GH.token) || "";
      if (!t) { try { t = decodeURIComponent(location.pathname.split("/")[2] || ""); } catch (e) { t = ""; } }
      if (!t) return;
      var st = document.createElement("style");
      st.textContent =
        '@font-face{font-family:Vazirmatn;src:url("/m/font/regular.ttf?t=' + encodeURIComponent(t) + '") format("truetype");font-weight:400;font-display:swap}' +
        '@font-face{font-family:Vazirmatn;src:url("/m/font/medium.ttf?t=' + encodeURIComponent(t) + '") format("truetype");font-weight:500 600;font-display:swap}' +
        '@font-face{font-family:Vazirmatn;src:url("/m/font/bold.ttf?t=' + encodeURIComponent(t) + '") format("truetype");font-weight:700 900;font-display:swap}';
      document.head.appendChild(st);
    } catch (e) { }
  })();

  var DEF = { fs: "m", th: "dock", op: "md", ct: "1" };
  var BG = { dock: [16, 20, 27], ink: [7, 9, 12], paper: [247, 244, 238] };
  var AL = { hi: 0.93, md: 0.74, lo: 0.56 };
  var FS = { s: 13, m: 14, l: 17, xl: 20 };
  var FG = { dock: "#eef4fb", ink: "#eef4fb", paper: "#23201c" };
  var cur = { fs: DEF.fs, th: DEF.th, op: DEF.op, ct: DEF.ct };

  function read() {
    var k;
    for (k in DEF) {
      if (!Object.prototype.hasOwnProperty.call(DEF, k)) continue;
      var v = rpc("settings.get", [k]);
      if (typeof v === "string" && v !== "" && Object.prototype.hasOwnProperty.call(SEG[k], v)) cur[k] = v;
      else cur[k] = DEF[k];
    }
  }
  var SEG = {
    fs: { s: 1, m: 1, l: 1, xl: 1 },
    th: { dock: 1, ink: 1, paper: 1 },
    op: { hi: 1, md: 1, lo: 1 },
    ct: { "1": 1, "0": 1 }
  };

  function mark() {
    var keys = ["fs", "th", "op", "ct"];
    for (var i = 0; i < keys.length; i++) {
      var k = keys[i];
      var box = $("seg-" + k);
      if (!box) continue;
      var bs = box.querySelectorAll("button");
      for (var j = 0; j < bs.length; j++) {
        var on = bs[j].getAttribute("data-v") === cur[k];
        if (on !== bs[j].classList.contains("on")) bs[j].classList.toggle("on", on);
        bs[j].setAttribute("aria-pressed", on ? "true" : "false");
      }
    }
  }

  var sample = null;
  /* متنِ صفحهٔ جاری (pages آرایهٔ JSON است؛ pi شمارهٔ صفحه) — وگرنه کلیدِ قدیمیِ body */
  function curText() {
    var raw = rpc("settings.get", ["pages"]);
    if (typeof raw === "string" && raw) {
      try {
        var a = JSON.parse(raw);
        if (Array.isArray(a) && a.length) {
          var n = parseInt(rpc("settings.get", ["pi"]), 10);
          if (!isFinite(n) || n < 0 || n >= a.length) n = 0;
          return (typeof a[n] === "string") ? a[n] : "";
        }
      } catch (e) { }
    }
    var b = rpc("settings.get", ["body"]);
    return (typeof b === "string") ? b : "";
  }
  function prevText() {
    if (sample === null) {
      sample = curText().replace(/\s+/g, " ").trim();
    }
    var s = sample;
    if (!s) s = "یادت نره…";
    if (s.length > 70) s = s.slice(0, 70) + "…";
    return s;
  }

  function paintPrev() {
    var pv = $("prev"), nt = $("pv-note"), ct = $("pv-count");
    var th = BG[cur.th] ? cur.th : "dock";
    var al = AL[cur.op] != null ? AL[cur.op] : AL.md;
    var fs = FS[cur.fs] || FS.m;
    pv.style.background = "rgba(" + BG[th].join(",") + "," + al + ")";
    pv.style.borderColor = (th === "paper") ? "rgba(0,0,0,0.16)" : "rgba(255,255,255,0.10)";
    nt.style.fontSize = fs + "px";
    nt.style.color = FG[th];
    var txt = prevText();
    if (nt.textContent !== txt) nt.textContent = txt;
    var n = (sample || "").length;
    ct.textContent = fa(n) + " حرف";
    ct.style.color = (th === "paper") ? "rgba(72,62,52,0.7)" : "rgba(196,212,228,0.7)";
    ct.style.background = (th === "paper") ? "rgba(255,255,255,0.55)" : "rgba(5,8,12,0.55)";
    pv.classList.toggle("noct", cur.ct !== "1");
  }

  function wire(key) {
    var box = $("seg-" + key);
    if (!box) return;
    box.addEventListener("click", function (e) {
      var b = e.target && e.target.closest ? e.target.closest("button[data-v]") : null;
      if (!b) return;
      var v = b.getAttribute("data-v");
      if (!SEG[key][v]) return;
      var r = rpc("settings.set", [key, v]);
      if (r === null) return; /* ننوشت → حالتِ قبلی سر جایش می‌ماند */
      cur[key] = v;
      mark();
      paintPrev();
    });
  }

  var wipe = $("wipe"), armed = 0, armTimer = null;
  wipe.addEventListener("click", function () {
    if (!armed) {
      armed = 1;
      wipe.classList.add("ok");
      wipe.textContent = "مطمئنی؟ دوباره بزن";
      armTimer = setTimeout(function () {
        armed = 0; wipe.classList.remove("ok"); wipe.textContent = "پاک‌کردنِ همهٔ صفحه‌ها";
      }, 3500);
      return;
    }
    if (armTimer) { clearTimeout(armTimer); armTimer = null; }
    armed = 0;
    var r = rpc("settings.set", ["pages", JSON.stringify([""])]);
    var r2 = rpc("settings.set", ["pi", "0"]);
    if (r !== null) r = rpc("settings.set", ["body", ""]);
    if (r2 === null) r = null;
    sample = "";
    wipe.classList.remove("ok");
    wipe.textContent = (r === null) ? "نشد — دوباره تلاش کن" : "پاک شد";
    paintPrev();
    setTimeout(function () { wipe.textContent = "پاک‌کردنِ همهٔ صفحه‌ها"; }, 1800);
  });

  read();
  mark();
  paintPrev();
  wire("fs"); wire("th"); wire("op"); wire("ct");
})();
