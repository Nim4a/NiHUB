// Persistent state for Gadget Hub: installed gadgets, placement, per-gadget
// settings and app preferences. One JSON file under %APPDATA%\GadgetHub.

use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::Mutex;

pub fn appdata_dir() -> PathBuf {
    let base = std::env::var("APPDATA").unwrap_or_else(|_| ".".into());
    let d = PathBuf::from(base).join("GadgetHub");
    let _ = std::fs::create_dir_all(&d);
    d
}

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct Entry {
    pub id: String,
    pub path: String,
    #[serde(default)]
    pub name: String,
    /// "web" (legacy .gadget) or "exe" (native widget binary)
    #[serde(default = "kind_web")]
    pub kind: String,
    #[serde(default = "yes")]
    pub enabled: bool,
    #[serde(default = "neg1")]
    pub x: i32,
    #[serde(default = "neg1")]
    pub y: i32,
    #[serde(default)]
    pub w: i32,
    #[serde(default)]
    pub h: i32,
    /// مقیاس محتوا که کاربر با کشیدن دستهٔ تغییر اندازه انتخاب کرده.
    /// ۱٫۰ = اندازهٔ طبیعی اسکین. اسکین‌های قدیمی همه‌چیز را absolute
    /// می‌چینند و با کشیدن لبه «reflow» نمی‌شوند؛ پس به‌جای کشیدن جعبه،
    /// کل محتوا بزرگ/کوچک می‌شود (همان کاری که زوم سایدبار می‌کرد).
    #[serde(default = "one_f")]
    pub zoom: f64,
    /// درصد اندازهٔ گجت از ستینگ (۱۰۰ = طبیعی). کاربر در پنجرهٔ مدیریت
    /// ۱۱۰ تا ۱۵۰ انتخاب می‌کند؛ همین عدد هم مبنای پنجره و هم زوم محتوا
    /// است تا اسکین‌های absolute بریده نشوند.
    #[serde(default = "pct100")]
    pub pct: i32,
    /// کاربر خودش اندازهٔ پنجره را کشیده → اندازهٔ محتوا دیگر مرجع نیست
    #[serde(default)]
    pub manual: bool,
    /// جعبهٔ طبیعی اسکین در CSS (عرض شامل نوار کنترل، ارتفاع خالص)؛
    /// یک‌بار قفل می‌شود چون مرجع محاسبهٔ زوم است
    #[serde(default)]
    pub bw: i32,
    #[serde(default)]
    pub bh: i32,
}

fn one_f() -> f64 { 1.0 }

fn pct100() -> i32 {
    100
}

fn kind_web() -> String { "web".into() }
fn yes() -> bool { true }
fn bg_col() -> String { "#11151e".into() }
fn bg_a() -> u8 { 215 }
fn neg1() -> i32 { -1 }

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct Prefs {
    #[serde(default)]
    pub autostart: bool,
    /// extra scale applied on top of the DPI scale (1.0 = native)
    #[serde(default = "one")]
    pub scale: f64,
    #[serde(default = "yes")]
    pub on_top: bool,
    #[serde(default = "yes")]
    pub show_tray: bool,
    /// رنگ پسزمینهٔ گجتها (hex مثل "#11151e")
    #[serde(default = "bg_col")]
    pub bg_color: String,
    /// شفافیت پسزمینهٔ گجتها: ۲۵۵ = مات، کمتر = نیمهشفاف و دیدهشدن دسکتاپ از پشت
    #[serde(default = "bg_a")]
    pub bg_alpha: u8,
    #[serde(default)]
    pub manager_x: i32,
    #[serde(default)]
    pub manager_y: i32,
    #[serde(default)]
    pub installed: Vec<Entry>,
    /// per-gadget settings written by gadget JS through System.Gadget.Settings
    #[serde(default)]
    pub gsettings: HashMap<String, HashMap<String, serde_json::Value>>,
}

fn one() -> f64 { 1.0 }

impl Default for Prefs {
    fn default() -> Self {
        Prefs {
            autostart: false,
            scale: 1.0,
            on_top: true,
            show_tray: true,
            /* پیش‌فرض «خودکار»: گجت با ظاهر و شفافیت خودش بالا می‌آید و
               میزبان هیچ رنگ/سطحی رویش نمی‌کشد. */
            bg_color: String::new(),
            bg_alpha: bg_a(),
            manager_x: -1,
            manager_y: -1,
            installed: Vec::new(),
            gsettings: HashMap::new(),
        }
    }
}

pub struct Store {
    pub path: PathBuf,
    pub data: Mutex<Prefs>,
    /// از آخرین ذخیره روی دیسک تغییر کرده؟ (save پنج‌الثانیه‌ایِ پس‌زمینه)
    dirty: std::sync::atomic::AtomicBool,
}

impl Store {
    pub fn load() -> Store {
        let path = appdata_dir().join("settings.json");
        let data = std::fs::read_to_string(&path)
            .ok()
            .and_then(|s| serde_json::from_str::<Prefs>(&s).ok())
            .unwrap_or_default();
        Store { path, data: Mutex::new(data), dirty: std::sync::atomic::AtomicBool::new(false) }
    }

    pub fn snapshot(&self) -> Prefs {
        self.data.lock().unwrap().clone()
    }

    /// نوشتنِ واقعی روی دیسک. فقط وقتی `dirty` است (یا force). ذخیره‌های
    /// پس‌زمینه/تنظیمات دیگر بدون تغییر، هر ثانیه ۸۵KB را بازنویسی نمی‌کنند.
    pub fn save(&self) {
        use std::sync::atomic::Ordering;
        if !self.dirty.load(Ordering::Relaxed) {
            return;
        }
        let snapshot = self.snapshot();
        if let Ok(s) = serde_json::to_string_pretty(&snapshot) {
            let tmp = self.path.with_extension("json.tmp");
            if std::fs::write(&tmp, s).is_ok() {
                let _ = std::fs::rename(&tmp, &self.path);
                self.dirty.store(false, Ordering::Relaxed);
            }
        }
    }

    /// کثیف‌کردن بدونِ نوشتن روی دیسک (توسط پس‌زمینه هر چند ثانیه ذخیره می‌شود)
    pub fn mark_dirty(&self) {
        self.dirty.store(true, std::sync::atomic::Ordering::Relaxed);
    }

    /// نخِ پس‌زمینه: هر ۵ ثانیه اگر کثیف بود، یک بار بنویس.
    pub fn spawn_saver(self: &std::sync::Arc<Store>) {
        let me = self.clone();
        std::thread::spawn(move || loop {
            std::thread::sleep(std::time::Duration::from_secs(5));
            me.save();
        });
    }

    pub fn update<F: FnOnce(&mut Prefs)>(&self, f: F) {
        {
            let mut d = self.data.lock().unwrap();
            f(&mut d);
        }
        /* فوری روی دیسک نمی‌نویسیم: save()sای که گجت‌ها در هر تیک می‌زدند،
           فایلِ ~۸۵KB را با هر `settings.set` بازنویسی می‌کرد. پس‌زمینه هر ۵s
           ذخیره می‌کند و در خروج `quit` یک save() اجباری می‌آید. */
        self.mark_dirty();
    }

    pub fn get_setting(&self, id: &str, key: &str) -> Option<serde_json::Value> {
        let d = self.data.lock().unwrap();
        d.gsettings.get(id).and_then(|m| m.get(key)).cloned()
    }

    pub fn set_setting(&self, id: &str, key: &str, v: serde_json::Value) {
        self.update(|d| {
            d.gsettings.entry(id.to_string()).or_default().insert(key.to_string(), v);
        });
    }

    pub fn all_settings(&self, id: &str) -> serde_json::Value {
        let d = self.data.lock().unwrap();
        match d.gsettings.get(id) {
            Some(m) => serde_json::to_value(m).unwrap_or(serde_json::json!({})),
            None => serde_json::json!({}),
        }
    }

    /// First run: register whatever native widgets and legacy gadgets we can find.
    pub fn ensure_defaults(&self) {
        // پیش‌فرض‌های واقعی برنامه: مجموعهٔ گجت‌های همراهِ پوشهٔ gadgets که در
        // اولین اجرا کپی و فعال می‌شوند. مسیرهای قدیمیِ Z: داخل کد حذف شد.
        crate::defaults::seed_if_empty(self);
    }
}
