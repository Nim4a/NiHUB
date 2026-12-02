/* یادآورهای تقویم شمسی — لایهٔ مشترک بین سه صفحه:
     gadget.html  (کارت + زنگ + شمارنده)
     remind.html  (پنل ثبت/فهرست)
     alert.html   (پنل هشدارِ سرِ وقت)
   داده در System.Gadget.Settings ذخیره می‌شود تا با ری‌استارت هاب باقی بماند.
   رکورد: { id:Number, due:Number(ms), note:String, done:Bool, fired:Number } */
(function (w) {
  "use strict";
  var J = w.Jalali;
  var KEY = "reminders";

  function st() { try { return System.Gadget.Settings; } catch (e) { return null; } }

  function load() {
    var s = st();
    if (!s) return [];
    var raw = "";
    try { raw = s.readString(KEY, "") || ""; } catch (e) { return []; }
    if (!raw) return [];
    try {
      var a = JSON.parse(raw);
      return Object.prototype.toString.call(a) === "[object Array]" ? a : [];
    } catch (e2) { return []; }
  }

  function save(list) {
    var s = st();
    if (!s) return false;
    try { s.writeString(KEY, JSON.stringify(list)); return true; } catch (e) { return false; }
  }

  function pad(n) { return (n < 10 ? "0" : "") + n; }

  function timeOf(ts) {
    var d = new Date(ts);
    return J.fa(pad(d.getHours())) + ":" + J.fa(pad(d.getMinutes()));
  }

  function dayOf(ts) {
    var d = new Date(ts), j = J.toJalaali(d.getFullYear(), d.getMonth() + 1, d.getDate());
    var n = new Date(), nj = J.toJalaali(n.getFullYear(), n.getMonth() + 1, n.getDate());
    var t = new Date(n.getFullYear(), n.getMonth(), n.getDate());
    t.setDate(t.getDate() + 1);
    var tj = J.toJalaali(t.getFullYear(), t.getMonth() + 1, t.getDate());
    if (j.jy === nj.jy && j.jm === nj.jm && j.jd === nj.jd) return "امروز";
    if (j.jy === tj.jy && j.jm === tj.jm && j.jd === tj.jd) return "فردا";
    return J.fa(j.jd) + " " + J.MONTHS[j.jm - 1];
  }

  /* «امروز ۱۴:۳۰» / «۵ آذر ۰۹:۰۰» */
  function fmt(ts) { return dayOf(ts) + " " + timeOf(ts); }

  /* میلی‌ثانیه‌های یک تاریخ/ساعت شمسی → epoch محلی */
  function epochJ(jy, jm, jd, hh, mm) {
    var g = J.toGregorian(jy, jm, jd);
    return new Date(g.gy, g.gm - 1, g.gd, hh, mm, 0, 0).getTime();
  }

  function nowJ() {
    var d = new Date();
    var j = J.toJalaali(d.getFullYear(), d.getMonth() + 1, d.getDate());
    return { jy: j.jy, jm: j.jm, jd: j.jd, hh: d.getHours(), mm: d.getMinutes() };
  }

  function add(due, note) {
    var l = load();
    l.push({ id: Date.now(), due: due, note: String(note || "").slice(0, 120), done: false, fired: 0 });
    l.sort(function (a, b) { return a.due - b.due; });
    return save(l) ? l : null;
  }

  function markDone(id) {
    var l = load();
    for (var i = 0; i < l.length; i++) if (l[i].id === id) { l[i].done = true; l[i].fired = Date.now(); }
    save(l);
    return l;
  }

  function remove(id) {
    var l = load().filter(function (r) { return r.id !== id; });
    save(l);
    return l;
  }

  function snooze(id, mins) {
    var l = load();
    for (var i = 0; i < l.length; i++) {
      if (l[i].id === id) { l[i].due = Date.now() + mins * 60000; l[i].fired = 0; }
    }
    l.sort(function (a, b) { return a.due - b.due; });
    save(l);
    return l;
  }

  /* اولین یادآور سررسیدشده که تازه نیست (هر ۵ دقیقه یک‌بار اصرار می‌کند) */
  function due(list, now) {
    now = now || Date.now();
    list = list || load();
    for (var i = 0; i < list.length; i++) {
      var r = list[i];
      if (r.done || r.due > now) continue;
      if (r.fired && now - r.fired < 5 * 60000) continue;
      return r;
    }
    return null;
  }

  function markFired(id) {
    var l = load();
    for (var i = 0; i < l.length; i++) if (l[i].id === id) l[i].fired = Date.now();
    save(l);
    return l;
  }

  function pending() {
    return load().filter(function (r) { return !r.done; });
  }

  function fly() { try { return System.Gadget.Flyout; } catch (e) { return null; } }

  function open(file) {
    var F = fly();
    if (!F) return false;
    try { F.file = file; F.show = true; return true; } catch (e) { return false; }
  }

  function close() {
    var F = fly();
    if (!F) return;
    try { F.show = false; } catch (e) { }
  }

  function flyOpen() {
    var F = fly();
    try { return !!(F && F.show); } catch (e) { return false; }
  }

  /* اولین یادآورِ سررسیدشده، بدون توجه به قاعدهٔ «هر ۵ دقیقه» — صفحهٔ هشدار
     دقیقاً همان رکوردی را نشان می‌دهد که کارت تازه fired کرده است. */
  function overdue(list, now) {
    now = now || Date.now();
    list = (list || load()).filter(function (r) { return !r.done && r.due <= now; });
    list.sort(function (a, b) { return a.due - b.due; });
    return list.length ? list[0] : null;
  }

  w.REM = {
    KEY: KEY, load: load, save: save, add: add, markDone: markDone, markFired: markFired,
    remove: remove, snooze: snooze, due: due, overdue: overdue, pending: pending,
    fmt: fmt, timeOf: timeOf, dayOf: dayOf, epochJ: epochJ, nowJ: nowJ,
    fa: function (n) { return J.fa(n); }, pad: pad,
    open: open, close: close, flyOpen: flyOpen
  };
})(window);
