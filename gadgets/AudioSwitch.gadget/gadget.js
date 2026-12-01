var OUT = "audioswitch_out.txt";
var THEMES = {
  "glass": { fill: "#4dd0e1", bar: "rgba(255,255,255,0.14)", txt: "#ffffff", sub: "rgba(255,255,255,0.72)" },
  "dark":  { fill: "#39c0d6", bar: "rgba(255,255,255,0.12)", txt: "#ffffff", sub: "rgba(255,255,255,0.66)" },
  "black": { fill: "#82b1ff", bar: "rgba(255,255,255,0.12)", txt: "#ffffff", sub: "rgba(255,255,255,0.62)" },
  "light": { fill: "#2f8fe0", bar: "rgba(0,0,0,0.12)",       txt: "#1b2230", sub: "rgba(0,0,0,0.55)" }
};
var SIZES = {
  small:  { w: 152, h: 80,  icon: 44, nameFs: 12, subFs: 9,  volFs: 11 },
  medium: { w: 214, h: 108, icon: 54, nameFs: 14, subFs: 10, volFs: 13 },
  large:  { w: 272, h: 136, icon: 66, nameFs: 17, subFs: 12, volFs: 15 }
};
var RADII = ["0", "8", "14", "22"];

var shell, fso, EXE = "";
var bg, icon, speakerImg, muteX, main, devName, devSub, volWrap, volBar, volFill, volTxt, muteBtn, devBtn;
var devs = [], defIdx = 0, vol = -1, mute = 0;
var lastTs = 0;
var _skinKey = "";
var pollTimer = null;
var dragging = false;
var themeKey = "glass", sizeKey = "medium", radiusKey = "14", pollKey = "2";

function init() {
  shell = new ActiveXObject("WScript.Shell");
  fso = new ActiveXObject("Scripting.FileSystemObject");
  EXE = shell.ExpandEnvironmentStrings("%LOCALAPPDATA%\\AudioSwitch\\AudioSwitch.exe");
  bg = document.getElementById("background");
  icon = document.getElementById("icon");
  speakerImg = document.getElementById("speakerImg");
  muteX = document.getElementById("muteX");
  main = document.getElementById("main");
  devName = document.getElementById("devName");
  devSub = document.getElementById("devSub");
  volWrap = document.getElementById("volWrap");
  volBar = document.getElementById("volBar");
  volFill = document.getElementById("volFill");
  volTxt = document.getElementById("volTxt");
  muteBtn = document.getElementById("muteBtn");
  devBtn = document.getElementById("devBtn");
  System.Gadget.settingsUI = "settings.html";
  applySettings();
  bindUI();
  refresh();
  startPoll();
}

function startPoll() {
  if (pollTimer !== null) clearInterval(pollTimer);
  var ms = parseInt(pollKey, 10) * 1000;
  pollTimer = setInterval(function () { refresh(); }, ms);
}

function onSettingsClosed() {
  applySettings();
  lastTs = 0;
  startPoll();
  refresh(true);
}

function applySettings() {
  var t = System.Gadget.Settings.readString("theme");
  if (THEMES[t]) themeKey = t;
  var s = System.Gadget.Settings.readString("size");
  if (SIZES[s]) sizeKey = s;
  var r = System.Gadget.Settings.readString("radius");
  var rOk = false;
  for (var ri = 0; ri < RADII.length; ri++) { if (RADII[ri] === r) { rOk = true; break; } }
  if (rOk) radiusKey = r;
  var p = System.Gadget.Settings.readString("poll");
  if (p === "1" || p === "2" || p === "3" || p === "5") pollKey = p;
  var key = themeKey + "|" + sizeKey + "|" + radiusKey + "|" + pollKey;
  if (key !== _skinKey) {
    _skinKey = key;
    applySkin();
    if (pollTimer !== null) startPoll();
  }
}

function applySkin() {
  var sz = SIZES[sizeKey];
  var th = THEMES[themeKey];
  var bgName = "images/bg_" + themeKey + "_" + sizeKey + "_" + radiusKey + ".png";
  if (bg) { try { bg.src = bgName; bg.style.width = sz.w; bg.style.height = sz.h; bg.style.display = "block"; } catch (e) { } }
  try { document.body.style.width = sz.w + "px"; document.body.style.height = sz.h + "px"; } catch (e) { }
  speakerImg.src = "images/spk_" + themeKey + ".png";
  muteBtn.src = "images/spk_" + themeKey + "_mute.png";
  devBtn.src = "images/list_" + themeKey + ".png";
  var ic = sz.icon;
  icon.style.left = "12px";
  icon.style.top = Math.round((sz.h - ic) / 2) + "px";
  icon.style.width = ic + "px"; icon.style.height = ic + "px";
  speakerImg.style.width = ic + "px"; speakerImg.style.height = ic + "px";
  var mainL = 12 + ic + 12;
  var mainW = sz.w - mainL - 34;
  main.style.left = mainL + "px"; main.style.top = "12px"; main.style.width = mainW + "px";
  devName.style.fontSize = sz.nameFs + "px"; devName.style.color = th.txt; devName.style.width = mainW + "px";
  devSub.style.fontSize = sz.subFs + "px"; devSub.style.color = th.sub; devSub.style.width = mainW + "px";
  volWrap.style.marginTop = "12px"; volWrap.style.width = mainW + "px"; volWrap.style.height = "20px";
  var barW = mainW - 40;
  volBar.style.left = "0px"; volBar.style.top = "4px"; volBar.style.width = barW + "px"; volBar.style.height = "12px";
  volBar.style.background = th.bar;
  volFill.style.height = "100%"; volFill.style.background = th.fill;
  volTxt.style.left = (mainW - 36) + "px"; volTxt.style.top = "2px"; volTxt.style.width = "36px";
  volTxt.style.fontSize = sz.volFs + "px"; volTxt.style.color = th.txt;
  muteBtn.style.left = (sz.w - 30) + "px"; muteBtn.style.top = "12px"; muteBtn.style.width = "22px"; muteBtn.style.height = "22px";
  devBtn.style.left = (sz.w - 30) + "px"; devBtn.style.top = (sz.h - 34) + "px"; devBtn.style.width = "22px"; devBtn.style.height = "22px";
}

function bindUI() {
  devName.onclick = nextDevice;
  icon.onclick = nextDevice;
  icon.ondblclick = function () {
    try { System.Shell.execute("sndvol.exe"); }
    catch (e) { try { shell.Run("sndvol.exe", 1, false); } catch (e2) { } }
  };
  muteBtn.onclick = function () { act("mute"); };
  devBtn.onclick = openPicker;
  /* عناصر تعاملی خارج از «درگ پنجره» شیم: وگرنه mousedown یک درگ
     بومی شروع می‌کند، mouseup به صفحه نمی‌رسد و اسلایدر گیر می‌کند. */

  volBar.onmousedown = function () { dragging = true; setVolFromEvent(); };
  volBar.onmousemove = function () { if (dragging) setVolFromEvent(); };
  document.onmouseup = function () { dragging = false; };
  document.onmousewheel = function () {
    var d = -3;
    if (event.wheelDelta >= 20) d = 3;
    var v = vol + d;
    if (v < 0) v = 0;
    if (v > 100) v = 100;
    if (v !== vol) act("vol " + v);
  };
}

function setVolFromEvent() {
  var x = event.offsetX;
  var w = volBar.clientWidth;
  if (w <= 0) return;
  var v = Math.round((x / w) * 100);
  if (v < 0) v = 0; if (v > 100) v = 100;
  act("vol " + v);
}

function act(cmd) {
  try { shell.Run("\"" + EXE + "\" " + cmd, 0, false); } catch (e) { }
  refresh();
}

function nextDevice() {
  if (defIdx <= 0 || devs.length === 0) { refresh(); return; }
  var next = defIdx % devs.length + 1;
  act("set " + next);
}

function openPicker() {
  try {
    System.Gadget.Flyout.file = "flyout.html";
    System.Gadget.Flyout.show = true;
  } catch (e) { }
}

function refresh(force) {
  try {
    var p = shell.ExpandEnvironmentStrings("%TEMP%\\" + OUT);
    if (!fso.FileExists(p)) { act("list"); return; }
    var ts = fso.GetFile(p).DateLastModified;
    if (!force && lastTs && ts === lastTs) return;
    var stream = fso.OpenTextFile(p, 1, false, -1);
    var body = stream.ReadAll();
    stream.Close();
    lastTs = ts;
    applyBody(body);
  } catch (e) { }
}

function applyBody(body) {
  var devsNow = [], def = 0, v = -1, m = -1;
  var lines = body.split("\n");
  for (var i = 0; i < lines.length; i++) {
    var ln = lines[i];
    if (ln.indexOf("DEV|") === 0) devsNow.push(ln.substring(4).split("|", 2)[1]);
    else if (ln.indexOf("DEFAULT|") === 0) def = parseInt(ln.substring(8), 10) || 0;
    else if (ln.indexOf("VOLUME|") === 0) {
      var pr = ln.substring(7).split("|");
      v = parseInt(pr[0], 10);
      m = parseInt(pr[1], 10);
    } else if (ln.indexOf("ERROR") === 0) v = -1;
  }
  devs = devsNow;
  if (v >= 0) vol = v;
  if (m >= 0) mute = m;
  if (def > 0 && def <= devs.length) {
    var name = devs[def - 1];
    if (name && name.length > 24) name = name.substring(0, 23) + "…";
    devName.innerText = name;
    devName.title = devs[def - 1];
    devSub.innerText = "output " + def + " / " + devs.length;
  } else {
    devName.innerText = "No device";
    devSub.innerText = "click: switch device";
  }
  if (vol >= 0) volFill.style.width = vol + "%";
  volTxt.innerText = (vol >= 0 ? vol : "--") + "%";
  muteX.style.display = (mute === 1) ? "block" : "none";
}

function terminate() { }
