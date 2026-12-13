//! مجموعهٔ گجت‌های پیش‌فرض NiHUB.
//!
//! در اولین اجرا (وقتی settings.json خالی است) پوشه‌های گجتِ همراهِ برنامه را
//! داخل `%APPDATA%\GadgetHub\gadgets` کپی می‌کند و همان مجموعهٔ «گجت‌های من»
//! را فعال ثبت می‌کند؛ کاربر از همان لحظهٔ اول یک میزکار آماده می‌بیند.

use std::path::{Path, PathBuf};

/// فهرست پیش‌فرض‌ها داخل باینری است تا حتی اگر فایل‌ها جابه‌جا شوند گم نشود.
pub const DEFAULTS_JSON: &str = include_str!("../gadgets/defaults.json");

fn exe_dir() -> PathBuf {
    std::env::current_exe()
        .ok()
        .and_then(|p| p.parent().map(|d| d.to_path_buf()))
        .unwrap_or_else(|| PathBuf::from("."))
}

/// پوشهٔ گجت‌های همراه: کنار exe، یک پله بالاتر، یا پوشهٔ پروژه (حالت توسعه).
fn bundled_dir() -> Option<PathBuf> {
    let exe = exe_dir();
    let mut cands: Vec<PathBuf> = vec![exe.join("gadgets"), exe.join("..").join("gadgets")];
    cands.push(PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("gadgets"));
    for c in cands {
        if c.is_dir() {
            return Some(c);
        }
    }
    None
}

fn copy_dir(src: &Path, dst: &Path) -> std::io::Result<()> {
    std::fs::create_dir_all(dst)?;
    for ent in std::fs::read_dir(src)? {
        let ent = ent?;
        let from = ent.path();
        let to = dst.join(ent.file_name());
        if from.is_dir() {
            copy_dir(&from, &to)?;
        } else if !to.exists() {
            let _ = std::fs::copy(&from, &to);
        }
    }
    Ok(())
}

/// اگر هیچ گجتی ثبت نشده باشد، پیش‌فرض‌ها را نصب و فعال می‌کند.
pub fn seed_if_empty(store: &crate::store::Store) {
    if !store.snapshot().installed.is_empty() {
        return;
    }
    let Some(root) = bundled_dir() else {
        crate::rpc::rlog("seed:no_bundled_dir");
        return;
    };
    let Ok(v) = serde_json::from_str::<serde_json::Value>(DEFAULTS_JSON) else {
        crate::rpc::rlog("seed:bad_json");
        return;
    };
    let Some(list) = v.get("gadgets").and_then(|g| g.as_array()) else { return };
    let dest_root = crate::store::appdata_dir().join("gadgets");
    let mut entries: Vec<crate::store::Entry> = Vec::new();
    let mut settings: Vec<(String, serde_json::Value)> = Vec::new();
    for g in list {
        let id = g.get("id").and_then(|x| x.as_str()).unwrap_or("");
        let folder = g.get("folder").and_then(|x| x.as_str()).unwrap_or("");
        if id.is_empty() || folder.is_empty() {
            continue;
        }
        let src = root.join(folder);
        if !src.is_dir() {
            crate::rpc::rlog(&format!("seed:missing folder={}", folder));
            continue;
        }
        let dst = dest_root.join(folder);
        let _ = copy_dir(&src, &dst);
        let name = g.get("name").and_then(|x| x.as_str()).unwrap_or(id).to_string();
        let entry_name = g.get("entry").and_then(|x| x.as_str()).unwrap_or("");
        let base = if entry_name.is_empty() {
            dst.clone()
        } else {
            dst.join(entry_name)
        };
        let w = g.get("w").and_then(|x| x.as_i64()).unwrap_or(0) as i32;
        let h = g.get("h").and_then(|x| x.as_i64()).unwrap_or(0) as i32;
        let pct = g.get("pct").and_then(|x| x.as_i64()).unwrap_or(100) as i32;
        entries.push(crate::store::Entry {
            id: id.to_string(),
            path: base.to_string_lossy().to_string(),
            name,
            kind: "web".into(),
            enabled: true,
            x: -1,
            y: -1,
            w,
            h,
            zoom: pct as f64 / 100.0,
            pct,
            manual: false,
            bw: 0,
            bh: 0,
        });
        if let Some(s) = g.get("settings") {
            settings.push((id.to_string(), s.clone()));
        }
    }
    if entries.is_empty() {
        return;
    }
    store.update(|d| {
        d.installed = entries;
        for (id, s) in &settings {
            if let Some(obj) = s.as_object() {
                let slot = d.gsettings.entry(id.clone()).or_default();
                for (k, v) in obj {
                    slot.insert(k.clone(), v.clone());
                }
                let _ = slot.insert("pct".into(), serde_json::Value::Null);
                slot.remove("pct");   /* pct در خودِ Entry است */
            }
        }
    });
    store.save();
    crate::rpc::rlog("seed:ok");
}

/// نصبِ افزایشی: گجت‌های تازه‌ای که به نسخهٔ جدید اضافه شده‌اند ولی در
/// لیستِ فعلیِ کاربر نیستند را از پوشهٔ همراه کپی و ثبت می‌کند. برخلافِ
/// `seed_if_empty` فقط مواردِ غایب را اضافه می‌کند و به بقیه دست نمی‌زند —
/// وگرنه گجتِ جدید در نصب‌های موجود هیچ‌وقت پدیدار نمی‌شد.
pub fn seed_new_widgets(store: &crate::store::Store) {
    let Some(root) = bundled_dir() else {
        crate::rpc::rlog("seednew:no_bundled_dir");
        return;
    };
    let Ok(v) = serde_json::from_str::<serde_json::Value>(DEFAULTS_JSON) else {
        crate::rpc::rlog("seednew:bad_json");
        return;
    };
    let Some(list) = v.get("gadgets").and_then(|g| g.as_array()) else { return };
    let snap = store.snapshot();
    let have: std::collections::HashSet<&str> = snap.installed.iter().map(|e| e.id.as_str()).collect();
    let dest_root = crate::store::appdata_dir().join("gadgets");
    let mut entries: Vec<crate::store::Entry> = Vec::new();
    let mut settings: Vec<(String, serde_json::Value)> = Vec::new();
    for g in list {
        let id = g.get("id").and_then(|x| x.as_str()).unwrap_or("");
        let folder = g.get("folder").and_then(|x| x.as_str()).unwrap_or("");
        if id.is_empty() || folder.is_empty() || have.contains(id) {
            continue;
        }
        let src = root.join(folder);
        if !src.is_dir() {
            crate::rpc::rlog(&format!("seednew:missing folder={}", folder));
            continue;
        }
        let dst = dest_root.join(folder);
        let _ = copy_dir(&src, &dst);
        let name = g.get("name").and_then(|x| x.as_str()).unwrap_or(id).to_string();
        let entry_name = g.get("entry").and_then(|x| x.as_str()).unwrap_or("");
        let base = if entry_name.is_empty() {
            dst.clone()
        } else {
            dst.join(entry_name)
        };
        let w = g.get("w").and_then(|x| x.as_i64()).unwrap_or(0) as i32;
        let h = g.get("h").and_then(|x| x.as_i64()).unwrap_or(0) as i32;
        let pct = g.get("pct").and_then(|x| x.as_i64()).unwrap_or(100) as i32;
        entries.push(crate::store::Entry {
            id: id.to_string(),
            path: base.to_string_lossy().to_string(),
            name,
            kind: "web".into(),
            enabled: true,
            x: 1600,
            y: 600,
            w,
            h,
            zoom: pct as f64 / 100.0,
            pct,
            manual: false,
            bw: 0,
            bh: 0,
        });
        if let Some(s) = g.get("settings") {
            settings.push((id.to_string(), s.clone()));
        }
    }
    if entries.is_empty() {
        return;
    }
    let added: Vec<String> = entries.iter().map(|e| e.id.clone()).collect();
    store.update(|d| {
        for (id, s) in &settings {
            if let Some(obj) = s.as_object() {
                let slot = d.gsettings.entry(id.clone()).or_default();
                for (k, v) in obj {
                    slot.entry(k.clone()).or_insert_with(|| v.clone());
                }
            }
        }
        d.installed.extend(entries);
    });
    store.save();
    crate::rpc::rlog(&format!("seednew:ok {}", added.join(",")));
}
