/* دیالوگِ ستینگ: هر تغییر همان لحظه ذخیره و روی پیش‌نمایش اعمال می‌شود. */
(function () {
  "use strict";
  var DC = window.DC;
  function $(id) { return document.getElementById(id); }
  function flash() { var d = $("done"); if (!d) return; d.className = "show"; setTimeout(function () { d.className = ""; }, 900); }

  function chips(box, list, cur, onPick) {
    box.innerHTML = "";
    list.forEach(function (it) {
      var b = document.createElement("button");
      b.className = "r" + (it[1] === cur ? " on" : "");
      b.textContent = it[0];
      b.onclick = function () { onPick(it[1]); };
      box.appendChild(b);
    });
  }

  function preview() {
    var pv = $("pv");
    if (pv) pv.style.borderRadius = DC.cfg.rad + "px";
  }

  function build() {
    DC.load();
    var th = DC.THEMES.map(function (t, i) { return [DC.THEME_NAMES[i], t]; });
    var as = DC.ACC_S.map(function (a, i) { return [DC.ACC_S_NAMES[i], a[0]]; });
    var ag = DC.ACC_G.map(function (a, i) { return [DC.ACC_G_NAMES[i], a[0]]; });
    var rad = [0, 8, 12, 16, 20].map(function (n) { return [String(n), n]; });

    chips($("thSel"), th, DC.cfg.theme, function (v) { DC.set("theme", v); build(); flash(); });
    chips($("asSel"), as, DC.cfg.accS, function (v) { DC.set("accS", v); build(); flash(); });
    chips($("agSel"), ag, DC.cfg.accG, function (v) { DC.set("accG", v); build(); flash(); });
    chips($("radSel"), rad, DC.cfg.rad, function (v) { DC.set("rad", v); build(); flash(); });
    preview();
  }

  document.addEventListener("DOMContentLoaded", build);
  if (document.readyState !== "loading") build();
})();
