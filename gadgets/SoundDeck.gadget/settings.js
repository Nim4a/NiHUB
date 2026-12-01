// Settings dialog logic: writes straight through to System.Gadget.Settings and
// re-applies live. The Sidebar settings dialog has its own OK/Cancel buttons and
// fires onSettingsClosed, so persisting on change is safe and gives instant feedback.

function settingsInit() {
  loadSettings();
  $("sTheme").value = cfg.theme;
  $("sAccent").value = cfg.accent;
  $("sSize").value = cfg.size;
  $("sRadius").value = "" + cfg.radius;
  $("sStep").value = "" + cfg.step;
  $("sMic").value = cfg.showMic;
  $("sRestore").value = cfg.restore;
}

function settingsChange() {
  cfg.theme = $("sTheme").value;
  cfg.accent = $("sAccent").value;
  cfg.size = $("sSize").value;
  cfg.radius = parseInt($("sRadius").value, 10);
  cfg.step = parseInt($("sStep").value, 10);
  cfg.showMic = $("sMic").value;
  cfg.restore = $("sRestore").value;
  if (!DIM[cfg.size]) cfg.size = "normal";
  if (cfg.step < 1 || cfg.step > 25) cfg.step = 5;
  step = cfg.step;
  saveSettings();
  applySkin();
  readStateInto();
  render();
}
