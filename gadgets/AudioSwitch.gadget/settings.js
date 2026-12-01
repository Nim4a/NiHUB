function saveSettings() {
  System.Gadget.Settings.writeString("theme",  themeSel.value);
  System.Gadget.Settings.writeString("size",   sizeSel.value);
  System.Gadget.Settings.writeString("radius", radiusSel.value);
  System.Gadget.Settings.writeString("poll",   pollSel.value);
}

function loadSettings() {
  var t = System.Gadget.Settings.readString("theme");
  var s = System.Gadget.Settings.readString("size");
  var r = System.Gadget.Settings.readString("radius");
  var p = System.Gadget.Settings.readString("poll");
  if (t != "") themeSel.value = t;
  if (s != "") sizeSel.value = s;
  if (r != "") radiusSel.value = r;
  if (p != "") pollSel.value = p;
  if (System.Gadget.onSettingsClosing) {
    System.Gadget.onSettingsClosing = function (e) {
      if (e.closeAction == e.Action.commit) saveSettings();
      e.cancel = false;
    };
  } else {
    saveSettings();
  }
}
