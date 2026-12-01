var OUT = "audioswitch_out.txt";
var POLL = 2000;
var THEMES = {
  "dark":   { fill: "#6db3ff", bar: "#1c2634", txt: "#ffffff", sub: "#aebdd4", border: "#2e415e" },
  "black":   { fill: "#6edc96", bar: "#0c0c0c", txt: "#ffffff", sub: "#9aa0a8", border: "#3a3a42" },
  "blue":   { fill: "#6db3ff", bar: "#0b2540", txt: "#ffffff", sub: "#bcd0e8", border: "#26508c" },
  "light":   { fill: "#3a7bd5", bar: "#e8e8ea", txt: "#1c2128", sub: "#555b63", border: "#b8c4d4" },
  "glass":   { fill: "#6db3ff", bar: "#1c293a", txt: "#ffffff", sub: "#cfe0f2", border: "#8caad2" },
  "pink":   { fill: "#ff69b4", bar: "#241826", txt: "#ffffff", sub: "#d8b4cc", border: "#7a1a4c" },
  "purple":   { fill: "#ba82ff", bar: "#251636", txt: "#ffffff", sub: "#cdb4e0", border: "#4a2e6e" },
  "green":   { fill: "#6edc96", bar: "#14241c", txt: "#ffffff", sub: "#b4d8c4", border: "#1e4632" },
  "orange":   { fill: "#ffa05a", bar: "#2a1c10", txt: "#ffffff", sub: "#e0c4a8", border: "#6a4418" },
  "red":   { fill: "#ff6464", bar: "#2a1414", txt: "#ffffff", sub: "#e0b4b4", border: "#6e2828" }
};
var ACCENTS = {
  "blue":   "#6db3ff",
  "pink":   "#ff69b4",
  "magenta":"#ff4bd8",
  "purple": "#ba82ff",
  "green":  "#6edc96",
  "lime":   "#b4ff4b",
  "orange": "#ffa05a",
  "red":    "#ff6464",
  "yellow": "#ffd94b",
  "cyan":   "#4be7ff",
  "white":  "#f0f0f0",
  "gold":   "#e7c34b"
};
var SIZES = {
  small:  { w: 150, h: 80,  icon: 40, barH: 11, nameFs: 11, subFs: 9,  volFs: 10 },
  medium: { w: 210, h: 104, icon: 52, barH: 14, nameFs: 13, subFs: 10, volFs: 12 }
};
var shell, fso, EXE = "";
var background_ = null;
var devs = [], defIdx = 0, vol = -1, mute = 0;
var lastBody = null;
var dragging = false;
var theme = THEMES.dark, size = SIZES.medium, radius = 12;
var pollTimer = null;
var themeKey = "dark", sizeKey = "medium";
var accentKey = "";
var accent = null;   // null = use theme fill
var borderKey = "";
var borderCol = null; // null = use theme.border

function init() {
  shell = new ActiveXObject("WScript.Shell");
  fso = new ActiveXObject("Scripting.FileSystemObject");
  EXE = shell.ExpandEnvironmentStrings("%LOCALAPPDATA%\\AudioSwitch\\AudioSwitch.exe");
  System.Gadget.settingsUI = "settings.html";
  System.Gadget.onSettingsClosed = onSettingsClosed;
  System.Gadget.Flyout.file = "flyout.html";
  applySettings();
  bindUI();
  refresh();
  startPoll();
}

function startPoll() {
  if (pollTimer !== null) clearInterval(pollTimer);
  pollTimer = setInterval("refresh()", POLL);
}

function onSettingsClosed() {
  applySettings();
  lastBody = null;
  startPoll();
  refresh(true);
}

// Cache of the last-applied settings so refresh() can re-skin when they change
// (covers cases where onSettingsClosed does not fire on this platform).
var _appliedKey = "";

function _settingsKey() {
  return [themeKey, sizeKey, radius, accentKey, borderKey, POLL].join("|");
}


function applySettings() {
  var t = System.Gadget.Settings.readString("theme");
  if (THEMES[t]) { theme = THEMES[t]; themeKey = t; }
  var s = System.Gadget.Settings.readString("size");
  if (SIZES[s]) { size = SIZES[s]; sizeKey = s; }
  var r = System.Gadget.Settings.readString("radius");
  if (r != "" && !isNaN(parseInt(r, 10))) radius = parseInt(r, 10);
  var p = System.Gadget.Settings.readString("poll");
  if (p != "" && !isNaN(parseInt(p, 10)) && parseInt(p, 10) >= 1 && parseInt(p, 10) <= 10)
    POLL = parseInt(p, 10) * 1000;
  var a = System.Gadget.Settings.readString("accent");
  if (a && ACCENTS[a]) { accent = ACCENTS[a]; accentKey = a; }
  else { accent = null; accentKey = ""; }
  var b = System.Gadget.Settings.readString("border");
  if (b && ACCENTS[b]) { borderCol = ACCENTS[b]; borderKey = b; }
  else { borderCol = null; borderKey = ""; }
  applySkin();
  _appliedKey = _settingsKey();
}

function applySkin() {
  var fill = accent !== null ? accent : theme.fill;
  var bgName = "images/bg_" + themeKey + "_" + sizeKey + "_" + radius + ".png";
  try { background.src = bgName; } catch (e) { }
  try {
    if (background_) {
      background_.src = bgName;
      background_.style.display = "block";
    }
  } catch (e2) { }
  speakerImg.src = "images/spk_" + (accentKey || themeKey) + ".png";
  muteBtn.src = "images/mu_" + (accentKey || themeKey) + ".png";
  try {
    volBar.style.border = "0";
  } catch (e3) { }

  muteBtn.src = "images/mu_" + (accentKey || themeKey) + ".png";
  icon.style.left = "10px";
  icon.style.top = Math.round((size.h - size.icon) / 2) + "px";
  icon.style.width = size.icon + "px";
  icon.style.height = size.icon + "px";
  speakerImg.style.width = size.icon + "px";
  speakerImg.style.height = size.icon + "px";
  var rx = size.icon + 22;
  var rw = size.w - rx - 30;
  right.style.left = rx + "px";
  right.style.top = "10px";
  right.style.width = rw + "px";
  volBar.style.width = (rw - 14) + "px";
  volBar.style.height = size.barH + "px";
  volBar.style.top = Math.round((22 - size.barH) / 2) + "px";
  volBar.style.background = theme.bar;
  volFill.style.height = "100%";
  volFill.style.background = fill;
  if (vol >= 0) volFill.style.width = vol + "%";
  volTxt.style.left = (rw - 12) + "px";
  volTxt.style.top = "2px";
  volTxt.style.fontSize = size.volFs + "px";
  volTxt.style.color = theme.txt;
  devName.style.textShadow = "none";
  devSub.style.textShadow = "none";
  volTxt.style.textShadow = "none";
  devName.style.border = "0";
  devSub.style.border = "0";
  icon.style.border = "0";
  muteBtn.style.border = "0";
  volTxt.style.width = "34px";
  devName.style.fontSize = size.nameFs + "px";
  devName.style.color = theme.txt;
  devName.style.width = rw + "px";
  devSub.style.fontSize = size.subFs + "px";
  devSub.style.color = theme.sub;
  devSub.style.width = rw + "px";
  muteBtn.style.left = (size.w - 24) + "px";
  muteBtn.style.top = Math.round(size.h / 2) - 8 + "px";
}

function bindUI() {
  devName.onclick = nextDevice;
  icon.onclick = nextDevice;
  icon.ondblclick = function () {
    try { System.Shell.execute("sndvol.exe"); } catch (e) {
      try { shell.Run("sndvol.exe", 1, false); } catch (e2) { }
    }
  };
  muteBtn.onclick = function () { act("mute"); };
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
  if (v < 0) v = 0;
  if (v > 100) v = 100;
  act("vol " + v);
}

function nextDevice() {
  if (devs.length < 2) { openFlyout(); return; }
  var n = defIdx + 1;
  if (n > devs.length) n = 1;
  act("set " + n);
}

function openFlyout() {
  if (System.Gadget.Flyout.file != "flyout.html")
    System.Gadget.Flyout.file = "flyout.html";
  try { System.Gadget.Flyout.show = true; } catch (e) { }
}

function act(args) {
  if (busy()) return;
  try { shell.Run('"' + EXE + '" ' + args, 0, true); } catch (e) { }
  refresh(true);
}

function busy() { return act._busy === true; }

function refresh(force) {
  // Re-read settings every poll and re-apply skin if they changed.
  // This makes the gadget honor setting changes even if onSettingsClosed
  // does not fire on some platforms.
  try {
    var k = _settingsKey();
    if (k !== _appliedKey) { applySettings(); _appliedKey = _settingsKey(); }
    else if (force) { /* keep */ }
  } catch (e) { }
  if (!System.Gadget.visible) return;
  var rs = readState();
  if (!rs) {
    if (!fso.FileExists(EXE)) {
      devName.innerText = "helper missing";
      devSub.innerText = "run installer first";
    }
    return;
  }
  volFill.style.width = vol + "%";
  volTxt.innerText = vol + "%";
  if (mute === 1) {
    muteX.style.display = "block";
    muteBtn.src = "images/mux_" + themeKey + ".png";
    volTxt.innerText = "MUTE";
  } else {
    muteX.style.display = "none";
    muteBtn.src = "images/mu_" + themeKey + ".png";
  }
  var d = null;
  for (var k = 0; k < devs.length; k++) if (devs[k].i === defIdx) d = devs[k];
  if (d) {
    var nm = d.name;
    var p2 = nm.indexOf(" (");
    devName.innerText = p2 > 0 ? nm.substring(0, p2) : nm;
    devName.title = nm;
    devSub.innerText = defIdx + "/" + devs.length;
  } else {
    devName.innerText = "no device";
  }
}

function readState() {
  try {
    var p = shell.ExpandEnvironmentStrings("%TEMP%") + "\\" + OUT;
    if (!fso.FileExists(p)) return false;
    var f = fso.OpenTextFile(p, 1, false, -1);
        var body = f.ReadAll();
        f.Close();
        var c0 = body.length ? body.charCodeAt(0) : 0;
        if (c0 === 0xFEFF || c0 === 0xFFFE) body = body.substring(1);
        if (body === lastBody) return vol >= 0;
        lastBody = body;
    devs = []; defIdx = 0; vol = -1; mute = 0;
    var lines = body.split("\n");
    for (var k = 0; k < lines.length; k++) {
      var t = lines[k].replace(/\r/g, "");
      if (t.indexOf("DEV|") === 0) {
        var a = t.indexOf("|", 4);
        devs.push({ i: parseInt(t.substring(4, a), 10), name: t.substring(a + 1) });
      } else if (t.indexOf("DEFAULT|") === 0) {
        defIdx = parseInt(t.substring(8), 10);
      } else if (t.indexOf("VOLUME|") === 0) {
        var parts = t.substring(7).split("|");
        vol = parseInt(parts[0], 10);
        mute = parseInt(parts[1], 10);
      }
    }
    return vol >= 0;
  } catch (e) {
    return false;
  }
}

function terminate() { }
