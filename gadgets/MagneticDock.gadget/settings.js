(function (w) {
  "use strict";
  var cfg = { size: 56, n: 6, theme: "glass", labels: 1, op: 255 };
  var items = [];
  var EMO = ["🌐", "📁", "🎵", "💬", "📷", "⚙️", "🧮", "📝", "🖥️", "📞", "▶️", "🎮"];

  function $(id) { return document.getElementById(id); }
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function rpc(fn, args) { try { return w.__ghRpc ? w.__ghRpc(fn, args || []) : null; } catch (e) { return null; } }
  function sget(k, d) { try { return System.Gadget.Settings.readString(k, d); } catch (e) { return d; } }
  function sset(k, v) { try { System.Gadget.Settings.writeString(k, String(v)); } catch (e) {} }
  function fa(n) { return String(n).replace(/\d/g, function (d) { return "۰۱۲۳۴۵۶۷۸۹"[+d]; }); }

  function load() {
    cfg.size = clamp(parseInt(sget("size", "56"), 10) || 56, 32, 104);
    cfg.n = clamp(parseInt(sget("n", "6"), 10) || 6, 3, 12);
    cfg.theme = sget("theme", "glass") || "glass";
    cfg.labels = parseInt(sget("labels", "1"), 10) ? 1 : 0;
    cfg.op = clamp(parseInt(sget("op", "255"), 10) || 255, 40, 255);
    try { var raw = sget("items", ""); items = raw ? JSON.parse(raw) : []; } catch (e) { items = []; }
    if (!(items instanceof Array)) items = [];
  }
  function save() {
    sset("size", cfg.size); sset("n", cfg.n); sset("theme", cfg.theme); sset("labels", cfg.labels); sset("op", cfg.op);
    sset("items", JSON.stringify(items.slice(0, cfg.n)));
    flash("ذخیره شد");
  }
  function flash(t) { var m = $("msg"); m.textContent = t; clearTimeout(flash.t); flash.t = setTimeout(function () { m.textContent = ""; }, 1400); }

  function mk(cls, txt, title) {
    var e = document.createElement("button");
    e.className = cls; e.textContent = txt; if (title) e.title = title;
    return e;
  }

  function buildTop() {
    var th = $("thGrid"); th.innerHTML = "";
    [["glass", "شیشه‌ای"], ["dark", "تیره"], ["solid", "توپر"]].forEach(function (p) {
      var e = mk("chip" + (cfg.theme === p[0] ? " on" : ""), p[1], p[1]);
      e.onclick = function () { cfg.theme = p[0]; save(); buildTop(); };
      th.appendChild(e);
    });
    $("szRange").value = cfg.size;
    $("szVal").textContent = fa(cfg.size);
    $("opRange").value = cfg.op;
    $("opVal").textContent = fa(Math.round(cfg.op / 2.55)) + "٪";
    var ng = $("nGrid"); ng.innerHTML = "";
    for (var i = 3; i <= 12; i++) {
      (function (n) {
        var e = mk("chip" + (cfg.n === n ? " on" : ""), fa(n), "تعداد");
        e.onclick = function () { cfg.n = n; save(); buildTop(); buildRows(); };
        ng.appendChild(e);
      })(i);
    }
    var lb = $("lbGrid"); lb.innerHTML = "";
    [["1", "روشن"], ["0", "خاموش"]].forEach(function (p) {
      var e = mk("chip" + (String(cfg.labels) === p[0] ? " on" : ""), p[1], p[1]);
      e.onclick = function () { cfg.labels = +p[0]; save(); buildTop(); };
      lb.appendChild(e);
    });
  }

  function buildRows() {
    var box = $("rows"); box.innerHTML = "";
    for (var i = 0; i < cfg.n; i++) {
      (function (idx) {
        var it = items[idx] || (items[idx] = { label: "", target: "", emoji: "" });
        var row = document.createElement("div");
        row.className = "row";
        var ix = document.createElement("span"); ix.className = "ix"; ix.textContent = fa(idx + 1);
        var lab = document.createElement("input"); lab.type = "text"; lab.value = it.label || ""; lab.placeholder = "نام";
        lab.oninput = function () { it.label = lab.value; save(); };
        var tgt = document.createElement("input"); tgt.type = "text"; tgt.value = it.target || ""; tgt.placeholder = "مسیر یا URL";
        tgt.onchange = function () { it.target = tgt.value; save(); maybeIcon(idx, it); };
        var pick = mk("", "انتخاب…", "انتخاب فایل از دیسک");
        pick.onclick = function () {
          var p = rpc("shell.chooseFile", ["*.exe;*.lnk;*.url;*.bat;*.cmd;*.*", "یک برنامه یا فایل انتخاب کن", 0]);
          if (p) { it.target = String(p); tgt.value = it.target; if (!it.label) { it.label = String(p).split("\\").pop().replace(/\.[^.]+$/, ""); lab.value = it.label; } save(); maybeIcon(idx, it); }
        };
        var em = mk("emo", it.emoji || "🙂", "ایموجی");
        em.onclick = function () {
          var k = EMO.indexOf(it.emoji);
          it.emoji = EMO[(k + 1) % EMO.length];
          em.textContent = it.emoji; save();
        };
        var clr = mk("", "×", "پاک‌کردن");
        clr.onclick = function () { items[idx] = { label: "", target: "", emoji: "" }; save(); buildRows(); };
        [ix, lab, tgt, pick, em, clr].forEach(function (e) { row.appendChild(e); });
        box.appendChild(row);
      })(i);
    }
  }

  /* آیکونِ فایل/برنامه: با PowerShell از خودِ فایل کشیده می‌شود */
  function maybeIcon(idx, it) {
    if (!it.target) return;
    var lower = it.target.toLowerCase();
    if (!/\.(exe|lnk|ico)$/.test(lower)) return;      /* فقط برنامه‌ها آیکون دارند */
    var base = null;
    try { base = System.Gadget.path; } catch (e) {}
    if (!base) return;
    var name = "ic_" + idx + "_" + (new Date().getTime() % 1000000) + ".png";
    var out = base + "\\icons\\" + name;
    var t = it.target.replace(/'/g, "''");
    /* آیکونِ ۲۵۶px از ImageListِ شِل با اسکریپتِ کنارِ گجت (باکیفیت، بدونِ تاری) */
    var script = base + "\\icons.ps1";
    var cmd = 'powershell -NoProfile -ExecutionPolicy Bypass -File "' + script + '" "' +
      it.target + '" "' + out + '"';
    rpc("shell.run", [cmd, 1, 1]);
    it.icon = name;
    save();
  }

  w.settingsInit = function () {
    load(); buildTop(); buildRows();
    $("opRange").oninput = function () {
      cfg.op = clamp(parseInt(this.value, 10) || 255, 40, 255);
      $("opVal").textContent = fa(Math.round(cfg.op / 2.55)) + "٪";
      sset("op", cfg.op);
    };
    $("szRange").oninput = function () {
      cfg.size = clamp(parseInt(this.value, 10) || 56, 32, 104);
      $("szVal").textContent = fa(cfg.size);
      sset("size", cfg.size);
    };
    $("reset").onclick = function () {
      cfg = { size: 56, n: 6, theme: "glass", labels: 1, op: 255 };
      items = [];
      save(); buildTop(); buildRows(); flash("پیش‌فرض");
    };
  };
})(window);
