/* یادداشت — متنِ آزاد روی دسکتاپ؛ هر تغییر همان لحظه از RPCِ میزبان ذخیره می‌شود،
   و دکمهٔ «ذخیره در فایل» متن را به‌صورت txt در مسیر دلخواهِ کاربر می‌نویسد. */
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

  var lastSaved = null, saveTimer = null, failed = false;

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
    if (lastSaved === ta.value) { pill("ok", "ذخیره شد"); return; }
    pill("busy", "در حال ذخیره…");
  }
  function scheduleSave(ms) {
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(save, ms || 0);
  }
  function save() {
    if (saveTimer) { clearTimeout(saveTimer); saveTimer = null; }
    var v = ta.value;
    if (v === lastSaved) { paint(); return true; }
    var r = rpc("settings.set", ["body", v]);
    failed = r === null;
    if (!failed) lastSaved = v;
    paint();
    return !failed;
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
  /* نامِ پیش‌فرض با تاریخِ شمسی/میلادیِ روز */
  function defName() {
    var d = new Date();
    var p2 = function (x) { return (x < 10 ? "0" : "") + x; };
    var ymd = d.getFullYear() + "-" + p2(d.getMonth() + 1) + "-" + p2(d.getDate());
    return "یادداشت " + ymd + ".txt";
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
      var ok = rpc("file.write", [p, "\uFEFF" + ta.value]) === true;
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
    ta.focus();
  });
  saveBtn.addEventListener("click", saveToFile);
  document.addEventListener("keydown", function (e) {
    if ((e.ctrlKey || e.metaKey) && !e.altKey && (e.key === "s" || e.key === "S" || e.code === "KeyS")) {
      e.preventDefault();
      saveToFile();
    }
  });
  toastEl.addEventListener("click", function () { if (toastEl.classList.contains("err")) toastEl.className = ""; });
  window.addEventListener("beforeunload", function () { save(); });

  function load() {
    var v = rpc("settings.get", ["body"]);
    if (typeof v === "string" && v !== "") ta.value = v;
    lastSaved = ta.value;
    paint();
  }
  load();
  /* تازه‌سازی از هاست (اگر ستینگ از جای دیگری عوض شود) — هر ۵ ثانیه، فقط وقتی مقدار فرق دارد */
  setInterval(function () {
    if (document.hidden) return;
    if (ta === document.activeElement) return;
    var v = rpc("settings.get", ["body"]);
    if (typeof v === "string" && v !== ta.value) { ta.value = v; lastSaved = v; paint(); }
  }, 5000);
  ta.focus();
})();
