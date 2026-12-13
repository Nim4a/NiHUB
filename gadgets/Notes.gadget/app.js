/* یادداشت — متنِ آزاد روی دسکتاپ؛ هر تغییر همان لحظه از RPCِ میزبان ذخیره می‌شود. */
(function () {
  "use strict";
  var ta = document.getElementById("note");
  var state = document.getElementById("state");
  var count = document.getElementById("count");
  var clearBtn = document.getElementById("clear");
  var FA = "۰۱۲۳۴۵۶۷۸۹";
  function fa(n) { return String(n).replace(/[0-9]/g, function (c) { return FA[+c]; }); }
  function rpc(fn, args) {
    try { return window.__ghRpc ? window.__ghRpc(fn, args || []) : null; }
    catch (e) { return null; }
  }
  function load() {
    var v = rpc("settings.get", ["body"]);
    if (typeof v === "string" && v !== "") ta.value = v;
    paint();
  }
  var lastSaved = null, saveTimer = null;
  function paint() {
    var n = ta.value.length;
    count.textContent = fa(n) + (n === 1 ? " حرف" : " حرف");
    state.textContent = (lastSaved === ta.value && ta.value.length) ? "ذخیره شد" : (ta.value.length ? "…" : "خالی");
  }
  function scheduleSave(ms) {
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(save, ms || 0);
  }
  function save() {
    saveTimer = null;
    var v = ta.value;
    if (v === lastSaved) { paint(); return; }
    var r = rpc("settings.set", ["body", v]);
    if (r !== null) lastSaved = v;
    else state.textContent = "ذخیره نشد";
    paint();
  }
  ta.addEventListener("input", function () { paint(); scheduleSave(450); });
  ta.addEventListener("blur", function () { save(); });
  clearBtn.addEventListener("click", function () {
    if (!ta.value) return;
    ta.value = "";
    save();
    ta.focus();
  });
  window.addEventListener("beforeunload", function () { save(); });
  if (document.visibilityState === "hidden") { /* صفحهٔ پنهان: پولِ پس‌زمینه نداریم */ }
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
