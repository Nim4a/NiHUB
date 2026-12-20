/* یادداشت — دفترچهٔ چندصفحه‌ای روی دسکتاپ؛ هر تغییر همان لحظه از RPCِ میزبان ذخیره می‌شود
   (کلیدِ pages = آرایهٔ JSON از متنِ صفحه‌ها، کلیدِ pi = شمارهٔ صفحهٔ جاری)،
   و دکمهٔ «ذخیره در فایل» همهٔ صفحه‌ها را در یک txt می‌نویسد. */
(function () {
  "use strict";
  var ta = document.getElementById("note");
  var state = document.getElementById("state");
  var stxt = document.getElementById("stxt");
  var count = document.getElementById("count");
  var clearBtn = document.getElementById("clear");
  var saveBtn = document.getElementById("save");
  var toastEl = document.getElementById("toast");
  var ph = document.getElementById("ph");
  var prevBtn = document.getElementById("pPrev");
  var nextBtn = document.getElementById("pNext");
  var pind = document.getElementById("pind");
  var addBtn = document.getElementById("addpg");
  var FA = "۰۱۲۳۴۵۶۷۸۹";
  function fa(n) { return String(n).replace(/[0-9]/g, function (c) { return FA[+c]; }); }
  function rpc(fn, args) {
    try { return window.__ghRpc ? window.__ghRpc(fn, args || []) : null; }
    catch (e) { return null; }
  }

  /* فونتِ بسته‌بندی‌شدهٔ NiHUB (Vazirmatn روی این ویندوز نصب نیست و بدونِ این،
     متن به Tahoma/Segoe می‌افتاد). مسیر توکن‌دار است، پس اینجا ساخته می‌شود. */
  (function fonts() {
    try {
      var t = (window.__GH && window.__GH.token) || "";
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

  var MAXP = 24;
  var pages = [""], pi = 0;
  var savedJson = null, saveTimer = null, failed = false;

  /* ── ظاهرِ کارت از تنظیمات (اندازهٔ متن، تم، شفافیت، شمارنده) ────────
     کلیدها همه رشته‌اند: fs=s|m|l|xl ، th=dock|ink|paper ، op=hi|md|lo ، ct=1|0.
     رنگِ کارت را inline می‌گذاریم چون ترکیبِ تم×شفافیت است و CSS var برایش
     کافی نیست؛ بقیهٔ رنگ‌ها با data-th در app.css عوض می‌شوند. */
  var card = document.getElementById("card");
  var TH = { dock: [16, 20, 27], ink: [7, 9, 12], paper: [247, 244, 238] };
  var OP = { hi: 0.93, md: 0.74, lo: 56 / 100 };
  var FS = { s: 13, m: 14, l: 17, xl: 20 };
  var LK = ["fs", "th", "op", "ct"];
  var look = { fs: "m", th: "dock", op: "md", ct: "1" };
  function applyLook() {
    var th = TH[look.th] ? look.th : "dock";
    var op = OP[look.op] != null ? OP[look.op] : OP.md;
    var fs = FS[look.fs] || FS.m;
    var ct = look.ct === "1" ? "1" : "0";
    if (card.getAttribute("data-th") !== th) card.setAttribute("data-th", th);
    if (card.getAttribute("data-ct") !== ct) card.setAttribute("data-ct", ct);
    card.style.background = "rgba(" + TH[th].join(",") + "," + op + ")";
    if (card.style.getPropertyValue("--fs") !== fs + "px") card.style.setProperty("--fs", fs + "px");
  }
  function readLook() {
    for (var i = 0; i < LK.length; i++) {
      var v = rpc("settings.get", [LK[i]]);
      if (typeof v === "string" && v !== "") look[LK[i]] = v;
    }
    applyLook();
  }
  /* بعد از بستنِ دیالوگِ تنظیمات، میزبان این را صدا می‌زند (شیم → onSettingsClosed).
     اول از میزبان می‌خوانیم نه اینکه بنویسیم: دیالوگ ممکن است «پاک‌کردنِ کل» را زده باشد. */
  window.onSettingsClosed = function () { readLook(); reload(); };

  function ser() { return JSON.stringify(pages); }
  function pill(cls, text) {
    if (state.className !== cls) state.className = cls;
    if (stxt.textContent !== text) stxt.textContent = text;
  }
  function paint() {
    var n = ta.value.length;
    count.textContent = fa(n) + " حرف";
    if (ph) ph.hidden = n > 0;
    if (failed) { pill("err", "ذخیره نشد"); return; }
    if (!n) { pill("ok", "خالی"); return; }
    if (savedJson === ser()) { pill("ok", "ذخیره شد"); return; }
    pill("busy", "در حال ذخیره…");
  }
  function scheduleSave(ms) {
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(save, ms || 0);
  }
  function save() {
    if (saveTimer) { clearTimeout(saveTimer); saveTimer = null; }
    var v = ta.value;
    if (pages[pi] !== v) pages[pi] = v;
    var j = ser();
    if (j === savedJson) { paint(); return true; }
    var r = rpc("settings.set", ["pages", j]);
    if (r !== null) r = rpc("settings.set", ["pi", String(pi)]);
    failed = r === null;
    if (!failed) savedJson = j;
    paint();
    return !failed;
  }

  /* ── صفحه‌ها ───────────────────────────────────────────────────────── */
  function parsePages(raw) {
    if (typeof raw !== "string" || !raw) return null;
    var a;
    try { a = JSON.parse(raw); } catch (e) { return null; }
    if (!Array.isArray(a) || !a.length) return null;
    for (var i = 0; i < a.length; i++) if (typeof a[i] !== "string") return null;
    return a.slice(0, MAXP);
  }
  function renderPager() {
    var last = pages.length - 1;
    if (pind) {
      pind.textContent = "صفحهٔ " + fa(pi + 1) + " از " + fa(pages.length);
    }
    if (prevBtn) {
      var d0 = pi <= 0;
      prevBtn.disabled = d0;
      prevBtn.setAttribute("aria-disabled", d0 ? "true" : "false");
    }
    if (nextBtn) {
      var d1 = pi >= last;
      nextBtn.disabled = d1;
      nextBtn.setAttribute("aria-disabled", d1 ? "true" : "false");
    }
  }
  function go(i) {
    if (i < 0 || i >= pages.length || i === pi) return;
    save();
    pi = i;
    ta.value = pages[pi];
    ta.scrollTop = 0;
    rpc("settings.set", ["pi", String(pi)]);
    renderPager();
    paint();
    ta.focus();
  }
  function addPage() {
    if (pages.length >= MAXP) { toast("بیشتر از " + fa(MAXP) + " صفحه نمی‌شود", true); return; }
    if (!save()) return;
    pages.push("");
    pi = pages.length - 1;
    ta.value = "";
    rpc("settings.set", ["pi", String(pi)]);
    save();
    renderPager();
    paint();
    ta.focus();
  }
  function delPage(i) {
    if (i < 0 || i >= pages.length) return;
    if (pages.length <= 1) { toast("این تنها صفحه است؛ «پاک کن» متنش را خالی می‌کند", true); return; }
    save();
    pages.splice(i, 1);
    if (pi > i) pi--;
    else if (pi >= pages.length) pi = pages.length - 1;
    ta.value = pages[pi];
    rpc("settings.set", ["pi", String(pi)]);
    savedJson = null; /* تا حذف حتماً نوشته شود */
    save();
    renderPager();
    paint();
    toast("صفحهٔ " + fa(i + 1) + " حذف شد");
  }
  /* خواندنِ تازه از میزبان (روشن‌شدن یا بستنِ دیالوگ) */
  function reload() {
    var raw = rpc("settings.get", ["pages"]);
    var arr = parsePages(raw);
    if (arr) { pages = arr; savedJson = raw; }
    else { pages = [""]; savedJson = null; }
    var n = parseInt(rpc("settings.get", ["pi"]), 10);
    pi = (isFinite(n) && n >= 0 && n < pages.length) ? n : 0;
    ta.value = pages[pi];
    renderPager();
    paint();
  }

  /* پیامِ گذرا: موفقیت ۳٫۲ ثانیه بعد می‌رود، خطا می‌ماند تا کاربر ببندد */
  var toastTimer = null;
  function toast(msg, isErr) {
    if (toastTimer) { clearTimeout(toastTimer); toastTimer = null; }
    toastEl.textContent = msg;
    toastEl.className = "on" + (isErr ? " err" : "");
    if (!isErr) {
      toastTimer = setTimeout(function () {
        toastEl.className = "";
        toastTimer = null;
      }, 3200);
    }
  }
  function basename(p) {
    var i = Math.max(p.lastIndexOf("\\"), p.lastIndexOf("/"));
    return i >= 0 ? p.slice(i + 1) : p;
  }
  /* نامِ پیش‌فرض با تاریخِ میلادیِ روز */
  function defName() {
    var d = new Date();
    var p2 = function (x) { return (x < 10 ? "0" : "") + x; };
    var ymd = d.getFullYear() + "-" + p2(d.getMonth() + 1) + "-" + p2(d.getDate());
    return "یادداشت " + ymd + ".txt";
  }
  /* متنِ خروجی: یک صفحه → همان متن؛ چند صفحه → هر صفحه با سربرگ */
  function fileText() {
    if (pages.length <= 1) return pages[0];
    var out = [];
    for (var i = 0; i < pages.length; i++) {
      if (i) out.push("");
      out.push("──── صفحهٔ " + fa(i + 1) + " ────");
      out.push(pages[i]);
    }
    return out.join("\r\n");
  }
  var savingFile = false;
  function saveToFile() {
    if (savingFile) return;
    savingFile = true;
    try {
      save(); // اول نسخهٔ داخلی را هم‌تراز کن
      var p = rpc("shell.saveFile", ["ذخیرهٔ یادداشت در فایل متنی", "فایل متنی (*.txt)|*.txt", defName()]);
      if (typeof p !== "string" || !p) return; // لغو شد
      if (!/\.txt$/i.test(p)) p += ".txt";
      /* BOM تا Notepad و Word فارسی را UTF-8 بشناسند */
      var ok = rpc("file.write", [p, "\uFEFF" + fileText()]) === true;
      if (ok) toast("ذخیره شد: " + basename(p));
      else toast("نوشتن فایل نشد: " + basename(p), true);
    } catch (e) {
      toast("ذخیره در فایل نشد", true);
    } finally {
      savingFile = false;
    }
  }

  ta.addEventListener("input", function () {
    if (toastEl.classList.contains("err")) toastEl.className = "";
    paint(); scheduleSave(450);
  });
  ta.addEventListener("blur", function () { save(); });
  clearBtn.addEventListener("click", function () {
    if (!ta.value) return;
    ta.value = "";
    save();
    renderPager();
    ta.focus();
  });
  saveBtn.addEventListener("click", saveToFile);
  var delArm = 0;
  function disarm() { if (delArm) { clearTimeout(delArm); delArm = 0; } }
  if (prevBtn) prevBtn.addEventListener("click", function () { disarm(); go(pi - 1); });
  if (nextBtn) nextBtn.addEventListener("click", function () { disarm(); go(pi + 1); });
  if (addBtn) addBtn.addEventListener("click", function () { disarm(); addPage(); });
  document.addEventListener("keydown", function (e) {
    if ((e.ctrlKey || e.metaKey) && !e.altKey && (e.key === "s" || e.key === "S" || e.code === "KeyS")) {
      e.preventDefault();
      saveToFile();
      return;
    }
    /* Alt+→ صفحهٔ بعد (در RTL سمتِ چپ)، Alt+← صفحهٔ قبل، Alt+Delete حذفِ صفحهٔ جاری */
    if (e.altKey && !e.ctrlKey && !e.metaKey && (e.key === "ArrowLeft" || e.key === "ArrowRight")) {
      e.preventDefault();
      disarm();
      go(pi + (e.key === "ArrowLeft" ? 1 : -1));
      return;
    }
    if (e.altKey && !e.ctrlKey && !e.metaKey && e.key === "Delete") {
      e.preventDefault();
      delPage(pi);
    }
  });
  toastEl.addEventListener("click", function () { if (toastEl.classList.contains("err")) toastEl.className = ""; });
  window.addEventListener("beforeunload", function () { save(); });

  function load() {
    readLook();
    var raw = rpc("settings.get", ["pages"]);
    var arr = parsePages(raw);
    if (!arr) {
      /* مهاجرت از نسخهٔ تک‌صفحه‌ای (کلیدِ body): متنِ قبلی صفحهٔ ۱ می‌شود و یک صفحهٔ خالی هم کنارش */
      var old = rpc("settings.get", ["body"]);
      /* متن داشت → یک صفحهٔ خالی هم کنارش تا «بعدی» آماده باشد؛ تازه‌کار → یک صفحه */
      arr = (typeof old === "string" && old !== "") ? [old, ""] : [""];
      pages = arr;
      savedJson = null;
      pi = 0;
      ta.value = pages[0];
      save();
      rpc("settings.set", ["body", ""]);
    } else {
      pages = arr;
      savedJson = raw;
      var n = parseInt(rpc("settings.get", ["pi"]), 10);
      pi = (isFinite(n) && n >= 0 && n < pages.length) ? n : 0;
      ta.value = pages[pi];
    }
    renderPager();
    paint();
  }
  load();
  /* تازه‌سازی از هاست (اگر ستینگ از جای دیگری عوض شود) — هر ۵ ثانیه، فقط وقتی مقدار فرق دارد */
  setInterval(function () {
    if (document.hidden) return;
    if (ta === document.activeElement) return;
    readLook();
    var raw = rpc("settings.get", ["pages"]);
    if (typeof raw === "string" && raw && raw !== ser()) {
      var arr = parsePages(raw);
      if (arr) {
        pages = arr;
        savedJson = raw;
        var n = parseInt(rpc("settings.get", ["pi"]), 10);
        pi = (isFinite(n) && n >= 0 && n < pages.length) ? n : 0;
        ta.value = pages[pi];
        renderPager();
        paint();
      }
    }
  }, 5000);
  ta.focus();
})();
