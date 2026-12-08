/* ستینگ RetroClip: هر کلیک همان لحظه از طریق RPCِ میزبان ذخیره می‌شود
   (پنجرهٔ گجت و پنجرهٔ ستینگ دو ویوویو جدا هستند؛ کشِ درون‌صفحه‌ای هرگز هم‌گام نمی‌شود). */
(function (w) {
  "use strict";
  var RC = w.RC, $ = function (i) { return document.getElementById(i); };
  var ROWS = [2, 3, 4, 5, 6, 8, 10, 12, 16, 20];
  var FA = "۰۱۲۳۴۵۶۷۸۹";
  function fa(n) { return String(n).replace(/[0-9]/g, function (c) { return FA[+c]; }); }

  (function fonts() {
    try {
      var t = (w.__GH && w.__GH.token) || ""; if (!t) return;
      var st = document.createElement("style");
      st.textContent =
        '@font-face{font-family:Vazirmatn;src:url("/m/font/regular.ttf?t=' + t + '") format("truetype");font-weight:400}' +
        '@font-face{font-family:Vazirmatn;src:url("/m/font/medium.ttf?t=' + t + '") format("truetype");font-weight:500 600}';
      document.head.appendChild(st);
    } catch (e) {}
  })();

  function hexA(hex, a) {
    var h = String(hex || "#000").replace("#", "");
    if (h.length === 3) h = h[0]+h[0]+h[1]+h[1]+h[2]+h[2];
    var r = parseInt(h.substr(0,2),16)||0, g = parseInt(h.substr(2,2),16)||0, b = parseInt(h.substr(4,2),16)||0;
    return "rgba(" + r + "," + g + "," + b + "," + a + ")";
  }

  /* پیش‌نمایشِ زنده با پالتِ همین حالا */
  function preview() {
    var p = RC.palette(), b = p.bg, dark = RC.isDark(b.c), s = document.documentElement.style;
    s.setProperty("--pvc", b.c); s.setProperty("--pvc2", b.c2); s.setProperty("--pvf", b.fg);
    s.setProperty("--pvl", b.line); s.setProperty("--pva", p.acc);
    s.setProperty("--pvr", dark ? "rgba(255,255,255,.05)" : "rgba(17,24,38,.05)");
    $("rowsVal").textContent = fa(RC.cfg.rows);
  }

  function build() {
    var ag = $("accGrid"), bg = $("bgGrid"), rs = $("rowsSel"), i, e;
    ag.innerHTML = ""; bg.innerHTML = ""; rs.innerHTML = "";
    /* همهٔ کنترل‌ها <button> واقعی‌اند: در پنجرهٔ ستینگِ میزبان، دکمه‌های خودِ میزبان
       (اسلایدر/تأیید) کلیک می‌گیرند ولی divها نه — پس همان عنصرِ اثبات‌شده را می‌سازیم. */
    function mk(cls, title, txt) {
      var b = document.createElement("button");
      b.type = "button"; b.className = cls; if (title) b.title = title;
      if (txt != null) b.textContent = txt;
      b.setAttribute("data-nodrag", "");
      return b;
    }
    for (i = 0; i < RC.BG.length; i++) {
      e = mk("chip", RC.BG[i].n, RC.BG[i].n);
      e.setAttribute("data-i", i);
      e.style.background = "linear-gradient(180deg," + RC.BG[i].c + "," + RC.BG[i].c2 + ")";
      e.style.color = RC.BG[i].fg;
      e.onclick = pick;                       /* مستقیم روی خودِ دکمه */
      bg.appendChild(e);
    }
    var ig = $("imgGrid");
    if (ig) {
      ig.innerHTML = "";
      ["روشن", "خاموش"].forEach(function (n, i) {
        var e = mk("chip", n, n);
        e.setAttribute("data-i", i);
        e.style.background = i === 0 ? "linear-gradient(180deg,#8fa07c,#6d7f5c)" : "linear-gradient(180deg,#b9b2a2,#8e8778)";
        e.style.color = "#f6f4ea";
        e.onclick = pick;
        ig.appendChild(e);
      });
    }
    var pg = $("pnGrid");
    if (pg) {
      pg.innerHTML = "";
      for (i = 0; i < RC.PN.length; i++) {
        var p = RC.PN[i];
        e = mk("chip", p.n, p.n);
        e.setAttribute("data-i", i);
        e.style.background = p.pan2
          ? "linear-gradient(180deg," + p.pan1 + "," + p.pan3 + ")"
          : "linear-gradient(180deg,#d3d6c4,#9aa288)";   /* گزینهٔ «هم‌رنگِ پس‌زمینه» */
        e.style.color = "#f4f6ee";
        e.onclick = pick;
        pg.appendChild(e);
      }
    }
    for (i = 0; i < RC.ACC.length; i++) {
      e = mk("dot2", RC.ACC[i].n);
      e.setAttribute("data-i", i);
      e.style.background = RC.ACC[i].c;
      e.onclick = pick;
      ag.appendChild(e);
    }
    for (i = 0; i < ROWS.length; i++) {
      e = mk("r", ROWS[i] + " ردیف", fa(ROWS[i]));
      e.setAttribute("data-r", ROWS[i]);
      e.onclick = pickRows;
      rs.appendChild(e);
    }
  }

  function mark() {
    var i, b = document.querySelectorAll("#bgGrid .chip"), a = document.querySelectorAll("#accGrid .dot2"),
        r = document.querySelectorAll("#rowsSel .r");
    for (i = 0; i < b.length; i++) b[i].className = "chip" + (i === RC.cfg.bg ? " on" : "");
    for (i = 0; i < a.length; i++) a[i].className = "dot2" + (i === RC.cfg.acc ? " on" : "");
    var p = document.querySelectorAll("#pnGrid .chip");
    for (i = 0; i < p.length; i++) p[i].className = "chip" + (i === RC.cfg.pn ? " on" : "");
    var g = document.querySelectorAll("#imgGrid .chip");
    for (i = 0; i < g.length; i++) g[i].className = "chip" + (i === (RC.cfg.img ? 0 : 1) ? " on" : "");
    for (i = 0; i < r.length; i++) r[i].className = (parseInt(r[i].getAttribute("data-r"), 10) === RC.cfg.rows ? "r on" : "r");
    preview();
  }
  function flash(msg) {
    var d = $("done"); d.textContent = msg + " ✓"; d.className = "on";
    clearTimeout(w.__rcD); w.__rcD = setTimeout(function () { d.className = ""; }, 1400);
  }
  function pick(ev) {
    var t = ev.target, i = parseInt(t.getAttribute("data-i"), 10);
    if (isNaN(i)) return;
    var kind = t.closest("#imgGrid") ? "img" : t.closest("#pnGrid") ? "pn" : (t.classList.contains("chip") ? "bg" : "acc");
    RC.load(); RC.set(kind, kind === "img" ? (i === 0 ? 1 : 0) : i); RC.load(); mark();
    if (kind === "img") { flash("ثبتِ عکس: " + (i === 0 ? "روشن" : "خاموش")); return; }
    flash((kind === "bg" ? "پس‌زمینه: " : kind === "pn" ? "سبزها: " : "رنگ: ") +
          RC[kind === "bg" ? "BG" : kind === "pn" ? "PN" : "ACC"][i].n);
  }
  function pickRows(ev) {
    var r = parseInt(ev.target.getAttribute("data-r"), 10);
    if (isNaN(r)) return;
    RC.load(); RC.set("rows", r); RC.load(); mark();
    flash("تعداد ردیف: " + fa(r));
  }
  /* عرض و اندازهٔ فونت جدا از «تعداد ردیف» */
  var CW = [140,160,180,200,220], FS = [9,10,11,12,13];
  function buildCW() {
    var box = $("cwSel"); if (!box) return;
    box.innerHTML = "";
    CW.forEach(function (v) {
      var b = document.createElement("button");
      b.className = "r"; b.setAttribute("data-cw", v); b.textContent = String(v);
      box.appendChild(b);
    });
    var box2 = $("fsSel"); if (!box2) return;
    box2.innerHTML = "";
    FS.forEach(function (v) {
      var b = document.createElement("button");
      b.className = "r"; b.setAttribute("data-fs", v); b.textContent = String(v);
      box2.appendChild(b);
    });
  }
  function markCW() {
    var cw = parseInt(RC.cfg.cw || 148, 10), fs = parseInt(RC.cfg.fs || 11, 10);
    if ($("cwVal")) $("cwVal").textContent = String(cw);
    if ($("fsVal")) $("fsVal").textContent = String(fs);
    Array.prototype.forEach.call(document.querySelectorAll("#cwSel .r"), function (b) {
      b.className = (parseInt(b.getAttribute("data-cw"), 10) === cw) ? "r on" : "r";
    });
    Array.prototype.forEach.call(document.querySelectorAll("#fsSel .r"), function (b) {
      b.className = (parseInt(b.getAttribute("data-fs"), 10) === fs) ? "r on" : "r";
    });
  }
  document.addEventListener("click", function (ev) {
    var t = ev.target.closest ? ev.target.closest("#cwSel .r, #fsSel .r") : null;
    if (!t) return;
    if (t.hasAttribute("data-cw")) { RC.load(); RC.set("cw", parseInt(t.getAttribute("data-cw"), 10)); RC.load(); mark(); markCW(); flash("عرض: " + t.textContent); }
    if (t.hasAttribute("data-fs")) { RC.load(); RC.set("fs", parseInt(t.getAttribute("data-fs"), 10)); RC.load(); mark(); markCW(); flash("فونت: " + t.textContent); }
  }, true);
  w.init = function () { RC.load(); build(); buildCW(); mark(); markCW(); };
})(window);
