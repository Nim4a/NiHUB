// SoundDeck gadget logic.
// ES3-compatible on purpose: the Sidebar host is a legacy IE document
// (no Array.prototype.forEach on NodeLists, no JSON, no addEventListener).

var S = null;              // System object
/* در صفحهٔ فلای‌اوت init() اجرا نمی‌شود؛ اگر S همین‌جا مقدار نگیرد،
   findHelper/run بی‌صدا بی‌اثر می‌شوند (کلیک «تعویض دستگاه» کاری نمی‌کرد). */
try { if (!S && typeof System != "undefined" && System) S = System; } catch (e) { }
var state = null;          // parsed helper state
var helper = "";           // resolved path to SoundDeck.exe
var timer = null;
var polling = 2000;
var step = 5;
var nameW = 168;   /* عرض واقعی نام؛ در applySkin محاسبه می‌شود */

// settings cache
var cfg = {
  theme: "dark",     // dark | midnight | black | light | glass
  size: "normal",    // compact | normal | tall
  radius: 16,        // 0 | 8 | 16 | 24
  accent: "sky",     // white sky cyan blue indigo violet pink rose amber lime emerald
  step: 5,           // wheel volume step
  showMic: "1",      // show microphone button
  restore: "1"       // restore per-device volume when switching
};

// geometry of the current size preset
var DIM = {
  compact: { w: 248, h: 92,  pad: 12, topH: 42, botTop: 60, barW: 172, pctW: 40, nameW: 128 },
  normal:  { w: 312, h: 108, pad: 14, topH: 46, botTop: 70, barW: 232, pctW: 42, nameW: 168 },
  tall:    { w: 376, h: 128, pad: 16, topH: 54, botTop: 86, barW: 292, pctW: 46, nameW: 210 }
};

var KIND_ICON = { phone: "phone", speaker: "speaker", hdmi: "hdmi", usb: "usb", bt: "bt", unknown: "unknown" };

// ---------------------------------------------------------------- helpers

function $(id) { return document.getElementById(id); }

function run(args) {
  try { S.Shell.execute(helper, args); return true; } catch (e) { return false; }
}

function tmpPath() {
  try { return S.Shell.ExpandEnvironmentStrings("%TEMP%"); } catch (e) { return ""; }
}

function stateFile() {
  return tmpPath() + "\\sounddeck_state.txt";
}

// The helper is installed per-user; fall back through the known locations so the
// gadget also works before setup finishes.
function findHelper() {
  var cand = [
    "%LOCALAPPDATA%\\SoundDeck\\SoundDeck.exe",
    "%LOCALAPPDATA%\\AudioSwitch\\AudioSwitch.exe",
    "%ProgramFiles%\\SoundDeck\\SoundDeck.exe"
  ];
  for (var i = 0; i < cand.length; i++) {
    try {
      var p = S.Shell.ExpandEnvironmentStrings(cand[i]);
      var fso = new ActiveXObject("Scripting.FileSystemObject");
      if (fso.FileExists(p)) return p;
    } catch (e) { }
  }
  return "";
}

// ---------------------------------------------------------------- parsing

function readState() {
  var fso = new ActiveXObject("Scripting.FileSystemObject");
  var p = stateFile();
  if (!fso.FileExists(p)) return null;
  var body = "";
  try {
    var f = fso.OpenTextFile(p, 1, false, -1);   // -1 => unicode
    body = f.ReadAll();
    f.Close();
  } catch (e) { return null; }

  var out = { devices: [], def: 0, vol: -1, mute: 0, micVol: -1, micMute: 0, micName: "", error: "" };
  if (!body) return out;

  // Defensive BOM strip. FSO normally removes the UTF-16 mark for us, but if a
  // stray mark ever survives, the FIRST device line would be silently dropped —
  // which is exactly how this gadget family broke before. Strip any leading
  // whitespace / BOM-ish characters instead of trusting a single check.
  while (body.length > 0) {
    var c0 = body.charCodeAt(0);
    if (c0 === 0xFEFF || c0 === 0xFFFE || c0 === 0x0009 || c0 === 0x000A ||
        c0 === 0x000D || c0 === 0x0020 || c0 < 0x0020) {
      body = body.substring(1);
    } else { break; }
  }

  var lines = body.split("\n");
  for (var i = 0; i < lines.length; i++) {
    var ln = lines[i];
    if (!ln) continue;
    ln = ln.replace(/[\r\n]/g, "");
    if (ln.indexOf("ERROR|") === 0) { out.error = ln.substring(6); continue; }
    var p2 = ln.split("|");
    if (p2[0] === "D" && p2.length >= 7) {
      out.devices.push({
        idx: parseInt(p2[1], 10),
        name: p2[2],
        kind: KIND_ICON[p2[3]] ? p2[3] : "unknown",
        vol: parseInt(p2[4], 10),
        mute: parseInt(p2[5], 10),
        pinned: p2[6] === "1"
      });
    } else if (p2[0] === "X") {
      if (p2[1] === "DEFAULT") out.def = parseInt(p2[2], 10) || 0;
      else if (p2[1] === "VOLUME") { out.vol = parseInt(p2[2], 10); out.mute = parseInt(p2[3], 10) || 0; }
      else if (p2[1] === "MIC") {
        out.micVol = parseInt(p2[2], 10);
        out.micMute = parseInt(p2[3], 10) || 0;
        out.micName = p2.length > 4 ? p2[4] : "";
      }
    }
  }
  return out;
}

// ---------------------------------------------------------------- settings

function loadSettings() {
  var g = null;
  try { g = System.Gadget.Settings; } catch (e) { return; }
  try {
    cfg.theme    = g.readString("theme",    cfg.theme);
    cfg.size     = g.readString("size",     cfg.size);
    cfg.radius   = parseInt(g.readString("radius", cfg.radius), 10);
    cfg.accent   = g.readString("accent",   cfg.accent);
    cfg.step     = parseInt(g.readString("step", cfg.step), 10);
    cfg.showMic  = g.readString("showMic",  cfg.showMic);
    cfg.restore  = g.readString("restore",  cfg.restore);
  } catch (e) { }
  if (!DIM[cfg.size]) cfg.size = "normal";
  if (cfg.step < 1 || cfg.step > 25) cfg.step = 5;
}

function saveSettings() {
  var g = null;
  try { g = System.Gadget.Settings; } catch (e) { return; }
  try {
    g.writeString("theme", cfg.theme);
    g.writeString("size", cfg.size);
    g.writeString("radius", "" + cfg.radius);
    g.writeString("accent", cfg.accent);
    g.writeString("step", "" + cfg.step);
    g.writeString("showMic", cfg.showMic);
    g.writeString("restore", cfg.restore);
  } catch (e) { }
}

// ---------------------------------------------------------------- skin

function applySkin() {
  var d = DIM[cfg.size];
  /* ── کارتِ تم + لایهٔ بافت روی آن ─────────────────────────────────────
     تم‌های grain/grainblack کارتِ خودشان را از PNGِ تمِ «black» می‌گیرند
     (پس گوشه‌های گرد و گرادیانِ کارت سرِ جایشان است) و بافت فقط یک لایهٔ
     رویی است — همان «ترکیبِ اولیه». هیچ‌وقت جای PNG را نمی‌گیرد. */
  var base = (cfg.theme === "grain" || cfg.theme === "grainblack") ? "black" : cfg.theme;
  var bg = "images/bg_" + base + "_" + cfg.size + "_" + cfg.radius + ".png";

  document.documentElement.style.width = d.w + "px";
  document.documentElement.style.height = d.h + "px";
  document.body.style.width = d.w + "px";
  document.body.style.height = d.h + "px";
  document.body.style.backgroundImage = "url(" + bg + ")";
  document.body.style.backgroundRepeat = "no-repeat";
  document.body.style.backgroundColor = "";
  document.body.style.boxShadow = "";

  /* لایهٔ بافت */
  var gl = document.getElementById("grain");
  if (!gl) {
    gl = document.createElement("div");
    gl.id = "grain";
    document.body.insertBefore(gl, document.body.firstChild);
  }
  var on = (cfg.theme === "grain" || cfg.theme === "grainblack");
  var blk = (cfg.theme === "grainblack");
  gl.style.cssText = "position:absolute;left:0;top:0;right:0;bottom:0;pointer-events:none;z-index:0;" +
    "border-radius:" + (cfg.radius | 0) + "px;" +
    "background:url(images/pattern.png) " + (blk ? "14px 6px" : "6px 3px") + " / " + (blk ? "640px auto" : "480px auto") + " repeat;" +
    "opacity:" + (on ? (blk ? "0.92" : "0.6") : "0") + ";";

  /* پنجرهٔ هاب باید هم‌اندازهٔ همین پریست شود، وگرنه حاشیهٔ خالی/برش می‌ماند */
  try {
    var dpr0 = window.devicePixelRatio || 1;
    if (window.__ghRpc) {
      window.__ghRpc("win.size", [Math.round(d.w * dpr0), Math.round(d.h * dpr0)]);
    }
  } catch (e) {}

  var isLight = (cfg.theme === "light");
  document.body.className = isLight ? "light" : "";

  var root = $("root");
  root.style.width = d.w + "px";
  root.style.height = d.h + "px";

  var top = $("top");
  top.style.left = d.pad + "px";
  top.style.top = Math.round(d.pad * 0.85) + "px";
  top.style.width = (d.w - d.pad * 2) + "px";
  top.style.height = d.topH + "px";

  var iconW = Math.round(d.topH * 0.91);
  var wrap = $("devIconWrap");
  wrap.style.width = iconW + "px";
  wrap.style.height = iconW + "px";
  var ic = $("devIcon");
  ic.style.width = iconW + "px";
  ic.style.height = iconW + "px";

  var b = Math.round(iconW * 0.76);
  var mic = $("micBtn"), mute = $("muteBtn");
  mic.style.width = b + "px"; mic.style.height = b + "px";
  mute.style.width = b + "px"; mute.style.height = b + "px";
  var rowRight = d.pad * 2;
  mute.style.left = (d.w - rowRight - b) + "px";
  mic.style.left = (d.w - rowRight - b * 2 - 6) + "px";

  /* عرض نام باید از فضای واقعی تا آیکون میکروفن بیاید، نه عدد ثابتِ
     DIM: با nameW=168 نام تا 234px می‌رفت و میکروفن از 228px شروع
     می‌شد؛ یعنی ۶px متن زیر دکمه می‌رفت و در نام‌های بلند بریده/تنگ
     دیده می‌شد. حالا با فاصلهٔ ۶px از لبهٔ میکروفن محاسبه می‌شود. */
  /* مختصات #names و #micBtn هر دو نسبت به #top هستند (که خودش در pad
     شروع می‌شود)، پس pad دوباره کم نمی‌شود؛ کم‌کردنش ۱۴px از عرض نام
     می‌خورد و «Headphones (XY-P15W)» بریده می‌شد. */
  var micLeft = (d.w - rowRight - b * 2 - 6);
  if (cfg.showMic !== "1") micLeft = (d.w - rowRight - b);
  nameW = micLeft - (iconW + 10) - 6;
  if (nameW < 40) nameW = 40;
  var names = $("names");
  names.style.left = (iconW + 10) + "px";
  names.style.width = nameW + "px";
  $("devName").style.width = nameW + "px";
  $("devSub").style.width = nameW + "px";
  mic.style.top = Math.round((d.topH - b) / 2) + "px";
  mute.style.top = Math.round((d.topH - b) / 2) + "px";
  mic.style.display = (cfg.showMic === "1") ? "block" : "none";

  var bot = $("bottom");
  bot.style.left = d.pad + "px";
  bot.style.top = d.botTop + "px";
  bot.style.width = (d.w - d.pad * 2) + "px";

  var bar = $("bar");
  bar.style.width = d.barW + "px";
  bar.style.top = Math.round((22 - 9) / 2) + "px";
  var fill = $("barFill");
  fill.style.width = "0px";
  var knob = $("knob");
  if (knob) {
    knob.style.width = "18px";
    knob.style.height = "18px";
    knob.style.backgroundImage = "url(images/knob_" + cfg.accent + ".png)";
  }
  fill.style.backgroundImage = "url(images/fill_" + cfg.accent + ".png)";

  var pct = $("pct");
  pct.style.left = (d.barW + 10) + "px";
  pct.style.width = d.pctW + "px";
}

// ---------------------------------------------------------------- render

function curDevice() {
  if (!state || !state.devices.length) return null;
  for (var i = 0; i < state.devices.length; i++)
    if (state.devices[i].idx === state.def) return state.devices[i];
  return state.devices[0];
}

function shorten(s, max) {
  if (s.length <= max) return s;
  return s.substring(0, max - 1) + "…";
}

/* نوارِ صدا باید در هر شرایطی فوری به‌روز شود. قبلاً این بلوک وسطِ render بود و
   هر returnِ زودهنگام (هِلپر پیدا نشد / خطای وضعیت / دستگاه نامعلوم) نوار را
   یخ می‌کرد: کاربر اسکرول می‌کرد و نوار تا ثانیه‌ها تکانی نمی‌خورد. */
function paintVolume(vol) {
  var d = DIM[cfg.size];
  if (!(vol >= 0)) vol = lastShown || 0;
  if (vol > 100) vol = 100;
  lastShown = vol;
  var fill = $("barFill");
  if (fill) {
    fill.style.width = Math.round(d.barW * vol / 100) + "px";
  }
  var knob = $("knob");
  if (knob) {
    /* تصویر knob ۱۸×۱۸ است؛ جعبه ۱۴px بود و ۴px از راست/پایین
       دایره را می‌برید. مرکز روی انتهای پرشدگی = منهای نصف عرض. */
    var kx = Math.round(d.barW * vol / 100) - 9;
    if (kx < -9) kx = -9;
    if (kx > d.barW - 9) kx = d.barW - 9;
    knob.style.left = kx + "px";
  }
  var pc = $("pct");
  if (pc) pc.innerHTML = vol + "%";
}

function render() {
  paintVolume((state && state.vol != null) ? (state.vol < 0 ? 0 : state.vol) : lastShown);
  var name = $("devName"), sub = $("devSub"), ic = $("devIcon");
  var mute = $("muteBtn"), mic = $("micBtn");
  var d = DIM[cfg.size];

  if (!helper) {
    name.innerHTML = "SoundDeck";
    sub.innerHTML = "helper not found";
    return;
  }
  if (state && state.error) {
    name.innerHTML = "Error";
    sub.innerHTML = shorten(state.error, Math.floor(nameW / 5.6));
    return;
  }
  var dev = curDevice();
  if (!dev) {
    name.innerHTML = "No device";
    sub.innerHTML = "plug in an output";
    ic.src = "images/ic_unknown.png";
    return;
  }

  var vol = dev.vol < 0 ? 0 : dev.vol;
  /* سه‌نقطه را مرورگر بگذارد (text-overflow)، نه تخمینِ تعدادِ کاراکتر:
     تخمینِ ۶٫۴px با فونتِ ۱۵pxِ بولد کم می‌آمد و نام زیر دکمهٔ میکروفن می‌رفت. */
  name.textContent = dev.name;
  name.title = dev.name;
  var count = state.devices.length;
  sub.innerHTML = dev.pinned ? "pinned · " + count + " device" + (count > 1 ? "s" : "")
                             : count + " device" + (count > 1 ? "s" : "") + " · click to switch";
  ic.src = "images/ic_" + dev.kind + ".png";


  var volIcon = "a_volhi_";
  if (dev.mute) volIcon = "a_mute_";
  else if (vol < 45) volIcon = "a_vollow_";
  mute.src = "images/" + volIcon + cfg.accent + ".png";
  mute.className = "btn" + (dev.mute ? " btnPressed" : "");

  mic.src = "images/" + (state.micMute ? "a_micmute_" : "a_mic_") + cfg.accent + ".png";
  mic.className = "btn" + (state.micMute ? " btnPressed" : "");
  mic.title = state.micName ? "Mute microphone — " + state.micName : "Microphone";
}

// ---------------------------------------------------------------- polling

/* هر تغییری در تنظیمات (تم/سایز/گردی/رنگ) باید زنده روی ویجت بنشیند؛
   قبلاً فقط با بسته‌شدنِ دیالوگ اعمال می‌شد و کاربر فکر می‌کرد «کار نمی‌کند». */
var lastSkinKey = "";
function skinKey() {
  return cfg.theme + "|" + cfg.size + "|" + cfg.radius + "|" + cfg.accent + "|" + cfg.showMic;
}
function poll() {
  try {
    loadSettings();
    var k = skinKey();
    if (k !== lastSkinKey) { lastSkinKey = k; applySkin(); }
  } catch (e) {}
  readStateInto();
  render();
  diagState();
}

function readStateInto() {
  var s = readState();
  if (!s) return;
  /* فایلِ وضعیت هِلپر همیشه کمی عقب است؛ اگر همین الان خودمان صدا را عوض
     کرده‌ایم، مقدارِ کهنه را برنگردان (نوار عقب‌نشینی می‌کرد). */
  if ((new Date()).getTime() < localLockUntil && state && state.vol != null) s.vol = state.vol;
  state = s;
}

function startTimer() {
  if (timer) { clearInterval(timer); timer = null; }
  timer = setInterval(poll, polling);
}

// The helper's resident "watch" mode is what keeps the state file fresh; if it
// is not running (first launch, logon order) we start it once here.
function ensureWatcher() {
  try {
    S.Shell.execute(helper, "watch");
  } catch (e) { }
}

// ---------------------------------------------------------------- actions

function switchTo(idx) {
  run("set " + idx + " " + (cfg.restore === "1" ? "1" : "0"));
  setTimeout(poll, 120);
}

function nextDevice() {
  if (!state || state.devices.length < 2) { openFlyout(); return; }
  var i = 0;
  for (var k = 0; k < state.devices.length; k++) if (state.devices[k].idx === state.def) i = k;
  var nxt = state.devices[(i + 1) % state.devices.length];
  switchTo(nxt.idx);
}

function openFlyout() {
  try {
    /* ارتفاع پنل باید به تعداد دستگاه‌ها بخورد؛ با ارتفاع پیش‌فرض (۲۰۰)
       ردیف دوم بریده می‌شد. طرح flyout ۲۵۰ است؛ برای هر دستگاه بیشتر،
       ۴۶px اضافه می‌شود. */
    var n = (state && state.devices && state.devices.length) ? state.devices.length : 2;
    S.Gadget.Flyout.file = "flyout.html";
    S.Gadget.Flyout.width = 300;
    S.Gadget.Flyout.height = 54 + n * 50;   /* 42 (جای هدر) + هر ردیف ۵۰ + ۱۲ */
    S.Gadget.Flyout.show = true;
  } catch (e) { }
}

function openMixer() {
  try { S.Shell.execute("sndvol.exe"); } catch (e) { }
}

/* هر mousemove یک «S.Shell.execute» تازه بود = ساختِ یک پروسه در هر فریم؛
   همان چیزی که نوار را می‌لرزاند/لگ می‌کرد. UI را فوری به‌روز می‌کنیم ولی
   صدورِ فرمان حداکثر هر ۸۰ms یک‌بار، و آخرین مقدار در رها‌کردنِ موس. */
var __vLast = 0, __vPending = -1, __vTimer = null;
function __nowMs() { return (new Date()).getTime(); }
function pushVol(pct) {
  var now = __nowMs();
  if (now - __vLast >= 80) {
    __vLast = now; __vPending = -1;
    run("vol " + pct);
  } else {
    __vPending = pct;
    if (!__vTimer) {
      __vTimer = setTimeout(function () {
        __vTimer = null;
        if (__vPending >= 0) { __vLast = __nowMs(); run("vol " + __vPending); __vPending = -1; }
      }, 80);
    }
  }
}
function flushVol() {
  if (__vTimer) { clearTimeout(__vTimer); __vTimer = null; }
  var v = (state && state.vol != null) ? parseInt(state.vol, 10) : __vPending;
  if (!isNaN(v) && v >= 0) { __vLast = __nowMs(); run("vol " + v); }
  __vPending = -1;
}

function setVolFromX(clientX) {
  var d = DIM[cfg.size];
  var bar = $("bar");
  var left = bar.offsetLeft + $("root").offsetLeft;
  var pct = Math.round((clientX - left) * 100 / d.barW);
  if (pct < 0) pct = 0;
  if (pct > 100) pct = 100;
  pushVol(pct);
  /* نمایشِ فوری: منتظرِ poll/فایلِ هِلپر نمی‌مانیم. قبلاً اگر `state` هنوز
     null بود نوار حرکت نمی‌کرد و فقط بعد از poll (تا ۲ ثانیه) می‌پرید. */
  if (!state) state = {};
  state.vol = pct;
  localLockUntil = (new Date()).getTime() + 900;
  render();
  setTimeout(poll, 250);
}

var dragging = false;
var localLockUntil = 0;
var lastShown = 0;

function bindUI() {
  var bar = $("bar");
  var fill = $("barFill");
  var knob = $("knob");

  /* عناصر تعاملی باید از «درگ پنجره» شیم خارج باشند، وگرنه mousedown یک
     درگ بومی ویندوز را شروع می‌کند، mouseup به صفحه نمی‌رسد و اسلایدر تا
     ابد در حالت کشیدن می‌ماند (صدا با حرکت موس بدون کلیک عوض می‌شد). */
  var noDrag = function (el) { if (el && el.setAttribute) el.setAttribute("data-nodrag", ""); };
  [bar, fill, knob, $("muteBtn"), $("micBtn"), $("devIconWrap"), $("names")].forEach(noDrag);

  bar.onmousedown = function (e) { dragging = true; bar.className = "barDragging"; setVolFromX(e.clientX); return false; };
  fill.onmousedown = bar.onmousedown;
  if (knob) knob.onmousedown = bar.onmousedown;

  document.onmousemove = function (e) { if (dragging) { setVolFromX(e.clientX); return false; } };
  document.onmouseup = function () { if (dragging) { dragging = false; bar.className = ""; flushVol(); setTimeout(poll, 160); } return false; };

  // wheel anywhere on the gadget
  var wheel = function (e) {
    var wheelEvt = e;
    /* جهتِ اسکرول (خواستهٔ کاربر): چرخ بالا = بلندتر. مقدار را *مطلق* می‌فرستیم
       («vol N») چون `volstep -N` روی این هِلپر اثر نمی‌کرد و کم‌کردن کار نمی‌کرد. */
    var dir = wheelEvt.wheelDelta > 0 ? 1 : -1;
    var cur = (state && state.vol != null) ? parseInt(state.vol, 10) : parseInt(lastShown, 10);
    if (isNaN(cur)) {
      run("volstep " + (dir * step));
    } else {
      var nx = cur + dir * step;
      if (nx < 0) nx = 0;
      if (nx > 100) nx = 100;
      pushVol(nx);
      if (!state) state = {};
      state.vol = nx;
      localLockUntil = (new Date()).getTime() + 900;
      render();
    }
    setTimeout(poll, 120);
    return false;
  };
  bar.onmousewheel = wheel;
  document.onmousewheel = wheel;

  $("muteBtn").onclick = function () { run("mute"); setTimeout(poll, 150); return false; };
  $("micBtn").onclick = function () { run("micmute"); setTimeout(poll, 150); return false; };
  $("devIconWrap").onclick = function () { nextDevice(); return false; };
  $("names").onclick = function () { openFlyout(); return false; };
  $("root").ondblclick = function () { openMixer(); return false; };
}

// ---------------------------------------------------------------- diagnostics
// The panel is the only UI, and a silent JS failure just freezes it. Mirror what
// the gadget thinks is happening into %TEMP%\sounddeck_diag.txt so the state can
// be read from outside. Overwrite mode (2) is the only mode that reliably works
// for a UTF-16 file here; append+create fails silently.
var _diagLast = null;

function diag(line) {
  try {
    var fso = new ActiveXObject("Scripting.FileSystemObject");
    var p = tmpPath() + "\\sounddeck_diag.txt";
    var f = fso.OpenTextFile(p, 2, false, -1);   // 2 = create/overwrite
    f.WriteLine(line);
    f.Close();
  } catch (e) { }
}

function diagState() {
  var sig = "S=" + (S ? "ok" : "null")
          + " helper=" + (helper ? "yes" : "NO")
          + " state=" + (state ? "yes" : "NO")
          + " devs=" + (state ? state.devices.length : -1)
          + " def=" + (state ? state.def : -1)
          + " vol=" + (state ? state.vol : -1)
          + " mute=" + (state ? state.mute : -1)
          + " err=" + (state && state.error ? state.error : "-");
  if (sig === _diagLast) return;
  _diagLast = sig;
  diag(new Date().toTimeString() + " " + sig);
}

// ---------------------------------------------------------------- boot

// Anything that throws during boot used to leave the panel frozen on the
// "starting…" placeholder, with no clue why. Surface the reason instead.
function fail(where, e) {
  var msg = where + ": " + (e && e.message ? e.message : e);
  try {
    $("devName").innerHTML = "Error";
    $("devSub").innerHTML = shorten(msg, 34);
  } catch (x) { }
  try { print("SoundDeck error — " + msg); } catch (x) { }
  try { diag("ERROR " + msg); } catch (x) { }
}

function init() {
  // The Sidebar host injects a global `System`; the ScriptHost ActiveX is the
  // documented alternative. Prefer whichever is actually present, and never let
  // a missing one abort the boot.
  try {
    if (typeof System != "undefined" && System && System.Gadget) S = System;
  } catch (e) { }
  if (!S) {
    try { S = new ActiveXObject("Microsoft.Sidebar.ScriptHost"); } catch (e) { S = null; }
  }

  if (S) {
    try { S.Gadget.settingsUI = "settings.html"; } catch (e) { }
    try {
      S.onSettingsClosed = function () {
        try { loadSettings(); applySkin(); readStateInto(); render(); } catch (e) { fail("settings", e); }
        return false;
      };
    } catch (e) { }
    try { S.onFlyoutClosed = function () { return false; }; } catch (e) { }
  }

  try { loadSettings(); } catch (e) { fail("loadSettings", e); }
  step = cfg.step;
  polling = 2000;

  try { helper = findHelper(); } catch (e) { fail("findHelper", e); }
  try { applySkin(); } catch (e) { fail("applySkin", e); }
  try { bindUI(); } catch (e) { fail("bindUI", e); }

  if (helper) {
    try { ensureWatcher(); } catch (e) { }
    try { run("list"); } catch (e) { }
  }
  try { readStateInto(); } catch (e) { fail("readState", e); }
  try { render(); } catch (e) { fail("render", e); }
  try { diagState(); } catch (e) { }
  try { startTimer(); } catch (e) { }
}
