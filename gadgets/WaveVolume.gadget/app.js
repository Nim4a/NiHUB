/* موج صدا — اسلایدرِ ولومِ موجی.
   ستون‌ها دورِ دسته بلند می‌شوند و در طولِ ریل موج می‌خورند. ولوم از راست پر می‌شود (RTL).
   مقدار از RPCِ میزبان می‌آید: audio.volume.get / audio.volume.set / audio.mute.set */
(function () {
  "use strict";
  var W = 250, H = 56;                 /* جعبهٔ CSS کانواس */
  var cv = document.getElementById("wave");
  var valEl = document.getElementById("val");
  var muteBtn = document.getElementById("mute");
  var muIn = document.getElementById("muIn");
  var ttlEl = document.getElementById("ttl");
  var ctx = cv.getContext("2d");
  var dpr = 1;

  var val = 30, muted = false, live = true;
  var lastKey = "", lastLocal = 0, sentAt = 0, sentVal = -1;
  var reduce = false;
  try { reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches; } catch (e) { }

  /* ---------- کمکی‌ها ---------- */
  var FA = "۰۱۲۳۴۵۶۷۸۹";
  function fa(n) { var s = String(n), o = ""; for (var i = 0; i < s.length; i++) { var c = s.charAt(i); var d = FA.indexOf(c); o += d >= 0 ? "۰۱۲۳۴۵۶۷۸۹".charAt(d) : c; } return o; }
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function rpc(fn, args) { try { return window.__ghRpc ? window.__ghRpc(fn, args || []) : null; } catch (e) { return null; } }
  function snap(v) { var s = WC.cfg.step || 1; return clamp(Math.round(v / s) * s, 0, 100); }

  /* ---------- صدا ---------- */
  var actx = null;
  function tick(freq) {
    if (!WC.cfg.tick) return;
    try {
      if (!actx) actx = new (window.AudioContext || window.webkitAudioContext)();
      var o = actx.createOscillator(), g = actx.createGain();
      o.type = "sine"; o.frequency.value = freq;
      g.gain.value = 0.0001;
      o.connect(g); g.connect(actx.destination);
      var t = actx.currentTime;
      g.gain.exponentialRampToValueAtTime(0.045, t + 0.006);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.07);
      o.start(t); o.stop(t + 0.09);
    } catch (e) { }
  }

/* نامِ دیوایسِ پخشِ پیش‌فرض؛ اگر بلند بود فقط تیکهٔ اول می‌آید تا روی چیزِ
     دیگری نیفتد («Speakers (Realtek(R) Audio)» ⇒ «Speakers») */
  var devName = "";
  function shortName(s) {
    s = String(s || "").replace(/\s+/g, " ").trim();
    if (!s) return "";
    var head = s.split(" (")[0].split(" - ")[0].trim();
    if (head && head.length <= 18) return head;
    if (s.length <= 18) return s;
    return s.slice(0, 16).replace(/[\s(\-]+$/, "") + "…";
  }
  function pullDevice() {
    var r = rpc("audio.device", []);
    var n = (typeof r === "string" && r) ? r : "";
    if (n && n !== devName) { devName = n; paintChrome(); }
  }

  function paintChrome() {
    var cls = (WC.cfg.theme === "dark" ? "" : WC.cfg.theme);
    if (muted) cls += " muted";

    document.body.className = cls.trim();
    var a = WC.acc();
    var root = document.documentElement.style;
    root.setProperty("--acc", "rgb(" + a + ")");
    root.setProperty("--acc-rgb", a);
    var WA = [0, .10, .18, .28][Math.max(0, Math.min(3, WC.cfg.wash | 0))];
    root.setProperty("--wash-a", "" + WA);
    root.setProperty("--acc-glow", "rgba(" + a + ",.45)");
    root.setProperty("--acc-wash", "rgba(" + a + ",.16)");
    root.setProperty("--rad", WC.cfg.rad + "px");
    /* فریمِ دورِ کارت: ۰ خاموش · ۱ نازک · ۲ متوسط · ۳ پررنگ */
    var FW = [0, 1.2, 1.6, 2.6], FA = [0, 0.55, 0.9, 1];
    var fi = Math.max(0, Math.min(3, WC.cfg.frame | 0));
    root.setProperty("--frame-w", FW[fi] + "px");
    root.setProperty("--frame-a", "" + FA[fi]);
    valEl.textContent = muted ? "بی‌صدا" : fa(val) + "٪";
    ttlEl.textContent = shortName(devName) || "موج صدا";
    if (muIn && muIn.checked !== !!muted) muIn.checked = !!muted;
    try { ttlEl.title = devName || "موج صدا"; } catch (e) { }
  }

  /* ---------- رسم ---------- */
  function resize() {
    dpr = window.devicePixelRatio || 1;
    cv.style.width = W + "px"; cv.style.height = H + "px";
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function draw(ts) {
    var t = ts || 0;
    var n = clamp(WC.cfg.bars, 8, 64);
    var gap = n > 34 ? 1.6 : 2.4;
    var bw = (W - 2 - gap * (n - 1)) / n;
    if (bw < 1.2) { bw = 1.2; gap = Math.max(0.8, (W - 2 - bw * n) / (n - 1)); }
    var p = val / 100;                       /* پرشدگی از راست */
    var TOP = 2;                             /* ستون‌ها تمامِ ارتفاع؛ عدد در هدر است */
    var H0 = H - TOP - 1;
    var rad = Math.min(bw / 2, 2.4);
    var acc = WC.acc();
    var light = WC.cfg.theme === "light";
    var dim = light ? "rgba(70,62,50,.30)" : "rgba(255,255,255,.22)";

    ctx.clearRect(0, 0, W, H);

    for (var i = 0; i < n; i++) {
      /* u = 0 در لبهٔ چپ، 1 در لبهٔ راست (پرشدگیِ چپ‌به‌راست؛ صفر در چپ) */
      var u = n === 1 ? 1 : i / (n - 1);
      var d = u - p;
      var env = Math.exp(-(d * d) / 0.085);          /* قلهٔ نرم دورِ دسته */
      var base = 0.17;
      var h = H0 * (base + 0.83 * env);
      if (!reduce) {
        var rip = Math.sin(t * 0.0017 - u * 7.2) * H0 * 0.055 * Math.exp(-Math.abs(d) * 1.7);
        h += (muted ? rip * 0.35 : rip);
      }
      h = Math.max(3, Math.min(H0, h));
      var x = 1 + i * (bw + gap);
      var y = TOP + (H0 - h) / 2;
      var on = u <= p + 0.0001 && !muted;
      ctx.beginPath();
      var r = Math.min(rad, h / 2, bw / 2);
      ctx.moveTo(x + r, y);
      ctx.arcTo(x + bw, y, x + bw, y + h, r);
      ctx.arcTo(x + bw, y + h, x, y + h, r);
      ctx.arcTo(x, y + h, x, y, r);
      ctx.arcTo(x, y, x + bw, y, r);
      ctx.closePath();
      if (on) {
        var grad = ctx.createLinearGradient(0, y, 0, y + h);
        grad.addColorStop(0, "rgb(" + acc + ")");
        grad.addColorStop(1, "rgba(" + acc + ",.55)");
        ctx.fillStyle = grad;
        if (Math.abs(d) < 0.06) { ctx.shadowColor = "rgba(" + acc + ",.75)"; ctx.shadowBlur = 9; }
        ctx.fill();
        ctx.shadowBlur = 0;
      } else {
        ctx.fillStyle = muted ? (light ? "rgba(120,60,60,.28)" : "rgba(224,122,122,.30)") : dim;
        ctx.fill();
      }
    }

    /* هالهٔ دسته */
    var px = 1 + (n - 1) * (bw + gap) * p + bw / 2;
    var g2 = ctx.createLinearGradient(px - 14, 0, px + 14, 0);
    g2.addColorStop(0, "rgba(" + acc + ",0)");
    g2.addColorStop(0.5, muted ? "rgba(224,122,122,.20)" : "rgba(" + acc + ",.26)");
    g2.addColorStop(1, "rgba(" + acc + ",0)");
    ctx.fillStyle = g2;
    ctx.fillRect(px - 14, TOP, 28, H - TOP);

  }

  var raf = 0, lastFrame = 0;
  /* قاب‌بندی روی ~۳۰fps: موج آرام است و ۶۰fps فقط یک هسته را گرم می‌کرد
     (اندازه‌گیری: کشیدنِ هر قاب ~0.8ms × ۶۰ در ثانیه). */
  function loop(ts) {
    if (!lastFrame || ts - lastFrame >= 32) { lastFrame = ts; draw(ts); }
    raf = requestAnimationFrame(loop);
  }
  function start() { if (!raf) raf = requestAnimationFrame(loop); }
  function stop() { if (raf) { cancelAnimationFrame(raf); raf = 0; } }

  /* ---------- تعامل ---------- */
  function fromEvent(ev) {
    var r = cv.getBoundingClientRect();
    var x = (ev.clientX - r.left) / r.width;       /* 0 = چپ، 1 = راست */
    return snap(clamp(x, 0, 1) * 100);
  }
  function send(force) {
    var now = Date.now();
    if (!force && now - sentAt < 55) return;
    if (sentVal === val && !force) return;
    sentAt = now; sentVal = val;
    rpc("audio.volume.set", [val]);
  }
  function local(v) {
    v = clamp(v, 0, 100);
    var before = val;
    val = v;
    lastLocal = Date.now();
    if (muted) { muted = false; rpc("audio.mute.set", [false]); }
    paintChrome();
    draw();
    if (v !== before) tick(620 + v * 7);
    send(false);
  }

  var dragging = false;
  cv.addEventListener("pointerdown", function (ev) {
    dragging = true; live = false;
    try { cv.setPointerCapture(ev.pointerId); } catch (e) { }
    local(fromEvent(ev));
    ev.preventDefault();
  });
  cv.addEventListener("pointermove", function (ev) { if (dragging) { local(fromEvent(ev)); ev.preventDefault(); } });
  function endDrag(ev) { if (!dragging) return; dragging = false; send(true); lastLocal = Date.now(); }
  cv.addEventListener("pointerup", endDrag);
  cv.addEventListener("pointercancel", endDrag);
  cv.addEventListener("wheel", function (ev) {
    ev.preventDefault();
    var s = (WC.cfg.step || 1) * 2;
    local(val + (ev.deltaY < 0 ? s : -s));
  }, { passive: false });

  if (muIn) muIn.addEventListener("change", function () {
    muted = muIn.checked;
    rpc("audio.mute.set", [muted]);
    lastLocal = Date.now();
    paintChrome(); draw();
  });

  document.addEventListener("keydown", function (ev) {
    var s = WC.cfg.step || 1, k = ev.key;
    if (k === "ArrowRight") { local(val + s); ev.preventDefault(); }
    else if (k === "ArrowLeft") { local(val - s); ev.preventDefault(); }
    else if (k === "ArrowUp") { local(val + s); ev.preventDefault(); }
    else if (k === "ArrowDown") { local(val - s); ev.preventDefault(); }
    else if (k === "PageUp") { local(val + 10); ev.preventDefault(); }
    else if (k === "PageDown") { local(val - 10); ev.preventDefault(); }
    else if (k === "Home") { local(0); ev.preventDefault(); }
    else if (k === "End") { local(100); ev.preventDefault(); }
    else if (k === "m" || k === "M") { muteBtn.click(); ev.preventDefault(); }
  });

  /* ---------- هم‌گام‌سازی با ویندوز ---------- */
  function pull() {
    if (Date.now() - lastLocal < 900) return;      /* چیزِ کهنه روی درگ ننویسد */
    var r = rpc("audio.volume.get", []);
    if (r && typeof r === "object" && r.v !== null && r.v !== undefined) {
      document.body.classList.remove("err");
      var nv = clamp(parseInt(r.v, 10) || 0, 0, 100);
      var nm = !!r.mute;
      if (nv !== val || nm !== muted) { val = nv; muted = nm; paintChrome(); draw(); }
    } else {
      document.body.classList.add("err");
      var e = document.getElementById("err");
      if (e) e.textContent = (r && r.err) ? String(r.err).slice(0, 40) : "صدای ویندوز در دسترس نیست";
    }
  }

  /* ---------- تنظیمات زنده ---------- */
  function applyCfg() {
    WC.load();
    var k = WC.key();
    if (k !== lastKey) { lastKey = k; paintChrome(); resize(); draw(); }
  }

  /* ---------- اعلامِ جعبه به میزبان ---------- */
  window.__ghSizeBox = function () { return { w: 268, h: 96 }; };
  window.__ghVisualBox = function () {
    var b = document.getElementById("card").getBoundingClientRect();
    return { left: b.left, top: b.top, right: b.right, bottom: b.bottom };
  };

  document.addEventListener("visibilitychange", function () { if (document.hidden) stop(); else start(); });
  window.addEventListener("resize", function () { resize(); draw(); });

  /* ---------- راه‌اندازی ---------- */
  applyCfg();
  resize();
  paintChrome();
  start();
  pull();
  pullDevice();
  setInterval(pull, 1200);
  setInterval(pullDevice, 10000);
  setInterval(applyCfg, 1000);
})();
