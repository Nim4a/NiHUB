/* تنظیماتِ یادداشت — فقط پاک‌کردنِ کاملِ متن (متن را در خودِ ویجت می‌نویسی). */
(function () {
  "use strict";
  var done = document.getElementById("done");
  var wipe = document.getElementById("wipe");
  function rpc(fn, args) {
    try { return window.__ghRpc ? window.__ghRpc(fn, args || []) : null; }
    catch (e) { return null; }
  }
  wipe.addEventListener("click", function () {
    var r = rpc("settings.set", ["body", ""]);
    done.textContent = (r === null) ? "نشد — دوباره تلاش کن" : "پاک شد";
  });
})();
