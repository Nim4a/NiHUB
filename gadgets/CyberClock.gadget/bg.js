/* ── پس‌زمینهٔ سایبرپانکِ «کهنه و خراب» ─────────────────────────────────────
   هستهٔ افکت از کامپوننتِ DitherGradient در componentry.dev گرفته و دستی به
   جاوااسکریپتِ ساده پورت شده است (میرورِ آفلاین:
   Z:/hermes/design/componentry/registry/dither-gradient.json — ماتریسِ Bayer
   ۴×۴ + smoothstep + نویزِ پیکسلی).

   ⚠ کارایی: نسخهٔ اول هر فریم کلِ بوم را پیکسل‌به‌پیکسل می‌ساخت (≈۱۵.۵ms برای
   ۲۹۷×۱۶۶) — روی این سیستم برای یک گجتِ رومیزی سنگین است. حالا الگو **یک‌بار**
   پخته می‌شود (دو نسخه با نویزِ متفاوت) و هر فریم فقط دو بلیت + یک جابه‌جاییِ
   آرام انجام می‌شود: هزینهٔ هر فریم زیر یک میلی‌ثانیه. گرین، خش، وینیت و گریدِ
   سه‌بعدی باقی می‌مانند. */
(function (w) {
  "use strict";

  var BAYER = [[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]];
  var FPS = 10, FRAME = 1000 / FPS, PAD = 10;      /* PAD = فضای جابه‌جاییِ آرام */

  /* هم #rrggbb و هم rgb()/rgba() را می‌فهمد. (نسخهٔ قبل فقط هکس می‌خواند و
     پالت رنگ‌ها را «rgb(...)» می‌دهد ⇒ همه صفر می‌شد و پس‌زمینه فقط سیاهِ
     نویزی بود؛ یعنی «رنگ پس‌زمینه تغییر نمی‌کند».) */
  function hex2rgb(h) {
    var s = String(h == null ? "" : h).trim();
    var m = s.match(/rgba?\(\s*([0-9.]+)\s*,\s*([0-9.]+)\s*,\s*([0-9.]+)/i);
    if (m) return { r: +m[1], g: +m[2], b: +m[3] };
    var x = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(s);
    if (!x) return { r: 0, g: 0, b: 0 };
    return { r: parseInt(x[1], 16), g: parseInt(x[2], 16), b: parseInt(x[3], 16) };
  }
  function mix(a, b, t) { return a + (b - a) * t; }
  function smoothstep(t) { return t * t * (3 - 2 * t); }
  function clamp01(v) { return v < 0 ? 0 : (v > 1 ? 1 : v); }
  function reduced() {
    try { return w.matchMedia && w.matchMedia("(prefers-reduced-motion: reduce)").matches; }
    catch (e) { return false; }
  }

  var Bg = {
    canvas: null, ctx: null, tex: [null, null], t: 0,
    w: 0, h: 0, running: false, raf: 0, last: 0, level: 2, dead: false, phase: 0,
    from: "#05050c", mid: "#12203a", to: "#1d3f66",
    intensity: 0.42, angle: 38, speed: 0.55,

    init: function (canvas) {
      this.canvas = canvas;
      if (!canvas) return;
      this.ctx = canvas.getContext("2d");
      this.resize();
      var self = this;
      w.addEventListener("resize", function () { self.resize(); });
      w.addEventListener("pointermove", function (e) { self.aim(e); });
      w.addEventListener("pointerleave", function () { self.aim(null); });
      document.addEventListener("visibilitychange", function () {
        if (document.hidden) self.stop(); else if (self.level >= 2) self.start();
      });
      this.setMode(this.level);
    },

    resize: function () {
      if (!this.canvas) return;
      var r = this.canvas.getBoundingClientRect();
      var dpr = w.devicePixelRatio || 1;
      this.w = Math.max(1, Math.round(r.width * dpr));
      this.h = Math.max(1, Math.round(r.height * dpr));
      this.canvas.width = this.w;
      this.canvas.height = this.h;
      this.bake();
    },

    setColors: function (palette) {
      this.from = palette.ditherFrom; this.mid = palette.ditherMid; this.to = palette.ditherTo;
      this.bake();
    },

    setMode: function (lvl) {          /* ۰=خاموش، ۱=کم (ثابت)، ۲=پر (جابه‌جاییِ آرام) */
      this.level = lvl;
      this.intensity = lvl >= 2 ? 0.42 : 0.18;
      if (lvl >= 2 && !reduced()) { this.dead = false; this.start(); }
      else { this.dead = true; this.stop(); this.draw(this.t); }
    },

    /* الگو یک‌بار پخته می‌شود: گرادیانِ مورب + ماتریسِ Bayer + نویزِ پیکسلی */
    bake: function () {
      if (!this.w || !this.h) return;
      var a = hex2rgb(this.from), b = hex2rgb(this.mid), c = hex2rgb(this.to);
      var rad = this.angle * Math.PI / 180, cos = Math.cos(rad), sin = Math.sin(rad);
      var TW = this.w + PAD, TH = this.h + PAD, k, inten = this.intensity;
      for (k = 0; k < 2; k++) {
        var cv = document.createElement("canvas");
        cv.width = TW; cv.height = TH;
        var cx = cv.getContext("2d");
        var img = cx.createImageData(TW, TH), d = img.data;
        for (var y = 0; y < TH; y++) {
          var ny = y / TH;
          for (var x = 0; x < TW; x++) {
            var gp = clamp01((x / TW * cos + ny * sin) * 0.8 + 0.1);
            var r, g, bl;
            if (gp < 0.5) { var t1 = smoothstep(gp * 2); r = mix(a.r, b.r, t1); g = mix(a.g, b.g, t1); bl = mix(a.b, b.b, t1); }
            else { var t2 = smoothstep((gp - 0.5) * 2); r = mix(b.r, c.r, t2); g = mix(b.g, c.g, t2); bl = mix(b.b, c.b, t2); }
            var th = (BAYER[y % 4][x % 4] / 16 - 0.5) * inten * 180;
            var nz = (Math.random() - 0.5) * inten * 90;
            var i = (y * TW + x) * 4;
            d[i] = Math.max(0, Math.min(255, r + th + nz));
            d[i + 1] = Math.max(0, Math.min(255, g + th + nz));
            d[i + 2] = Math.max(0, Math.min(255, bl + th + nz));
            d[i + 3] = 255;
          }
        }
        cx.putImageData(img, 0, 0);
        this.tex[k] = cv;
      }
      this.draw(this.t);
    },

    /* هر فریم: دو بلیت + جابه‌جاییِ آرام (هزینهٔ ناچیز) */
    draw: function (t) {
      var ctx = this.ctx;
      if (!ctx || !this.tex[0]) return;
      var ph = t * 0.00013;
      var ox = Math.round(PAD / 2 + Math.sin(ph) * (PAD / 2));
      var oy = Math.round(PAD / 2 + Math.cos(ph * 0.7) * (PAD / 2));
      ctx.clearRect(0, 0, this.w, this.h);
      ctx.drawImage(this.tex[0], -ox, -oy);
      /* نسخهٔ دوم هر چند فریم روی اولی می‌آید = سوسوی گرینِ صفحهٔ خراب */
      if (this.level >= 1 && (Math.floor(t / 420) % 2)) ctx.drawImage(this.tex[1], -ox, -oy);
    },

    start: function () {
      if (this.running || !this.ctx) return;
      if (reduced()) { this.dead = true; this.draw(0); return; }
      this.running = true;
      var self = this;
      var loop = function (now) {
        if (!self.running) return;
        if (!self.last || now - self.last >= FRAME) { self.last = now; self.t = now; self.draw(now); }
        self.raf = w.requestAnimationFrame(loop);
      };
      this.raf = w.requestAnimationFrame(loop);
    },
    stop: function () { this.running = false; if (this.raf) w.cancelAnimationFrame(this.raf); this.raf = 0; },

    /* تیلتِ سه‌بعدیِ ملایم با حرکت موس (≈۳ درجه) */
    setTilt: function (on) {
      this.tiltOn = !!on;
      var el = document.getElementById("frame");
      if (!on && el) { el.style.transform = ""; el.style.boxShadow = ""; this._cx = this._cy = 0; }
    },
    aim: function (e) {
      if (!this.tiltOn) return;
      var card = document.getElementById("frame");
      if (!card) return;
      if (!e) { this.tx = 0; this.ty = 0; }
      else {
        var r = card.getBoundingClientRect();
        this.tx = ((e.clientX - r.left) / r.width - 0.5) * 2;
        this.ty = ((e.clientY - r.top) / r.height - 0.5) * 2;
      }
      this.animateTilt();
    },
    animateTilt: function () {
      if (this._tiltBusy) return;
      var self = this, card = document.getElementById("frame");
      this._tiltBusy = true;
      var step = function () {
        var cx = self._cx || 0, cy = self._cy || 0;
        cx += ((self.tx || 0) - cx) * 0.12;
        cy += ((self.ty || 0) - cy) * 0.12;
        self._cx = cx; self._cy = cy;
        if (card) {
          /* کلِ کارت (پس‌زمینه + متن) با هم می‌چرخد تا مثل «کج‌شدنِ تصادفی» نباشد؛
             سایه هم برعکسِ تیلت جابه‌جا می‌شود که عمق را چشم ببیند. */
          card.style.transform = "rotateY(" + (cx * 3.6).toFixed(2) + "deg) rotateX(" +
            (-cy * 2.8).toFixed(2) + "deg)";
          card.style.boxShadow = "inset 0 0 0 1px var(--edge), " +
            (-cx * 9).toFixed(1) + "px " + (10 - cy * 4).toFixed(1) + "px " +
            (cx < 0 ? 26 : 20) + "px rgba(0,0,0,.55)";
        }
        if (Math.abs(cx - (self.tx || 0)) > 0.004 || Math.abs(cy - (self.ty || 0)) > 0.004) {
          w.requestAnimationFrame(step);
        } else { self._tiltBusy = false; }
      };
      w.requestAnimationFrame(step);
    }
  };

  w.GrungeBg = Bg;
})(window);
