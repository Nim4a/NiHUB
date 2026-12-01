/* GadgetHub compatibility layer — seed version (spike).
   Reimplements the Windows Sidebar / 8GadgetPack JS API surface inside a Chromium
   (WebView2) page so legacy .gadget packages can run unmodified.
   Covered here: System.Gadget.Settings, System.Gadget.Flyout, System.Shell.execute,
   ActiveXObject (WScript.Shell / Scripting.FileSystemObject / WScript.Network),
   <g:background> element, System.Gadget.path/name/version/docked/visible. */
(function () {
  var SPIKE_DATA =
    "DEV|1|Speakers (Realtek High Definition Audio)\n" +
    "DEV|2|Headphones (USB Audio)\n" +
    "DEV|3|Digital Display Audio (HDMI)\n" +
    "DEFAULT|1\n" +
    "VOLUME|62|0\n";

  var NS = "gh:";
  function readRaw(k) { var v = null; try { v = localStorage.getItem(NS + k); } catch (e) { } return v; }
  function writeRaw(k, v) { try { localStorage.setItem(NS + k, v); } catch (e) { } }

  var flyoutEl = null;
  function native(msg) {
    try { if (window.ipc && window.ipc.postMessage) { window.ipc.postMessage(JSON.stringify(msg)); return true; } } catch (e) { }
    return false;
  }

  var Settings = {
    readString: function (k, d) { var v = readRaw(k); if (v === null) return d === undefined ? "" : d; return String(v); },
    writeString: function (k, v) { writeRaw(k, String(v)); },
    read: function (k, d) { var v = readRaw(k); if (v === null) return d; try { return JSON.parse(v); } catch (e) { return v; } },
    write: function (k, v) { writeRaw(k, typeof v === "string" ? v : JSON.stringify(v)); }
  };

  var Flyout = {
    file: "", width: 0, height: 0, autoHide: true, document: null, onshow: null, onhide: null,
    _open: false,
    get show() { return this._open; },
    set show(v) { if (v) { this._open = true; native({ t: "flyout", file: this.file, w: this.width, h: this.height }); if (this.onshow) try { this.onshow(); } catch (e) { } } else this.hide(); },
    hide: function () { this._open = false; native({ t: "flyout-hide" }); if (this.onhide) try { this.onhide(); } catch (e) { } }
  };

  var gadgetDir = (function () {
    var p = decodeURIComponent(location.pathname);
    return p.substring(1, p.lastIndexOf("/"));
  })();

  var Gadget = {
    path: gadgetDir + "/",
    name: document.title || "Gadget",
    version: "1.0",
    settingsUI: "",
    docked: false,
    visible: true,
    Flyout: Flyout,
    Settings: Settings,
    document: window.document,
    onvisibilitychange: null, ondockchanged: null, ondock: null, onundock: null, onmaximize: null, onrestore: null,
    onSettingsClosed: null,
    close: function () { native({ t: "close" }); },
    beginDrag: function () { native({ t: "drag-start" }); },
    endDrag: function () { native({ t: "drag-end" }); }
  };

  window.System = window.System || {};
  window.System.Gadget = Gadget;
  window.System.Shell = {
    execute: function (cmd) { native({ t: "exec", cmd: String(cmd) }); return true; },
    executeFile: function (f, a, w) { native({ t: "exec", cmd: f }); },
    Folder: {}, knownFolders: function () { return null; }
  };
  window.System.Machine = { processorArchitecture: "AMD64", osVersion: "10.0" };
  window.System.Time = { getLocalTime: function () { return new Date(); } };

  /* ---- ActiveXObject shim: the APIs real gadgets (incl. AudioSwitch) rely on ---- */
  function FakeStream(text) {
    this._t = String(text); this._p = 0;
    this.ReadAll = function () { this._p = this._t.length; return this._t; };
    this.ReadLine = function () { if (this._p >= this._t.length) return ""; var i = this._t.indexOf("\n", this._p); if (i < 0) i = this._t.length; var l = this._t.substring(this._p, i); this._p = i + 1; return l; };
    this.AtEndOfStream = false;
    this.Close = function () { };
    this.Write = function (s) { this._w = (this._w || "") + s; };
    this.WriteLine = function (s) { this._w = (this._w || "") + (s === undefined ? "" : s) + "\r\n"; };
  }
  function envExpand(s) {
    return String(s)
      .replace(/%LOCALAPPDATA%/gi, "C:\\Users\\" + "nima" + "\\AppData\\Local")
      .replace(/%APPDATA%/gi, "C:\\Users\\" + "nima" + "\\AppData\\Roaming")
      .replace(/%TEMP%|%TMP%/gi, "C:\\Users\\" + "nima" + "\\AppData\\Local\\Temp")
      .replace(/%USERPROFILE%/gi, "C:\\Users\\" + "nima");
  }
  var SHIM_TEXT_CACHE = {};
  function shimText(path) {
    if (Object.prototype.hasOwnProperty.call(SHIM_TEXT_CACHE, path)) return SHIM_TEXT_CACHE[path];
    var out = SPIKE_DATA; /* spike: no native bridge yet; served from memory */
    SHIM_TEXT_CACHE[path] = out;
    return out;
  }
  var FileSystem = {
    FileExists: function (p) { return true; },
    FolderExists: function (p) { return true; },
    GetFile: function (p) { return { DateLastModified: new Date(), Size: shimText(p).length, Name: String(p).split("\\").pop(), Delete: function () { }, Attributes: 0 }; },
    GetFolder: function (p) { return { Files: [], SubFolders: [], Path: p, Name: String(p).split("\\").pop() }; },
    OpenTextFile: function (p, mode, create, fmt) { return new FakeStream(shimText(p)); },
    CreateTextFile: function (p, over) { return new FakeStream(""); },
    DeleteFile: function () { }, CopyFile: function () { }, MoveFile: function () { }, CreateFolder: function () { },
    GetSpecialFolder: function () { return "C:\\Users\\" + "nima" + "\\AppData\\Local\\Temp"; },
    GetAbsolutePathName: function (p) { return String(p); }, GetParentFolderName: function (p) { return String(p).split("\\").slice(0, -1).join("\\"); }
  };
  var Shell = {
    ExpandEnvironmentStrings: envExpand,
    Run: function (cmd, style, wait) { native({ t: "exec", cmd: envExpand(cmd) }); return 0; },
    Exec: function (cmd) { native({ t: "exec", cmd: envExpand(cmd) }); return { StdOut: new FakeStream(""), StdErr: new FakeStream(""), Status: 0, Terminate: function () { } }; },
    RegRead: function (k) { return ""; }, RegWrite: function () { }, SpecialFolders: { item: function () { return ""; } }
  };
  var activeXTable = {
    "WScript.Shell": function () { return Shell; },
    "Shell.Application": function () { return { ShellExecute: function (f) { native({ t: "exec", cmd: String(f) }); } }; },
    "Scripting.FileSystemObject": function () { return FileSystem; },
    "WScript.Network": function () { return { UserName: "nima", ComputerName: "PC", UserDomain: "" }; }
  };
  window.ActiveXObject = function (name) {
    var f = activeXTable[String(name)];
    if (!f) throw new Error("GadgetHub: unsupported ActiveXObject " + name);
    return f();
  };

  /* ---- <g:background> / <g:image> : not HTML elements Chromium knows -> real nodes ---- */
  function fixG() {
    var nodes = document.getElementsByTagName("g:background");
    for (var i = 0; i < nodes.length; i++) {
      var n = nodes[i];
      var img = document.createElement("img");
      img.className = "gh-gbackground";
      img.style.position = "absolute"; img.style.left = "0"; img.style.top = "0";
      img.style.width = n.style.width || "100%"; img.style.height = n.style.height || "100%";
      img.style.zIndex = "-1";
      if (n.getAttribute("src")) img.src = n.getAttribute("src");
      img.__src = n;
      Object.defineProperty(n, "src", { get: function () { return img.src; }, set: function (v) { img.src = v; }, configurable: true });
      document.body.insertBefore(img, document.body.firstChild);
    }
  }
  window.addEventListener("DOMContentLoaded", fixG);
  window.addEventListener("load", function () { fixG(); native({ t: "ready", name: Gadget.name }); });
})();
