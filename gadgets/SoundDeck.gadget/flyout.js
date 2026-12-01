// SoundDeck flyout — device picker with per-device volume and pins.
var FO = {
  timer: null,
  helper: "",
  accent: "sky"
};

function foRun(args) {
  try { System.Shell.execute(FO.helper, args); return true; } catch (e) { return false; }
}

function foRead() {
  try {
    var fso = new ActiveXObject("Scripting.FileSystemObject");
    var p = System.Shell.ExpandEnvironmentStrings("%TEMP%") + "\\sounddeck_state.txt";
    if (!fso.FileExists(p)) return null;
    var f = fso.OpenTextFile(p, 1, false, -1);
    var body = f.ReadAll();
    f.Close();
    if (!body) return null;
    if (body.charCodeAt(0) === 0xFEFF) body = body.substring(1);
    return foParse(body);
  } catch (e) { return null; }
}

function foParse(body) {
  var out = { devices: [], def: 0 };
  var lines = body.split("\n");
  for (var i = 0; i < lines.length; i++) {
    var ln = lines[i].replace(/[\r\n]/g, "");
    if (!ln) continue;
    var p = ln.split("|");
    if (p[0] === "D" && p.length >= 7) {
      out.devices.push({
        idx: parseInt(p[1], 10), name: p[2], kind: p[3],
        vol: parseInt(p[4], 10), mute: parseInt(p[5], 10), pinned: p[6] === "1"
      });
    } else if (p[0] === "X" && p[1] === "DEFAULT") {
      out.def = parseInt(p[2], 10) || 0;
    }
  }
  return out;
}

function foEl(tag, cls) {
  var e = document.createElement(tag);
  if (cls) e.className = cls;
  return e;
}

function foRender() {
  var st = foRead();
  var list = $("foList");
  var empty = $("foEmpty");
  while (list.firstChild) list.removeChild(list.firstChild);

  if (!st || !st.devices.length) {
    empty.style.display = "block";
    return;
  }
  empty.style.display = "none";

  for (var i = 0; i < st.devices.length; i++) {
    (function (dev) {
      var row = foEl("div", "foRow");

      if (dev.idx === st.def) {
        var sel = foEl("div", "foActive");
        row.appendChild(sel);
      }

      var ic = foEl("img", "foIcon");
      ic.src = "images/ic_" + (dev.kind || "unknown") + ".png";
      row.appendChild(ic);

      var nm = foEl("div", "foName");
      nm.innerHTML = foShort(dev.name, 24);
      nm.title = dev.name;
      nm.onclick = function () { FO.accent && foPick(dev.idx); return false; };
      row.appendChild(nm);

      var meta = foEl("div", "foMeta");
      meta.innerHTML = (dev.mute ? "muted" : (dev.idx === st.def ? "active" : "click to switch"));
      row.appendChild(meta);

      var pct = foEl("div", "foPct");
      pct.innerHTML = dev.vol + "%";
      row.appendChild(pct);

      var star = foEl("img", "foStar");
      star.src = "images/a_" + (dev.pinned ? "starfill" : "star") + "_" + FO.accent + ".png";
      star.title = dev.pinned ? "Unpin" : "Pin to top";
      star.onclick = function () { foRun("pin " + dev.idx + " " + (dev.pinned ? "0" : "1")); setTimeout(foRender, 220); return false; };
      row.appendChild(star);

      // per-device volume by clicking the percentage
      pct.title = "Set volume for this device";
      pct.style.cursor = "pointer";
      pct.onclick = function (e) {
        var cy = e.clientY - e.srcElement.offsetTop;
        // simple: cycle down by 10 on click, shift-click up
        var d = (e.shiftKey) ? 10 : -10;
        foRun("devvol " + dev.idx + " " + Math.max(0, Math.min(100, dev.vol + d)));
        setTimeout(foRender, 220);
        return false;
      };

      list.appendChild(row);
    })(st.devices[i]);
  }
}

function foShort(s, max) { return s.length <= max ? s : s.substring(0, max - 1) + "…"; }

function foPick(idx) {
  foRun("set " + idx + " 1");
  /* بعد از انتخاب دستگاه، پنل بسته شود (مثل منوی واقعی سایدبار) */
  try { System.Gadget.Flyout.show = false; } catch (e) { }
  setTimeout(foRender, 250);
}

function flyoutInit() {
  FO.helper = findHelper();
  try { FO.accent = cfg.accent; } catch (e) { }
  document.documentElement.className = "flyoutHtml";
  $("foSwap").src = "images/a_swap_" + FO.accent + ".png";
  $("foGear").src = "images/a_gear_" + FO.accent + ".png";
  foRender();
  $("foSwap").onclick = function () { nextDevice(); setTimeout(foRender, 300); return false; };
  $("foGear").onclick = function () {
    try { System.Gadget.showSettings(); } catch (e) { }
    return false;
  };
  FO.timer = setInterval(foRender, 1500);

  /* اندازهٔ واقعی محتوا را اعلام کن. #fo مطلق است، پس
     body.scrollHeight صفر می‌شود؛ باید از خود لیست اندازه گرفت. */
  var reportSize = function () {
    try {
      var list = document.getElementById("foList");
      var rows = document.querySelectorAll(".foRow").length;
      var h = 42 + (rows ? (list ? list.scrollHeight : rows * 50) : 20) + 12;
      if (window.__ghRpc) window.__ghRpc("flyout.ready", [300, Math.max(120, h)]);
    } catch (e) { }
  };
  setTimeout(reportSize, 60);
  setTimeout(reportSize, 400);
}

function flyoutUnload() {
  if (FO.timer) { clearInterval(FO.timer); FO.timer = null; }
}
