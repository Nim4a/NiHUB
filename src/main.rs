#![windows_subsystem = "windows"]
// ---------------------------------------------------------------------------
// Gadget Hub — برنامهٔ مادر مدرن برای گجت‌های دسکتاپ
//
// یک میزبان سبک (Rust + tao + WebView2) که:
//   * گجت‌های بومی خودمان (exe) را اجرا می‌کند،
//   * گجت‌های قدیمی 8GadgetPack / Windows Sidebar (HTML/JS با gadget.xml)
//     را در یک WebView2 میزبانی می‌کند و با shim.js سازگار می‌سازد،
//   * پنجرهٔ «NiHUB» را برای مدیریت/نصب/تنظیمات نشان می‌دهد.
// ---------------------------------------------------------------------------

mod audio;
mod embed;
mod rpc;
mod scan;
mod store;
mod defaults;
mod win;

use std::collections::{HashMap, HashSet};
use std::path::PathBuf;
use std::process::Child;
use std::sync::atomic::Ordering;
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use tao::dpi::{LogicalSize, PhysicalPosition, PhysicalSize, Size};
use tao::event::{Event, WindowEvent};
use tao::event_loop::{ControlFlow, EventLoopBuilder, EventLoopProxy, EventLoopWindowTarget};
use tao::platform::windows::{WindowBuilderExtWindows, WindowExtWindows};
use tao::window::{Window, WindowBuilder};
use wry::{WebView, WebViewBuilder, WebViewBuilderExtWindows};

/* عرض نوار کنترل که بیرون از کادر گجت، در گاتر سمت راست می‌نشیند */
const CHROME_W: i32 = 22;
/// ارتفاع نوارِ «اندازه» که شیم در پایین پنجرهٔ تنظیمات می‌کارد (`#gh-size`).
/// یک عدد برای همهٔ ویجت‌ها: میزبان همان‌قدر به ارتفاع پنجرهٔ دیالوگ اضافه
/// می‌کند تا نوار روی دکمه‌های OK/Cancel خودِ اسکین نیفتد. اگر این عدد با
/// ارتفاع نوار در shim.js فرق کند، ستینگ دوباره به‌هم می‌ریزد.
const GH_ROW_H: i32 = 30;

const SHIM: &str = include_str!("shim.js");
const ICO: &[u8] = include_bytes!("../assets/hub.ico");

/// مسیر آیکونِ روی دیسک (همان فایلی که برای سینی نوشته می‌شود) تا هر پنجره
/// آیکون نوار عنوانش را از آن بگیرد.
static ICON_PATH: std::sync::Mutex<Option<String>> = std::sync::Mutex::new(None);
const TITLE: &str = "NiHUB";
const TICK_MS: u64 = 250;
/// فاصلهٔ راهاندازی بین دو گجت. کمتر از این، ساخت وبویوی دوم را قفل میکند
/// (تستشده: ۴۶ms و ۲۵۰ms هر دو قفل شدند).
/* فاصلهٔ ساختِ گجت‌ها موقع بوت: ۳ ثانیه یعنی ۱۲ گجت ~۳۶ ثانیه؛ کاربر هاب را
   می‌دید و ویجت‌ها را نه. کمتر از ~۲ ثانیه، ساختِ WebView2 قفل می‌کند و بقیه
   هرگز بالا نمی‌آیند (تست شد: ۷۰۰ms ⇒ فقط ۲ گجت). ۲۰۰۰ امن است.
   ⚠️ ۱۲۰۰ بود و «گاهی» قفل می‌کرد: دو بوتِ متوالی روی گجتِ دوم
   (`build:webview_begin` و هیچ `build:webview_ok`) یخ زدند و هاب با نخِ UIِ
   قفل‌شده زنده ماند (دسکتاپ خالی، `mgr.launch` هم `true` می‌داد). عدد برگشت
   به همان ۲۰۰۰ اندازه‌گیری‌شده. */
const BOOT_GAP_MS: u64 = 2000;

/* ---- نگهبانِ نخِ UI (watchdog) ----------------------------------------
   ساختِ وب‌ویو می‌تواند «گاهی» روی گجتِ دوم قفل کند: نخِ UI بلوکه می‌شود،
   پروسه زنده می‌ماند، پنجره‌ها ساخته نمی‌شوند و `mgr.launch` هم `true` می‌دهد.
   هیچ تایمری درونِ همان نخ نمی‌تواند نجات بدهد ⇒ یک نخِ جداگانه ضربانِ نخِ UI
   را می‌پاید و اگر `GH_WD_MS` (پیش‌فرض ۹۰s) نگذشت، خودش پروسه را دوباره
   بالا می‌آورد. بلوکه‌های عمدی (منوی ترای/مسیج‌باکس) با `Busy` پوشانده
   می‌شوند تا «هنگ» شمرده نشوند. */
static HB_MS: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(0);
static BUSY: std::sync::atomic::AtomicUsize = std::sync::atomic::AtomicUsize::new(0);
static T0: std::sync::OnceLock<Instant> = std::sync::OnceLock::new();

fn now_ms() -> u64 {
    Instant::now()
        .duration_since(*T0.get_or_init(Instant::now))
        .as_millis() as u64
}
/// هر تیکِ نخِ UI این را صدا می‌زند
fn beat() {
    HB_MS.store(now_ms(), Ordering::Relaxed);
}
/// نگه‌دارندهٔ «بلوکهٔ عمدی» (RAII): تا زنده است نگهبان شلیک نمی‌کند
struct Busy;
impl Busy {
    fn new() -> Self {
        BUSY.fetch_add(1, Ordering::Relaxed);
        Busy
    }
}
impl Drop for Busy {
    fn drop(&mut self) {
        BUSY.fetch_sub(1, Ordering::Relaxed);
    }
}

fn start_watchdog() {
    let lim: u64 = std::env::var("GH_WD_MS")
        .ok()
        .and_then(|v| v.trim().parse::<u64>().ok())
        .unwrap_or(90_000);
    beat();
    std::thread::spawn(move || {
        let mut last = Instant::now();
        loop {
            std::thread::sleep(Duration::from_secs(4));
            let now = Instant::now();
            let gap = now.duration_since(last);
            last = now;
            /* اگر خودِ همین نخ هم بیدار نشده (سیستم خواب/هایبرنت بوده) این «هنگ» نیست؛
               `Instant` روی ویندوز در خواب هم جلو می‌رود، پس بی این گارد بعد از هر
               بیدارشدن هاب را بی‌دلیل ری‌استارت می‌کرد. */
            if gap.as_secs() > 30 {
                beat();
                let d = store::appdata_dir();
                let _ = std::fs::create_dir_all(&d);
                if let Ok(mut f) = std::fs::OpenOptions::new()
                    .create(true)
                    .append(true)
                    .open(d.join("hub-watchdog.log"))
                {
                    use std::io::Write;
                    let _ = writeln!(
                        f,
                        "t+{}s  suspended {}s -> heartbeat reset, no restart",
                        now_ms() / 1000,
                        gap.as_secs()
                    );
                }
                continue;
            }
            if BUSY.load(Ordering::Relaxed) > 0 {
                continue;
            }
            let since = now_ms().saturating_sub(HB_MS.load(Ordering::Relaxed));
            if since <= lim {
                continue;
            }
            let d = store::appdata_dir();
            let _ = std::fs::create_dir_all(&d);
            if let Ok(mut f) = std::fs::OpenOptions::new()
                .create(true)
                .append(true)
                .open(d.join("hub-watchdog.log"))
            {
                use std::io::Write;
                let _ = writeln!(f, "t+{}s  watchdog: UI stalled {}s -> restart", now_ms() / 1000, since / 1000);
            }
            crate::rpc::rlog(&format!("watchdog:restart stalled={}s", since / 1000));
            if let Ok(exe) = std::env::current_exe() {
                let p = exe.to_string_lossy().replace('\'', "''");
                let _ = std::process::Command::new("powershell")
                    .args([
                        "-NoProfile",
                        "-WindowStyle",
                        "Hidden",
                        "-Command",
                        &format!("Start-Sleep -Seconds 2; Start-Process -FilePath '{}'", p),
                    ])
                    .spawn();
            }
            std::process::exit(0);
        }
    });
}

thread_local! {
    /// آیا همین حالا داخل `vb.build()` هستیم؟ ساخت WebView2 پمپ پیام تودرتو
    /// اجرا میکند؛ اگر در آن پمپ وبویوی تازهای بسازیم قفل میشود.
    static IN_BUILD: std::cell::Cell<bool> = const { std::cell::Cell::new(false) };
}

/// `IN_BUILD` را تا پایان عمرش روشن نگه میدارد.
struct BuildGuard;
impl BuildGuard {
    fn new() -> Self {
        IN_BUILD.with(|f| f.set(true));
        BuildGuard
    }
}
impl Drop for BuildGuard {
    fn drop(&mut self) {
        IN_BUILD.with(|f| f.set(false));
    }
}

// ---------------------------------------------------------------------------
// رویدادهای داخلی (فقط پنجره‌ها روی ترد اصلی ساخته می‌شوند)
// ---------------------------------------------------------------------------

#[derive(Debug, Clone)]
pub enum UserEvent {
    Launch(String),
    Stop(String),
    ApplyPrefs,
    /// رنگ/شفافیت پسزمینهٔ گجتها — زنده به همهٔ صفحههای باز فشار داده میشود
    Style { color: String, alpha: u8 },
    ShowManager,
    /// اندازهٔ درصدی گجت از پنجرهٔ مدیریت (id, pct)
    Size(String, i32),
    /// اندازهٔ صریح پنجره بر حسب پیکسل CSS — از پنل تنظیمات خودِ گجت
    SizePx(String, i32, i32),
    /// اندازهٔ صریح بر حسب پیکسل CSS که خودِ میزبان در ضریبِ نمایشگر ضرب می‌کند
    SizeCssPx(String, i32, i32),
    /// اندازهٔ دقیقِ پنجره به پیکسلِ CSS، بدونِ ضریبِ زوم/درصد
    SizeFit(String, i32, i32),
    Quit,
    /// جایگاههای گزارششده از صفحهٔ مدیر — گجتها همانجا جاسازی میشوند
    Slots(Vec<embed::Slot>),
    Ipc {
        id: String,
        call: String,
        args: serde_json::Value,
    },
    /// کشیدن‌و‌رهاکردنِ فایل/میانبر روی پنجرهٔ گجت (مسیرها از WebView2)
    Drop { id: String, paths: Vec<String> },
}

fn key_of(id: &str, role: &str) -> String {
    format!("{}|{}", id, role)
}

/// percent-encode برای مسیر/کوئری (rpc.rs خودش decode می‌کند)
/// هل دادن یک پنجرهٔ گجت به داخل محدودهٔ کارِ همان مانیتوری که رویش افتاده.
/// گجت ذخیره‌شده در پایین مانیتور دوم با بزرگ‌شدن خودکار از لبهٔ پایین بیرون
/// می‌زد و زیر نوار وظیفه بریده می‌شد؛ قبل از هر settle این‌جا گیرش می‌اندازیم.
fn fit_on_monitor(x: i32, y: i32, w: i32, h: i32) -> (i32, i32) {
    let (l, t, mw, mh) = win::work_area_at(x + w / 2, y + h / 2);
    (
        x.clamp(l, (l + mw - w).max(l)),
        y.clamp(t, (t + mh - h).max(t)),
    )
}

fn pct(s: &str) -> String {
    let mut o = String::with_capacity(s.len());
    for b in s.bytes() {
        match b {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => o.push(b as char),
            _ => o.push_str(&format!("%{:02X}", b)),
        }
    }
    o
}

#[derive(Clone, Copy, PartialEq)]
enum Style {
    Widget,
    Manager,
    Flyout,
}

struct Spec {
    id: String,
    dir: String,
    name: String,
    html: String,
    url: String,
    role: &'static str,
    style: Style,
    w: i32,
    h: i32,
    x: i32,
    y: i32,
    on_top: bool,
    zoom: f64,
    dpr: f64,
    manual: bool,
    bw: i32,
    bh: i32,
}

struct Win {
    hwnd: isize,
    window: Window,
    webview: WebView,
    id: String,
    role: &'static str,
    html: String,
    w: i32,
    h: i32,
    base_url: String,
    /// مقیاس محتوای گجت (۱٫۰ = اندازهٔ طبیعی اسکین). کاربر با کشیدن لبه
    /// تغییرش می‌دهد؛ اسکین‌های قدیمی absolute هستند و reflow نمی‌شوند،
    /// پس جعبه را کش نمی‌کشیم — کل محتوا زوم می‌شود.
    zoom: f64,
    /// dpr خودِ صفحه؛ مبنای تبدیل اندازهٔ فیزیکی پنجره به CSS
    dpr: f64,
    /// dpr پایهٔ صفحه در زوم ۱ — یک‌بار یاد گرفته می‌شود و مرجع همهٔ
    /// محاسبات درصد است. dpr گزارش‌شده با زوم تغییر می‌کند
    /// (۱٫۴۸۵۴×۱٫۵=۲٫۲۲۸)، پس استفادهٔ مستقیم از آن باعث می‌شد هر
    /// تغییر درصد، مبنا را جابه‌جا کند و اندازه‌ها بپرند.
    dpr0: f64,
    /// خودمان همین حالا اندازه را ست کرده‌ایم → Resized بعدی zoom نسازد
    sizing: bool,
    /// کاربر اندازه را دستی کشیده → گزارش اندازهٔ محتوا نادیده گرفته شود
    manual: bool,
    /// جعبهٔ طبیعی اسکین در CSS (مرجع زوم؛ هرگز با اندازهٔ کشیده عوض نمیشود)
    bw: i32,
    bh: i32,
    /// تا زمانی که صفحه اندازهٔ واقعیاش را گزارش نکرده، پنجره پنهان میماند
    shown: bool,
    /// موس روی خودِ ویجت است → پنجره یک گاترِ موقت برای نوار کنترل دارد و
    /// اندازهٔ گزارششدهٔ آن لحظه نباید «مبنای» ذخیرهشده را خراب کند
    hover: bool,
    /// لحظهٔ ساخت (برای نمایش اضطراری اگر گزارش اندازه هرگز نرسد)
    born: Instant,
}

struct App {
    store: Arc<store::Store>,
    open: Arc<Mutex<HashMap<String, String>>>,
    proxy: EventLoopProxy<UserEvent>,
    port: u16,
    token: String,
    wins: HashMap<String, Win>,
    procs: HashMap<String, Child>,
    pending: Vec<UserEvent>,
    /// صف راهاندازی گجتها در استارتاپ. اگر WebView2 چند ویو را پشتسرهم
    /// بسازد، موقتاً با 0x8007139F شکست میخورد و گجت بیصدا گم میشد؛
    /// پس هر تیک (۲۵۰ms) فقط یک گجت ساخته میشود.
    boot_q: Vec<String>,
    /// چند بار ساخت ویو برای هر گجت شکست خورده (سقف retry)
    launch_tries: HashMap<String, u32>,
    /// زودترین زمانی که گجت بعدی صف راهاندازی شود
    boot_next: std::time::Instant,
    /// یک‌بار تنظیمِ اندازهٔ پنجره بعد از ساخت (پیش‌تر صفحه می‌توانست با
    /// گزارش‌های خودش پنجره را ۱۳۰۰px کند؛ حالا میزبان یک‌بار اندازهٔ استور
    /// را تحمیل می‌کند و تمام).
    settle: Vec<(std::time::Instant, String, i32, i32)>,
    /// پنجره‌هایی که اولین اندازهٔ محتوایشان اعمال شده (بعد از آن قفل)
    fitted: std::collections::HashSet<String>,
    move_buf: HashMap<String, (i32, i32)>,
    /// زمان نمایش هر فلای‌اوت — تا از‌دست‌دادن فوکوس در همان لحظهٔ باز شدن
    /// باعث بسته‌شدن فوری پنل نشود.
    flyout_shown_at: HashMap<String, std::time::Instant>,
    /// زمان تیک بعدیِ خالی‌کردن حافظهٔ WebView2 (فقط وقتی کاربر idle است)
    next_trim: std::time::Instant,
    /// پنجرهٔ فعال ویندوز در لحظهٔ باز شدن فلای‌اوت.
    flyout_fg0: HashMap<String, isize>,
    /// گجت‌هایی که درصد اندازه‌شان پس از گزارش dpr صفحه اعمال شده است.
    pct_done: HashSet<String>,
    zoom_buf: HashMap<String, f64>,
    manual_buf: HashMap<String, bool>,
    base_buf: HashMap<String, (i32, i32)>,
    /// مبنای فیزیکی پنجره در زوم ۱ (ثابت، مرجع تغییر اندازه)
    win_base: HashMap<String, (i32, i32)>,
    /// گجت‌هایی که مبنای «قاب = کارت» برایشان یک‌بار تصحیح شده است
    /// (ضدِ جابه‌جایی مکرر؛ تصحیح فقط یک بار در آغاز اجرا انجام می‌شود)
    strip_fixed: std::collections::HashSet<String>,
    /// لحظهٔ راه‌اندازی: تصحیح مبنا فقط در پنجرهٔ کوتاه آغاز اجرا معتبر است
    boot_at: std::time::Instant,
    /* مقیاس نمایشگرِ بدونِ زوم (کش سراسری؛ در برابر جفت‌های ناهمگام dpr/zoom مقاوم) */
    scr_scale: f64,
    /// (id، zoom مبنا، عرض، ارتفاع، زمان گرفتن دسته) — تغییر اندازهٔ کاربر
    rz_armed: Option<(String, f64, i32, i32, Instant)>,
    /// اندازهٔ مبنا هنگام شروع درگ تغییر اندازه از خود صفحه (شناسه، w، h)
    rz_origin: Option<(String, i32, i32)>,
    /// ضریب تبدیل CSS→فیزیکی همان درگ (شناسه، k)
    rz_scale: Option<(String, f64)>,
    /// مبدأ فیزیکی درگ تغییر اندازه: (شناسه، mx, my, px, py, w, h)
    /// مختصات موس از ویندوز گرفته می‌شود، نه از صفحه: زوم‌کردن WebView
    /// مختصات CSS را وسط درگ جابه‌جا می‌کند و لبه از موس عقب می‌ماند.
    rz_start: Option<(String, i32, i32, i32, i32, i32, i32)>,
    size_buf: HashMap<String, (i32, i32)>,
    /// اولین جعبهٔ اندازه‌گیری‌شدهٔ هر دیالوگِ ستینگ؛ رشدهای بعدی نادیده
    settings_box: HashMap<String, (i32, i32)>,
    user_sized: HashSet<String>,
    /// آخرین مستطیلی که برای هر گجت exe دیدیم/گذاشتیم: (x, y, w, h)
    /// فقط برای تشخیص تغییر اندازه و پرهیز از place تکراری استفاده می‌شود.
    exe_last: HashMap<String, (i32, i32, i32, i32)>,
    booted: bool,
    /// آخرین شمارهٔ توالیِ کلیپ‌بورد که گجت‌ها از آن باخبرند
    clip_seq: u32,
    /// عکس فوریِ لحظهٔ باز شدن دیالوگ تنظیمات هر گجت: (رکورد گجت، تنظیماتش).
    /// دکمهٔ «انصراف» باید همهچیز را به همین حالت برگرداند.
    oset: HashMap<String, (store::Entry, HashMap<String, serde_json::Value>)>,
    hub: embed::Hub,
}

// ---------------------------------------------------------------------------
// main
// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// تک‌اجرا (named mutex) + کانال فعال‌سازی
// ---------------------------------------------------------------------------
const ACTIVATE_PORT: u16 = 59347;

/// true = این نمونه، نمونهٔ اصلی است؛ false = نمونهٔ دیگری در حال اجراست
fn single_instance() -> bool {
    unsafe extern "system" {
        fn CreateMutexW(attrs: *mut core::ffi::c_void, owner: i32, name: *const u16) -> isize;
        fn GetLastError() -> u32;
    }
    let name: Vec<u16> = "Global\\gadget_hub_single"
        .encode_utf16()
        .chain(std::iter::once(0))
        .collect();
    unsafe {
        let h = CreateMutexW(std::ptr::null_mut(), 0, name.as_ptr());
        if h == 0 {
            return true;
        }
        if GetLastError() == 183 {
            // ERROR_ALREADY_EXISTS → به نمونهٔ اصلی بگو پنجره را رو کند، بعد خارج شو
            if let Ok(mut s) = std::net::TcpStream::connect_timeout(
                &std::net::SocketAddr::from(([127, 0, 0, 1], ACTIVATE_PORT)),
                Duration::from_millis(800),
            ) {
                use std::io::Write;
                let _ = s.write_all(b"show\n");
                let _ = s.flush();
            }
            return false;
        }
        true
    }
}

/// شنوندهٔ فعال‌سازی روی یک پورت ثابت لوکال؛ اجرای دوبارهٔ برنامه = باز شدن مرکز کنترل
fn activate_listener(proxy: EventLoopProxy<UserEvent>) {
    std::thread::spawn(move || {
        let addr = std::net::SocketAddr::from(([127, 0, 0, 1], ACTIVATE_PORT));
        let l = match std::net::TcpListener::bind(addr) {
            Ok(l) => l,
            Err(_) => return,
        };
        for c in l.incoming() {
            if c.is_ok() {
                let _ = proxy.send_event(UserEvent::ShowManager);
            }
        }
    });
}

fn main() {
    /* `gadget_hub.exe --quit` → از نمونهٔ در حال اجرا بخواه تمیز بسته شود و خودت خارج شو.
       نصب‌کنندهٔ NSIS پیش از جای‌گزینیِ فایل‌ها همین را صدا می‌زند؛ `taskkill /F`
       پروفایلِ WebView2 را نیمه‌کاره می‌گذاشت و بوتِ بعدی روی ۲ گجت قفل می‌کرد. */
    if std::env::args().any(|a| a == "--quit") {
        let _ = crate::rpc::request_quit();
        return;
    }
    // نمونهٔ تکراری هیچ سرور/آیکون/پنجرهٔ جدا نمی‌سازد
    if !single_instance() {
        return;
    }

    /* پروفایلِ WebView2 بیرون از پوشهٔ نصب: داخلِ پوشهٔ نصب با کیلِ سختِ پروسه
       خراب می‌شد و بوتِ بعدی روی ۲ گجت قفل می‌کرد (دو بار اندازه‌گیری شد). */
    {
        let d = store::appdata_dir().join("webview2");
        let _ = std::fs::create_dir_all(&d);
        unsafe { std::env::set_var("WEBVIEW2_USER_DATA_FOLDER", &d) };
    }

    // نگهبانِ نخِ UI: اگر ساختِ وب‌ویو قفل کرد، خودش پروسه را دوباره بالا می‌آورد
    start_watchdog();

    // نمونه‌بردار CPU/RAM برای گجت‌های legacy (System.Machine در مرورگر وجود ندارد)
    crate::win::start_perf_sampler();
    // ثبت هر panic (حتی آن‌هایی که tao با catch_unwind می‌بلعد) روی دیسک
    std::panic::set_hook(Box::new(|info| {
        let d = store::appdata_dir();
        let _ = std::fs::create_dir_all(&d);
        let loc = info
            .location()
            .map(|l| format!("{}:{}:{}", l.file(), l.line(), l.column()))
            .unwrap_or_else(|| "?".to_string());
        let msg = if let Some(s) = info.payload().downcast_ref::<&str>() {
            (*s).to_string()
        } else if let Some(s) = info.payload().downcast_ref::<String>() {
            s.clone()
        } else {
            "?".to_string()
        };
        let bt = std::backtrace::Backtrace::force_capture();
        if let Ok(mut f) = std::fs::OpenOptions::new()
            .create(true)
            .append(true)
            .open(d.join("panic.log"))
        {
            use std::io::Write;
            let _ = writeln!(f, "=== PANIC at {} ===\n{}\n{}\n", loc, msg, bt);
            let _ = f.flush();
        }
    }));

    let store = Arc::new(store::Store::load());
    store.spawn_saver();
    store.ensure_defaults();
    crate::defaults::seed_new_widgets(&store);   /* گجت‌های تازه (مثل یادداشت) در نصب‌های موجود هم ثبت شوند */

    // آیکون تری از منابع داخل خود برنامه روی دیسک نوشته می‌شود
    let icon_path = {
        let d = store::appdata_dir();
        let _ = std::fs::create_dir_all(&d);
        let p = d.join("hub.ico");
        if !p.exists() {
            let _ = std::fs::write(&p, ICO);
        }
        p.to_string_lossy().to_string()
    };

    if let Ok(mut g) = ICON_PATH.lock() {
        *g = Some(icon_path.clone());
    }
    let event_loop = EventLoopBuilder::<UserEvent>::with_user_event().build();
    let proxy: EventLoopProxy<UserEvent> = event_loop.create_proxy();
    activate_listener(proxy.clone());
    let open: Arc<Mutex<HashMap<String, String>>> = Arc::new(Mutex::new(HashMap::new()));

    let ctx = match rpc::start(store.clone(), proxy.clone(), open.clone()) {
        Ok(c) => c,
        Err(e) => {
            let _b = Busy::new();
            win::message_box(
                &format!("سرور داخلی راه نیفتاد:\n{}", e),
                TITLE,
                win::MB_ICONERROR,
            );
            return;
        }
    };

    win::tray_create(TITLE, Some(&icon_path));

    let mut app = App {
        store,
        open,
        proxy: proxy.clone(),
        port: ctx.port,
        token: ctx.token.clone(),
        wins: HashMap::new(),
        procs: HashMap::new(),
        pending: Vec::new(),
        boot_q: Vec::new(),
        settle: Vec::new(),
        fitted: std::collections::HashSet::new(),
        launch_tries: HashMap::new(),
        boot_next: std::time::Instant::now(),
        move_buf: HashMap::new(),
        flyout_shown_at: HashMap::new(),
        next_trim: std::time::Instant::now() + Duration::from_secs(25),
        flyout_fg0: HashMap::new(),
        pct_done: HashSet::new(),
        zoom_buf: HashMap::new(),
        manual_buf: HashMap::new(),
        base_buf: HashMap::new(),
        win_base: HashMap::new(),
        strip_fixed: std::collections::HashSet::new(),
        boot_at: std::time::Instant::now(),
        scr_scale: 0.0,
        rz_armed: None,
        rz_origin: None,
        rz_scale: None,
            rz_start: None,
        size_buf: HashMap::new(),
        settings_box: HashMap::new(),
        user_sized: HashSet::new(),
        exe_last: HashMap::new(),
        booted: false,
        clip_seq: win::clip_seq(),
        oset: HashMap::new(),
        hub: embed::Hub::new(),
    };

    let mut next_tick = Instant::now() + Duration::from_millis(TICK_MS);

    event_loop.run(move |event, target, cf| {
        *cf = ControlFlow::WaitUntil(next_tick);

        match event {
            Event::MainEventsCleared => {
                beat();
                if !app.booted {
                    app.booted = true;
                    app.boot(target);
                }

                for ev in std::mem::take(&mut app.pending) {
                    app.dispatch(target, cf, ev);
                }

                if Instant::now() >= next_tick {
                    next_tick = Instant::now() + Duration::from_millis(TICK_MS);
                    app.tick(target, cf);
                    /* اندازهٔ یک‌باره: اگر صفحه/شیم پنجره را بزرگ کرده باشد،
                       به اندازهٔ استور برگردان (فقط یک‌بار). */
                    let now = Instant::now();
                    let due: Vec<(String, i32, i32)> = app
                        .settle
                        .iter()
                        .filter(|(t, _, _, _)| *t <= now)
                        .map(|(_, id, w, h)| (id.clone(), *w, *h))
                        .collect();
                    app.settle.retain(|(t, _, _, _)| *t > now);
                    for (id, w, h) in due {
                        crate::rpc::rlog(&format!("settle:skip id={} ({}x{})", id, w, h));
                    }
                }
            }

            Event::UserEvent(ev) => app.pending.push(ev),

            Event::WindowEvent { window_id, event, .. } => match event {
                WindowEvent::CloseRequested => {
                    if let Some(k) = app.key_for_window(window_id) {
                        if k.ends_with("|manager") {
                            if let Some(w) = app.wins.get(&k) {
                                let _ = w.window.set_visible(false);
                            }
                        } else {
                            app.close_key(&k);
                        }
                    }
                }
                WindowEvent::Focused(focused) => {
                    /* فلای‌اوت مثل منوی کشویی رفتار کند: با کلیک هرجای دیگر
                       (چه پنجرهٔ خود گجت، چه برنامهٔ دیگر) بسته شود. بدون این،
                       پنل زیر گجت باز می‌ماند و «گیر می‌کند».

                       دو راه بررسی می‌شود چون پنجرهٔ WebView2 همیشه فوکوس
                       نمی‌گیرد: از‌دست‌دادن فوکوس خود فلای‌اوت، و گرفتن فوکوس
                       توسط پنجرهٔ اصلی گجت. */
                    if let Some(k) = app.key_for_window(window_id) {
                        let fresh = |key: &str| {
                            app.flyout_shown_at
                                .get(key)
                                .map(|t| t.elapsed() < Duration::from_millis(400))
                                .unwrap_or(false)
                        };
                        let hide = |key: &str| {
                            if let Some(w) = app.wins.get(key) {
                                let _ = w.window.set_visible(false);
                            let _ = w.webview.set_visible(false);
                            }
                        };
                        if k.ends_with("|main") && focused {
                            let fk = format!("{}|flyout", k.trim_end_matches("|main"));
                            if app.wins.contains_key(&fk) && !fresh(&fk) {
                                hide(&fk);
                            }
                        }
                    }
                }
                WindowEvent::Resized(sz) => {
                    /* تغییر اندازهٔ دستی گجت.

                       فرمول واحد: پنجره = مبنا × زوم (هر دو فیزیکی).
                       مبنا یک‌بار در build قفل شده، پس نسبت اندازهٔ جدید
                       به مبنا دقیقاً همان زومِ خواسته‌شده است.

                       فقط بعد از گرفتن دستهٔ resize (rz_armed) عمل می‌کنیم؛
                       Resizedهای خودی در راه‌اندازی و چیدمان نباید گجت را
                       زوم کنند. اسکین‌های قدیمی absolute هستند و reflow
                       نمی‌شوند، پس محتوا با webview.zoom بزرگ می‌شود —
                       همان رفتار سایدبار. */
                    if let Some(k) = app.key_for_window(window_id) {
                        if k.ends_with("|main") {
                            let id = k.split('|').next().unwrap_or("").to_string();
                            let mut arm = false;
                            if let Some((aid, _, _, _, t)) = app.rz_armed.clone() {
                                if aid == id && t.elapsed() < Duration::from_secs(8) {
                                    arm = true;
                                } else if aid == id {
                                    app.rz_armed = None;
                                }
                            }
                            crate::rpc::rlog(&format!(
                                "rsz:evt id={} sz={}x{} arm={} base={:?}",
                                id, sz.width, sz.height, arm, app.win_base.get(&id)
                            ));
                            /* ── وب‌ویو باید پنجره را دنبال کند ─────────────────────
                               set_inner_size پنجره را بزرگ می‌کرد ولی child webview
                               روی ابعادِ قبلی می‌ماند (innerWidth ثابت ۴۰۰ می‌ماند و
                               داکِ ۱۳۸۰px مجبور می‌شد به ۲۸٪ کوچک شود). این‌جا
                               bounds وب‌ویو روی کلِ ناحیهٔ کلاینت ست می‌شود. */
                            if let Some(w) = app.wins.get(&k) {
                                let cs = w.window.inner_size();
                                let sf = w.window.scale_factor();
                                if sf > 0.5 && cs.width > 10 && cs.height > 10 {
                                    let slot = embed::Slot {
                                        id: id.clone(),
                                        x: 0.0,
                                        y: 0.0,
                                        w: cs.width as f64 / sf,
                                        h: cs.height as f64 / sf,
                                    };
                                    embed::set_bounds(&w.webview, &slot, sf);
                                }
                            }
                            if arm {
                                let (nw0, nh0) = (sz.width as i32, sz.height as i32);
                                let old_zoom = app.wins.get(&k).map(|w| w.zoom).unwrap_or(1.0);
                                let old_sz = app
                                    .wins
                                    .get(&k)
                                    .map(|w| (w.w, w.h))
                                    .unwrap_or((0, 0));
                                let base = app.win_base.get(&id).copied();

                                let (px, py) = app
                                    .wins
                                    .get(&k)
                                    .and_then(|w| w.window.outer_position().ok())
                                    .map(|p| (p.x, p.y))
                                    .unwrap_or((0, 0));

                                /* ---- ریسایز = مقیاسِ متناسب، نه کشیدن آزاد ----
                                   اسکین‌های قدیمی با position:absolute چیده
                                   شده‌اند و body‌شان عرض/ارتفاع ثابت دارد.
                                   پنجره اگر عرض و ارتفاع را مستقل بگیرد،
                                   viewport با جعبهٔ body یکی نمی‌ماند و محتوا
                                   بریده می‌شود (knob صدا از پایین کات می‌شد).
                                   پس نسبت تصویر جعبه حفظ می‌شود و از هر دو
                                   بُعد کوچک‌ترین زوم گرفته می‌شود؛ سقف هم
                                   فضای آزاد تا مانع بعدی است. */
                                if let Some(base) = base {
                                    if base.0 > 40 && base.1 > 40 {
                                        let (wl, wt, ww, wh) = win::work_area_at(px + 20, py + 20);
                                        let mut max_r = wl + ww;
                                        let mut max_b = wt + wh;
                                        for (k2, w2) in app.wins.iter() {
                                            if k2 == &k || !k2.ends_with("|main") {
                                                continue;
                                            }
                                            if let Ok(p2) = w2.window.outer_position() {
                                                let s2 = w2.window.inner_size();
                                                let (ax, ay) = (p2.x, p2.y);
                                                let (ar, ab) = (
                                                    p2.x + s2.width as i32,
                                                    p2.y + s2.height as i32,
                                                );
                                                let vo = (py + nh0).min(ab) - py.max(ay);
                                                if vo > 4 && ax >= px + 40 && ax < max_r {
                                                    max_r = ax;
                                                }
                                                let ho = (px + nw0).min(ar) - px.max(ax);
                                                if ho > 4 && ay >= py + 40 && ay < max_b {
                                                    max_b = ay;
                                                }
                                            }
                                        }
                                        {
                                            let pids: Vec<u32> = app
                                                .procs
                                                .values()
                                                .map(|c| c.id())
                                                .collect();
                                            let (fr, fb) = win::foreign_limits(
                                                px, py, nw0, nh0, std::process::id(), &pids,
                                            );
                                            max_r = max_r.min(fr);
                                            max_b = max_b.min(fb);
                                        }

                                        let z_h = nh0 as f64 / base.1 as f64;
                                        let z_w = nw0 as f64 / base.0 as f64;
                                        let mut z = z_h.min(z_w);
                                        let z_room = ((max_r - px) as f64 / base.0 as f64)
                                            .min((max_b - py) as f64 / base.1 as f64);
                                        if z_room > 0.35 {
                                            z = z.min(z_room);
                                        }
                                        /* قانون یکپارچه: همهٔ مسیرهای اندازه فقط ۷۵–۱۵۰٪ */
                                        z = z.clamp(0.5, 1.5);

                                        let nw = ((base.0 as f64 * z).round() as i32).max(80);
                                        let nh = ((base.1 as f64 * z).round() as i32).max(60);
                                        if nw != nw0 || nh != nh0 {
                                            if let Some(w) = app.wins.get_mut(&k) {
                                                let _ = w.window.set_inner_size(
                                                    PhysicalSize::new(nw as u32, nh as u32),
                                                );
                                            }
                                            crate::rpc::rlog(&format!(
                                                "rsz:fit id={} want={}x{} got={}x{} z={:.3}",
                                                id, nw0, nh0, nw, nh, z
                                            ));
                                        }
                                        if (z - old_zoom).abs() > 0.004 {
                                            if let Some(w) = app.wins.get(&k) {
                                                let _ = w.webview.zoom(z);
                                            }
                                            app.zoom_buf.insert(id.clone(), z);
                                            app.manual_buf.insert(id.clone(), true);
                                            if let Some(w) = app.wins.get_mut(&k) {
                                                w.zoom = z;
                                                w.manual = true;
                                                w.w = nw;
                                                w.h = nh;
                                            }
                                            app.size_buf.insert(id.clone(), (nw, nh));
                                        }
                                    }
                                } else if let Some(w) = app.wins.get_mut(&k) {
                                    if nw0 > 40 && nh0 > 40 && (nw0 != old_sz.0 || nh0 != old_sz.1) {
                                        w.w = nw0;
                                        w.h = nh0;
                                        app.size_buf.insert(id.clone(), (nw0, nh0));
                                    }
                                }
                            }
                        }
                    }
                }
                WindowEvent::Moved(p) => {
                    if let Some(k) = app.key_for_window(window_id) {
                        if k.ends_with("|manager") {
                            app.move_buf.insert("@manager".into(), (p.x, p.y));
                        } else if k.ends_with("|main") {
                            /* فقط پنجرهٔ اصلی موقعیت گجت را تعیین می‌کند.
                               قبلاً `k.split('|').next()` شناسه را از کلید
                               می‌گرفت و فلای‌اوت هم همان شناسه را داشت، پس
                               جای فلای‌اوت روی گجت اصلی ذخیره می‌شد و گجت
                               بعد از هر بار باز/بسته شدن فلای‌اوت می‌پرید. */
                            let id = k.split('|').next().unwrap_or("").to_string();
                            app.move_buf.insert(id, (p.x, p.y));
                        }
                    }
                }
                WindowEvent::Destroyed => {
                    if let Some(k) = app.key_for_window(window_id) {
                        app.wins.remove(&k);
                    }
                }
                _ => {}
            },

            Event::LoopDestroyed => {
                win::tray_remove();
            }

            _ => {}
        }
    });
}

// ---------------------------------------------------------------------------
// App
// ---------------------------------------------------------------------------

impl App {
    fn key_for_window(&self, wid: tao::window::WindowId) -> Option<String> {
        self.wins
            .iter()
            .find(|(_, w)| w.window.id() == wid)
            .map(|(k, _)| k.clone())
    }

    fn boot(&mut self, target: &EventLoopWindowTarget<UserEvent>) {
        let p = self.store.snapshot();
        let enabled: Vec<String> = p
            .installed
            .iter()
            .filter(|e| e.enabled)
            .map(|e| e.id.clone())
            .collect();
        if enabled.is_empty() {
            // هیچ گجتی فعال نیست → اول کاربر را به NiHUB می‌بریم
            self.show_manager(target);
        } else {
            // یکییکی (هر تیک) ساخته میشوند؛ ساخت پشتسرهم ۹ ویو وبویو۲ را
            // به خطای موقت 0x8007139F میانداخت و گجت بیصدا گم میشد.
            self.boot_q = enabled;
        }
    }

    fn dispatch(
        &mut self,
        target: &EventLoopWindowTarget<UserEvent>,
        cf: &mut ControlFlow,
        ev: UserEvent,
    ) {
        match ev {
            UserEvent::Launch(id) => self.launch(target, &id),
            UserEvent::Stop(id) => self.stop(&id),
            UserEvent::ApplyPrefs => self.apply_prefs(),
            UserEvent::Style { color, alpha } => self.apply_style(&color, alpha),
            UserEvent::ShowManager => self.show_manager(target),
            UserEvent::Size(id, pct) => self.apply_pct(&id, pct),
            UserEvent::SizePx(id, w, h) => self.set_window_px(&id, w, h),
            UserEvent::SizeCssPx(id, w, h) => self.set_window_css(&id, w, h),
            UserEvent::SizeFit(id, w, h) => self.set_window_fit(&id, w, h),
            UserEvent::Quit => self.quit(cf),
            UserEvent::Slots(sl) => {
                self.hub.slots = sl;
                self.apply_slots(target);
            }
            UserEvent::Ipc { id, call, args } => self.ipc(target, &id, &call, &args),
            /* مسیرهای رهاشده روی گجت ⇒ به صفحهٔ خودش خبر بده؛ گجت اگر
               window.ghDrop داشته باشد آیتم را اضافه می‌کند (داک). */
            UserEvent::Drop { id, paths } => {
                if let Some(w) = self.wins.get(&key_of(&id, "main")) {
                    let arr = serde_json::to_string(&paths).unwrap_or_else(|_| "[]".to_string());
                    let _ = w
                        .webview
                        .evaluate_script(&format!("window.ghDrop&&window.ghDrop({})", arr));
                }
            }
        }
    }

    // ---- گشودن پنجره‌ها -------------------------------------------------

    /// رنگ و شفافیت پسزمینهٔ گجتها را زنده (بدون بیلد/ریاستارت) به همهٔ
    /// صفحههای باز فشار میدهد: شیم در سمت صفحه رنگ را روی html میگذارد و
    /// آرت پنلِ اسکین را با همان نسبت شفاف میکند تا دسکتاپ از پشتش دیده شود.
    fn apply_style(&mut self, _color: &str, _alpha: u8) {
        let pf = self.store.snapshot();
        let a = (pf.bg_alpha as f64) / 255.0;
        let js = format!(
            "window.__ghApplyStyle&&window.__ghApplyStyle({:?},{:.4})",
            pf.bg_color, a
        );
        /* ⛔ پنجرهٔ ستینگ هرگز رنگ/شفافیت گجت را نمی‌گیرد. قاعدهٔ کاربر:
           تغییر در ستینگ فقط باید روی خودِ ویجت اثر کند، نه روی همان پنجرهٔ
           بازی که در آن مشغول تایپ/انتخاب است (قبلاً کل دیالوگ هم رنگ
           می‌گرفت و روی والپیپر تیره ناخوانا می‌شد). */
        for (k, w) in self.wins.iter() {
            if k.ends_with("|settings") || k.ends_with("|manager") {
                continue;
            }
            let _ = w.webview.evaluate_script(&js);
        }
        for (mk, e) in self.hub.map.iter() {
            if mk.ends_with("|settings") || mk.ends_with("|manager") {
                continue;
            }
            if let embed::Embed::Web(wv) = e {
                let _ = wv.evaluate_script(&js);
            }
        }
    }

    /// اندازهٔ درصدی گجت از پنجرهٔ مدیریت.
    /// مبنا در win_base به‌صورت **CSS** نگه داشته می‌شود (جعبهٔ خودِ اسکین +
    /// گاتر) و اندازهٔ فیزیکی = مبنا × dpr واقعی صفحه × pct/100.
    /// dpr صفحه مرجع است، نه scale_factor خودِ tao: روی این دستگاه Chromium
    /// برای همان پنجره ۱٫۴۸۵۴ گزارش می‌کند و tao ۱٫۱۹۷۹ — با ضرب در عدد
    /// اشتباه، ویوپورت ۲۰٪ کوچک‌تر از جعبهٔ ۱۳۰px می‌شد و محتوا می‌برید.
    /// اندازهٔ پنجرهٔ گجت را دقیقاً به w×h (پیکسل CSS) می‌برد و «دستی» علامت
    /// می‌زند تا اندازه‌گیری خودکار شیم دوباره پنجره را جمع نکند. زوم دست
    /// نمی‌خورد (خلاف size.pct که زوم را عوض می‌کرد و با اندازه‌گیری میزبان
    /// جنگ داشت و پنجره را تا ۱۲۵×۸۳ جمع می‌کرد).
    fn set_window_px(&mut self, id: &str, w: i32, h: i32) {
        /* سقفِ ۱۲۰۰px داک‌های پهن را می‌بُرید: محتوای ۱۳۸۰px → پنجرهٔ ۸۰۸px
           (روی مانیتورِ ۱۴۴۰px هم جا می‌شود). سقف حالا برای چند مانیتور است. */
        let w = w.clamp(90, 6000);
        let h = h.clamp(90, 4000);
        let key = key_of(id, "main");
        /* صفحه اندازه را در پیکسل فیزیکی می‌فرستد (innerWidth × dpr)؛ همان‌جا
           PhysicalSize ست می‌شود و در استور معادل منطقی (مبنای راه‌اندازی)
           ذخیره می‌گردد. LogicalSize اینجا باعث می‌شد کلیک + پنجره را کوچک کند. */
        let mut lw = w;
        let mut lh = h;
        if let Some(win) = self.wins.get_mut(&key) {
            /* هرگز بزرگ‌تر از ناحیهٔ کارِ مانیتور نباش: پنجرهٔ ۹۱۱px روی مانیتورِ
               ۹۰۰px، ۱۱px از لبهٔ راست بیرون می‌زد و داک «کات‌شده» دیده می‌شد. */
            let (mut fw, mut fh) = (w, h);
            if let Ok(p0) = win.window.outer_position() {
                let (_, _, aw, ah) = win::work_area_at(p0.x + 20, p0.y + 20);
                if aw > 100 && ah > 100 {
                    fw = fw.min(aw);
                    fh = fh.min(ah);
                }
            }
            win.window.set_inner_size(tao::dpi::PhysicalSize::new(fw, fh));
            /* بعد از تغییرِ اندازه، پنجره را داخلِ کارِ مانیتور نگه دار: دیالوگِ
               ستینگ با تغییرِ تم/بک‌گراند اندازه‌اش عوض می‌شد و از لبهٔ مانیتور
               بیرون می‌زد. */
            if let Ok(p) = win.window.outer_position() {
                let (l, t, aw, ah) = win::work_area_at(p.x + 20, p.y + 20);
                let sz = win.window.outer_size();
                let max_x = l + aw - sz.width as i32;
                let max_y = t + ah - sz.height as i32;
                let nx = p.x.min(max_x).max(l);
                let ny = p.y.min(max_y).max(t);
                if nx != p.x || ny != p.y {
                    let _ = win
                        .window
                        .set_outer_position(tao::dpi::PhysicalPosition::new(nx, ny));
                }
            }
            /* bounds وب‌ویو را همین‌جا روی ناحیهٔ کلاینت ست کن. رویداد Resized
               هم این کار را می‌کند، ولی ریسایزِ برنامه‌ای (مهارِ اندازه) گاهی
               قبل از آمادهٔ وب‌ویو می‌رسد و innerWidth روی مقدارِ بوت (۴۰۰) گیر
               می‌کرد؛ داک ۶۲۴px با محتوای ۴۰۱px رندر می‌شد. */
            /* ⚠️ هرگز داخلِ ساختِ وب‌ویو (پمپِ تودرتو) set_bounds صدا نزن: قفل
               می‌کند و صفِ بوت همان‌جا می‌میرد (اندازه‌گیری: فقط ۲ گجت بالا). */
            if !IN_BUILD.with(|f| f.get()) {
                let cs = win.window.inner_size();
                let sfv = win.window.scale_factor();
                if sfv > 0.5 {
                    let slot = embed::Slot {
                        id: id.to_string(),
                        x: 0.0,
                        y: 0.0,
                        w: cs.width as f64 / sfv,
                        h: cs.height as f64 / sfv,
                    };
                    embed::set_bounds(&win.webview, &slot, sfv);
                }
            }
            /* manual را همین‌جا روی پنجره هم ست کن، نه فقط در بافر: گزارشِ
               بعدیِ صفحه (ipc size) فقط وقتی بزرگ می‌کند که manual=false باشد؛
               وگرنه اندازهٔ دستی بلافاصله بازنویسی می‌شد (TopFive10 در ارتفاع
               ۲۱۷ گیر می‌کرد). */
            win.manual = true;
            let sf = win.window.scale_factor();
            if sf > 0.5 {
                lw = ((fw as f64) / sf).round() as i32;
                lh = ((fh as f64) / sf).round() as i32;
            }
        }
        self.size_buf.insert(id.to_string(), (lw, lh));
        self.manual_buf.insert(id.to_string(), true);
        self.store.update(|d| {
            if let Some(e) = d.installed.iter_mut().find(|e| e.id == id) {
                e.manual = true;
                e.w = lw;
                e.h = lh;
            }
        });
        crate::rpc::rlog(&format!("win.size id={} {}x{} (logical {}x{})", id, w, h, lw, lh));
    }

    /// اندازهٔ پنجره با پیکسلِ CSS: ضریبِ نمایشگر را خودِ میزبان می‌زند.
    /// پنجره را دقیقاً به w×h پیکسلِ CSS ببر (فقط ضریبِ نمایشگر، بدونِ زومِ درصدی)
    fn set_window_fit(&mut self, id: &str, w: i32, h: i32) {
        let key = key_of(id, "main");
        let sf = self
            .wins
            .get(&key)
            .map(|w| w.window.scale_factor())
            .filter(|s| *s > 0.5)
            .unwrap_or(1.0);
        /* زومِ وب‌ویو هم در پیکسلِ CSS ضرب می‌شود (vp = physical / (sf × zoom))؛
           اگر ضرب نشود، هر درخواست به‌اندازهٔ ۱/zoom کوچک می‌رسد. */
        let z = self.wins.get(&key).map(|w| w.zoom).unwrap_or(1.0).max(0.3);
        let pw = ((w.max(60) as f64) * sf * z).round() as i32;
        let ph = ((h.max(60) as f64) * sf * z).round() as i32;
        /* گیتِ ضدِ چشمک: اگر پنجره عملاً در همین اندازه است، ریسایز نزن.
           درخواست‌های تکراری/اصلاحیِ برگشتی (دو مرحلهٔ FlipClip) پنجره را
           set_inner_size → کوچک → بزرگ می‌کردند و روی بعضی درایورها کل صفحه
           سیاه چشمک می‌زد. آستانهٔ ۲px از تغییراتِ گردکردن جلوگیری می‌کند. */
        if let Some(win) = self.wins.get(&key) {
            let cur = win.window.inner_size();
            if (cur.width as i32 - pw).abs() <= 2 && (cur.height as i32 - ph).abs() <= 2 {
                crate::rpc::rlog(&format!("win.fit:skip id={} css={}x{} (already {}x{})", id, w, h, cur.width, cur.height));
                return;
            }
        }
        crate::rpc::rlog(&format!("win.fit id={} css={}x{} sf={:.3} zoom={:.3} -> {}x{}", id, w, h, sf, z, pw, ph));
        self.set_window_px(id, pw, ph);
    }

    fn set_window_css(&mut self, id: &str, w: i32, h: i32) {
        let key = key_of(id, "main");
        let sf = self
            .wins
            .get(&key)
            .map(|w| w.window.scale_factor())
            .filter(|s| *s > 0.5)
            .unwrap_or(1.0);
        let pw = ((w as f64) * sf).round() as i32;
        let ph = ((h as f64) * sf).round() as i32;
        self.set_window_px(id, pw, ph);
    }

    fn apply_pct(&mut self, id: &str, pct: i32) {
        let z = (pct as f64 / 100.0).clamp(0.5, 1.5);
        /* ── درصدِ ستینگِ خودِ گجت باید در استور هم بنشیند ──────────────────
           نوارِ اندازهٔ داخل دیالوگ فقط size.pct می‌فرستد (نه mgr.size)، پس
           استور روی درصدِ قدیمی می‌ماند؛ بعد «تسویهٔ اندازه» یا ریاستارت
           همان عددِ قدیمی را اعمال می‌کرد و تغییرِ کاربر «اعمال نمی‌شد».
           با ثبت در استور + علامتِ pct_done، تسویه دیگر روی آن نمی‌نویسد. */
        self.store.update(|d| {
            if let Some(e) = d.installed.iter_mut().find(|e| e.id == id) {
                e.pct = pct.clamp(50, 150);
            }
        });
        self.pct_done.insert(id.to_string());
        let key = key_of(id, "main");
        /* ── مرجعِ اندازهٔ محتوا ────────────────────────────────────────────
           جعبهٔ اعلامشدهٔ خودِ گجت در استور. با هر ۹ پنجرهٔ زندهٔ این ماشین
           آزمایش شد: پنجرهٔ فیزیکی = استور(w,h) × مقیاسِ نمایشگر × درصد، و
           ۵ پنجره دقیقاً همین بودند؛ ۴ پنجره که این تساوی را نداشتند همانهایی
           بودند که «تیکهٔ اضافهٔ سمت راست» (IP Info: ۲۸px، CustomCalendar: ۱۵px)
           یا بریدگیِ محتوا (شمسی ۲۱px، AutoShutdown ۱۱px) داشتند.
           win_base اگر در لحظهای که پنجره از محتوا کوچکتر بوده از ویوپورتِ
           بُرشخورده یاد گرفته شده باشد، هر بار همین بریدگی/تیکه را بازتولید
           میکند؛ پس استور اولویت دارد. */
        let ent = self
            .store
            .snapshot()
            .installed
            .iter()
            .find(|e| e.id == id)
            .map(|e| (e.w, e.h, e.pct));
        let decl = ent.map(|x| (x.0, x.1));
        /* درصدِ ذخیره‌شده = زومی که همین dpr را ساخته است. Win.zoom در لحظهٔ
           ساخت/بازیابی می‌تواند هنوز ۱٫۰ باشد در حالی که وب‌ویو زوم شده؛
           تکیه بر آن، مقیاس نمایشگر را ۱٫۲۶ قفل می‌کند. */
        let zp_store = ent
            .map(|x| x.2 as f64 / 100.0)
            .filter(|v| *v > 0.5 && *v < 2.0)
            .unwrap_or(0.0);
        let Some(base) = decl
            .filter(|d| {
                /* A 60x40 base is the build()/resize floor learned from a
                   collapsed viewport, never a gadget's real box. Accepting
                   it here re-poisons the store on every pct change
                   (displayoff sat at 60x40 for exactly this reason). */
                d.0 > 40 && d.1 > 30 && !(d.0 <= 60 && d.1 <= 40)
            })
            .or_else(|| {
                self.win_base.get(id).copied().filter(|b| !(b.0 <= 60 && b.1 <= 40))
            })
        else {
            crate::rpc::rlog(&format!("pct:nobase id={} decl={:?}", id, decl));
            return;
        };
        self.win_base.insert(id.to_string(), base);
        self.base_buf.insert(id.to_string(), base);
        let Some(w) = self.wins.get_mut(&key) else {
            crate::rpc::rlog(&format!("pct:nowin id={} key={} wins={:?}", id, key, self.wins.keys().cloned().collect::<Vec<_>>()));
            return;
        };
        /* قانون یکپارچهٔ مقیاس: مرجع، dprِ «بدونِ زوم» است.
           dpr صفحه = مقیاس نمایشگر × زوم، پس dpr پنجرهٔ زوم‌شده آلوده است.
           پنجرهٔ مدیریت همیشه zoom=1 دارد و منبع تمیزِ مقیاس نمایشگر است. */
        /* قانون یکپارچهٔ مقیاس (همان که خودِ گجت هم در مسیر ساخت تأییدش کرد):
           پنجرهٔ فیزیکی = مبنای CSS × dprِ صفحه در همان زوم.
           dpr صفحه = مقیاس نمایشگر × زوم  ⇒  مقیاس نمایشگر = dpr / زوم.
           پس مرجع را از همین پنجره می‌گیریم (بدون‌زوم)، نه از tao که ۱٫۰ می‌دهد. */
        let sf = {
            /* ── مرجعِ مقیاس، قفل‌شده روی نمایشگر ──────────────────────────────
               قبلاً از dpr/zoomِ همین پنجره گرفته می‌شد. dpr بعد از تغییر زوم یک
               گزارش عقب است، پس در تغییر پشت‌سرهم ۷۵→۸۵ عدد 1.2626/0.75=1.6835
               درمی‌آمد و پنجره ۲۴۳px می‌شد به‌جای ۲۱۵px (تست زنده:
               pct:apply ... sf=1.6835 -> 243x243). آستانهٔ ۰٫۲ هم این خطا را
               (اختلاف ۰٫۱۹۸) رد می‌کرد. مقیاسِ نمایشگرِ آموخته‌شده مرجع است. */
            if self.scr_scale > 0.5 && self.scr_scale < 4.0 {
                w.dpr0 = self.scr_scale;
                self.scr_scale
            } else if w.dpr0 > 0.5 && w.dpr0 < 4.0 {
                w.dpr0
            } else {
                let zp = if zp_store > 0.5 {
                    zp_store
                } else if w.zoom > 0.2 {
                    w.zoom
                } else {
                    1.0
                };
                let raw = w.dpr / zp;
                if raw > 0.5 && raw < 4.0 {
                    self.scr_scale = raw;
                    w.dpr0 = raw;
                    raw
                } else if self.hub.dpr > 0.5 && self.hub.dpr < 4.0 {
                    self.hub.dpr
                } else {
                    1.0
                }
            }
        };
        let (nw, nh) = {
            /* ── اندازه = نسبتِ دقیقِ زوم روی همان پنجرهٔ فعلی ─────────────────
               اینجا هیچ مقیاسی «حدس» زده نمی‌شود. لنگرِ مطلق یک‌جا و در مسیر
               گزارشِ خودِ صفحه بسته می‌شود (پنجره = جعبه × dpr)، و این‌جا فقط
               z_new/z_old اعمال می‌شود. حدس‌زدنِ مقیاس از dpr/zoom باعث می‌شد
               در ۷۵→۸۵ پنجره ۲۴۳px شود (به‌جای ۲۱۵px) و در بوت مقیاسِ نمایشگر
               روی ۱٫۲۶ قفل شود — همان «ویجت به‌هم می‌ریزد». */
            let z_old = if w.zoom > 0.2 { w.zoom } else { 1.0 };
            let cur = w.window.inner_size();
            (
                ((cur.width as f64 * z / z_old).round() as i32).max(60),
                ((cur.height as f64 * z / z_old).round() as i32).max(40),
            )
        };
        let _ = w.webview.zoom(z);
        w.sizing = true;
        let _ = w.window.set_inner_size(PhysicalSize::new(nw as u32, nh as u32));
        let isz = w.window.inner_size();
        crate::rpc::rlog(&format!("pct:after id={} asked={}x{} inner={}x{} zoom={:.3}", id, nw, nh, isz.width, isz.height, z));
        w.zoom = z;
        w.manual = true;
        w.w = base.0;
        w.h = base.1;
        /* صفحه دوباره اندازه بفرستد تا مسیر گزارش، اندازه را مطلق لنگر بیندازد
           (پنجره = جعبهٔ استور × dpr). __ghPct پرچمِ یکباره را صفر و ۴۰ms بعد
           reportSize را صدا می‌زند. */
        let _ = w.webview.evaluate_script(&format!(
            "window.__ghPct && window.__ghPct({});",
            pct
        ));
        self.zoom_buf.insert(id.to_string(), z);
        self.manual_buf.insert(id.to_string(), true);
        self.size_buf.insert(id.to_string(), (base.0, base.1));
        /* همان قانون برای دیالوگ بازِ تنظیمات: اگر باز است، با همین نسبت
           بزرگ می‌شود تا کاربر بلافاصله اثر درصد را ببیند. */
        if let Some(sw) = self.wins.get_mut(&key_of(id, "settings")) {
            if sw.w > 10 && sw.h > 10 {
                /* همان قانون یکپارچه برای دیالوگ: مقیاس = dpr / زومِ خودش. */
                let ssf = {
                    let zpz = if sw.zoom > 0.2 { sw.zoom } else { 1.0 };
                    let rawv = sw.dpr / zpz;
                    if self.scr_scale > 0.5 && self.scr_scale < 4.0 && (rawv - self.scr_scale).abs() > 0.2 {
                        sw.dpr0 = self.scr_scale;
                        self.scr_scale
                    } else if rawv > 0.5 && rawv < 4.0 {
                        sw.dpr0 = rawv;
                        rawv
                    } else if self.scr_scale > 0.5 && self.scr_scale < 4.0 {
                        self.scr_scale
                    } else {
                        let f = sw.window.scale_factor();
                        if f > 0.5 { f } else { 1.0 }
                    }
                };
                let (pw2, ph2) = (
                    ((sw.w as f64 * ssf * 1.0).round() as i32).max(140),
                    ((((sw.h + GH_ROW_H) as f64) * ssf * 1.0).round() as i32).max(100),
                );
                sw.zoom = 1.0;
                let _ = sw.webview.zoom(1.0);
                sw.sizing = true;
                /* اندازهٔ دیالوگ تنظیمات با درصدِ گجت عوض نمی‌شود.
                   قبلاً همین یک خط، پنجرهٔ ستینگ را با هر تغییر سایز
                   کوچک/بُرش‌خورده می‌کرد (تست زنده: ۱۹۸ → ۱۶۰ و ۲۲ عنصر
                   بیرون‌زده) و دیگر برنمی‌گشت. دیالوگ اندازهٔ خودش را از
                   گزارش محتوا می‌گیرد؛ فقط ردیف درصد درونش به‌روز می‌شود. */
                let _ = (&pw2, &ph2);
                /* دpr با زوم عوض میشود، پس صفحه باید دوباره اندازه بفرستد؛
                   __ghPct پرچم یکباره را پاک میکند و ردیف را هم بهروز. */
                let _ = sw.webview.evaluate_script(&format!(
                    "window.__ghPct && window.__ghPct({});",
                    pct
                ));
            }
        }
        crate::rpc::rlog(&format!(
            "pct:apply id={} pct={} z={:.3} sf={:.4} -> {}x{}",
            id, pct, z, sf, nw, nh
        ));
    }

    fn build(
        &mut self,
        target: &EventLoopWindowTarget<UserEvent>,
        proxy: &EventLoopProxy<UserEvent>,
        s: Spec,
    ) -> Option<()> {
        crate::rpc::rlog(&format!("build:enter id={} role={}", s.id, s.role));
        let size = if s.style == Style::Manager {
            let wa = win::work_area();
            let lw = (s.w as f64).clamp(720.0, (wa.2 - 40).max(720) as f64);
            let lh = (s.h as f64).clamp(520.0, (wa.3 - 60).max(520) as f64);
            Size::Logical(LogicalSize::new(lw, lh))
        } else {
            /* مدل واحد: اندازهٔ پنجره = (جعبهٔ CSS اسکین + گاتر) × زوم × dpi.
               bw/bh همان جعبهٔ CSSی است که خودِ صفحه گزارش کرده
               (عرض بدنه ۱۳۰ + گاتر ۲۲ = ۱۵۲ برای All_Cpu). مبنا همیشه از همین
               عدد ساخته می‌شود، نه از «اندازهٔ فعلی پنجره ÷ زوم» — آن عدد با
               هر ری‌استارت آب می‌رفت و بعد زوم از ارتفاع حساب می‌شد در حالی
               که عرض جا نمی‌داد و محتوا مچاله/بیرون‌زده می‌شد. */
            let z = if s.zoom > 0.2 { s.zoom } else { 1.0 };
            let bw_css = if s.bw > 40 { s.bw } else { s.w.max(60) };
            let bh_css = if s.bh > 30 { s.bh } else { s.h.max(40) };
            /* اندازهٔ اولیه را منطقی بده: خودِ tao آن را با scale_factor
               مانیتورِ مقصد ضرب می‌کند، پس همان عددی در می‌آید که WebView2
               برای ویوپورت استفاده می‌کند. ضرب دستی در dpi_at همان‌جا خطای
               ۱٫۱۹۸ در برابر ۱٫۴۸۵ می‌ساخت. */
            Size::Logical(LogicalSize::new(
                (bw_css as f64 * z).max(60.0),
                (bh_css as f64 * z).max(40.0),
            ))
        };
        /* دیالوگ تنظیمات/فلایاوت پنهان ساخته میشود و تنها پس از آنکه
           صفحهٔ خودش اندازهٔ واقعیاش را گزارش کرد نمایان میشود. علت:
           اندازهٔ حدسی اولیه (۳۰۰×۲۳۰ CSS) با اندازهٔ واقعی صفحه
           (مثلاً ۳۰۱×۴۳۰ برای auto-shutdown) یکی نیست، پس بدون این
           کار اولین فریم کوچک/بریده دیده میشد و بعد پنجره میپرید —
           همان «بههمریختگی» ستینگها. */
        let show_now = !(s.role == "settings" || s.role == "flyout");
        let mut wb = WindowBuilder::new()
            .with_title(&s.name)
            .with_visible(show_now)
            .with_inner_size(size);

        match s.style {
            Style::Manager => {
                wb = wb
                    .with_decorations(true)
                    .with_resizable(true)
                    .with_min_inner_size(LogicalSize::new(860.0, 560.0));
            }
            _ => {
                /* گجت اصلی resizable است تا کاربر با کشیدن لبه اندازه‌اش را
                   عوض کند. tao برای پنجرهٔ بدون دکوراسیون با
                   MARKER_DECORATIONS خاموش + RESIZABLE، خودش WM_NCHITTEST
                   لبه‌ها را به HTLEFT/HTBOTTOMRIGHT و… تبدیل می‌کند؛ پس
                   تغییر اندازهٔ بومی ویندوز کار می‌کند و ما فقط اندازهٔ
                   نهایی را می‌خوانیم. فلای‌اوت/تنظیمات/NiHUB اندازهٔ
                   محتوایی دارند و نباید دستی کشیده شوند. */
                /* تغییر اندازه با کشیدن لبه خاموش است: کاربر اندازه را
                   درصدی از ستینگ می‌خواهد (۷۵ تا ۱۵۰٪). درگ لبه با زوم
                   WebView ناسازگار بود و چیدمان را به‌هم می‌ریخت. */
                let can_resize = false;
                /* دیالوگِ تنظیمات لایه‌ای (transparent) ساخته نمی‌شود:
                   پنجرهٔ لایه‌ای، گردکردنِ گوشهٔ DWM را بی‌اثر می‌کند و
                   گوشه‌ها مربعِ پُر می‌مانند («گوشه‌های ستینگ‌ها ترنسپرنت
                   نیست»). سطحش را همیشه خودِ صفحه/شیم دارد. */
                wb = wb
                    .with_decorations(false)
                    .with_transparent(s.role != "settings")
                    .with_undecorated_shadow(false)
                    .with_resizable(can_resize)
                    .with_skip_taskbar(true)
                    .with_always_on_top(s.on_top);
            }
        }

        if s.x >= 0 && s.y >= 0 {
            wb = wb.with_position(PhysicalPosition::new(s.x, s.y));
        } else if s.style == Style::Manager {
            let wa = win::work_area();
            wb = wb.with_position(PhysicalPosition::new(
                wa.0 + (wa.2 - s.w).max(0) / 2,
                wa.1 + (wa.3 - s.h).max(0) / 3,
            ));
        }

        crate::rpc::rlog(&format!("build:begin id={} url={}", s.id, s.url));
        let window = match wb.build(target) {
            Ok(w) => w,
            Err(e) => {
                eprintln!("[hub] window build failed for {}: {}", s.id, e);
                /* فقط پنجرهٔ اصلی مرجعِ پوشهٔ گجت است. اگر ساختِ فلای‌اوت یا
                   ستینگ شکست بخورد نباید ورودیِ گجتِ زندهٔ اصلی پاک شود —
                   وگرنه تصویرها/سی‌اس‌اسِ همان ویجت ۴۰۴ می‌شوند. */
                if s.role == "main" {
                    if let Ok(mut m) = self.open.lock() {
                        m.remove(&s.id);
                    }
                }
                return None;
            }
        };
        crate::rpc::rlog(&format!("build:window_ok id={}", s.id));
        /* گوشه‌های گردِ ویندوز ۱۱ برای دیالوگِ تنظیمات و منیجر (همهٔ گجت‌ها) */
        if s.role == "settings" || s.role == "manager" {
            crate::win::round_corners(crate::embed::hwnd_of(&window));
        }

        /* آیکون نوار عنوان/Alt-Tab: tao خودش آیکون پیش‌فرض ویندوز می‌گذارد. */
        let ip = ICON_PATH.lock().ok().and_then(|g| g.clone());
        win::apply_window_icon(crate::embed::hwnd_of(&window), ip.as_deref());
        /* اولین کلیک روی پنجرهٔ غیرِفعال باید همان لحظه به صفحه برسد
           (وگرنه کاربر «دکمه‌ها کار نمی‌کند» می‌بیند). */
        if s.role != "settings" && s.role != "manager" {
                    win::activate_on_click(crate::embed::hwnd_of(&window));
                }
        /* ---- مبنا و زوم ----
           مبنای تغییر اندازه، اندازهٔ فیزیکی پنجره در حالت زوم ۱ است و
           یک‌بار قفل می‌شود (bw/bh در Entry). از آن به بعد:
             اندازهٔ پنجره = مبنا × زوم   (فیزیکی، بدون واسطهٔ scale_factor)
           این تنها فرمولی است که هم در ساخت و هم در کشیدن کاربر یکسان
           نتیجه می‌دهد، پس اندازه بین اجراها نمی‌پرد و محتوا بریده نمی‌شود. */
        if s.style == Style::Widget {
            let z = if s.zoom > 0.2 { s.zoom } else { 1.0 };
            let bw_css = if s.bw > 40 { s.bw } else { s.w.max(60) };
            let bh_css = if s.bh > 30 { s.bh } else { s.h.max(40) };
            /* مبنا همیشه CSS است: جعبهٔ اسکین + گاتر. اندازهٔ فیزیکی پنجره
               از dpr واقعی صفحه می‌آید (اولین گزارش «size» آن را دقیق
               می‌کند)؛ اینجا فقط یک مقدار اولیهٔ معقول می‌گذاریم. */
            self.win_base.insert(s.id.clone(), (bw_css, bh_css));
            crate::rpc::rlog(&format!(
                "build:base id={} z={:.3} base={}x{}",
                s.id, z, bw_css, bh_css
            ));
        }



        let pf = self.store.snapshot();
        /* pct هم به صفحه میرسد: ردیف یکپارچهٔ «اندازه» در ستینگ هر گجت با همین
           عدد باز میشود تا اسلایدر و ستینگ NiHUB یک چیز نشان دهند. */
        let pct_now = pf
            .installed
            .iter()
            .find(|e| e.id == s.id)
            .map(|e| e.pct)
            .unwrap_or(100);
        /* قانونِ یکپارچه: دیالوگِ تنظیمات هرگز شفاف نمی‌شود. آلفای پس‌زمینه برای
           «کادر گجت روی دسکتاپ» است؛ اگر روی دیالوگ هم اعمال شود، آیکون/متن‌های
           دسکتاپ از پشتِ ستینگ دیده می‌شوند («ستینگ به‌هم‌ریخته»). پس ستینگ
           همیشه آلفای کامل می‌گیرد و art خودش دست‌نخورده می‌ماند. */
        let is_dialog = s.role == "settings";
        let cfg_bgc = if is_dialog { String::new() } else { pf.bg_color.clone() };
        let cfg_bga = if is_dialog { 255 } else { pf.bg_alpha };
        let cfg = format!(
            "window.__GH = {{\"port\":{},\"token\":{:?},\"id\":{:?},\"path\":{:?},\"name\":{:?},\"version\":\"1.0\",\"url\":{:?},\"role\":{:?},\"bgc\":{:?},\"bga\":{},\"pct\":{}}};",
            self.port,
            self.token,
            s.id,
            s.dir,
            s.name,
            s.url,
            s.role,
            cfg_bgc,
            cfg_bga,
            pct_now
        );
        let init = format!("{}\n{}", cfg, SHIM);

        let p2 = proxy.clone();
        let wid = s.id.clone();
        /* دیالوگ تنظیمات شفاف نیست: پنجرهٔ لایه‌ای (transparent) در WebView2
       باز شدنِ popup بومیِ <select> را می‌شکند — همان «dropdown کار نمی‌کند».
       سطحش را خودمان (روشن/تیره) رنگ می‌کنیم، پس شفافیت لازم نیست. */
        let transparent = s.style != Style::Manager && s.role != "settings";

        // برای اشکال‌زدایی بصری: اگر متغیر محیطی GH_CDP مقدار داشته باشد، پورت CDP وب‌ویو باز می‌شود
        /* آرگومان‌های مرورگر همیشه اعمال می‌شوند (قبلاً فقط با GH_CDP):
           سقفِ تعداد رندررها و سقفِ heap هر صفحه، حافظهٔ کل WebView را کم می‌کند. */
        let cdp_args = {
            let mut a = String::from(
                "--disable-features=msWebOOUI,msPdfOOUI,msSmartScreenProtection \
                 --renderer-process-limit=6 --process-per-site --js-flags=--max-old-space-size=512",
            );
            if let Ok(p) = std::env::var("GH_CDP") {
                a.push_str(&format!(" --remote-debugging-port={}", p.trim()));
            }
            Some(a)
        };
        /* کشیدن‌و‌رهاکردن روی پنجرهٔ مستقلِ گجت: WebView2 مسیرهای رهاشده را از
           این هندلر می‌دهد (بدونِ آن، صفحه فقط می‌تواند فایل را «باز» کند).
           مسیرها ⇒ UserEvent::Drop ⇒ همان صفحه (window.ghDrop). */
        let dnd = {
            let p3 = p2.clone();
            let id3 = wid.clone();
            move |e: wry::DragDropEvent| {
                if let wry::DragDropEvent::Drop { paths, .. } = e {
                    let list: Vec<String> =
                        paths.iter().map(|x| x.to_string_lossy().to_string()).collect();
                    if !list.is_empty() {
                        let _ = p3.send_event(UserEvent::Drop { id: id3.clone(), paths: list });
                    }
                }
                true
            }
        };
        let mut vb = WebViewBuilder::new()
            .with_url(&s.url)
            .with_initialization_script(&init)
            .with_drag_drop_handler(dnd)
            .with_ipc_handler(move |req| {
                let body = req.body().clone();
                if let Ok(v) = serde_json::from_str::<serde_json::Value>(&body) {
                    let call = v
                        .get("fn")
                        .and_then(|x| x.as_str())
                        .unwrap_or_default()
                        .to_string();
                    let args = v
                        .get("args")
                        .cloned()
                        .unwrap_or(serde_json::Value::Array(vec![]));
                    let _ = p2.send_event(UserEvent::Ipc {
                        id: wid.clone(),
                        call,
                        args,
                    });
                }
            });
        if transparent {
            vb = vb.with_transparent(true).with_background_color((0, 0, 0, 0));
        }
        if let Some(args) = cdp_args {
            crate::rpc::rlog(&format!("build:cdp_args {}", args));
            vb = vb.with_additional_browser_args(args);
        }

        crate::rpc::rlog(&format!("build:webview_begin id={}", s.id));
        let _bg = BuildGuard::new();
        let webview = match vb.build(&window) {
            Ok(w) => w,
            Err(e) => {
                eprintln!("[hub] webview build failed for {}: {}", s.id, e);
                let n = self.launch_tries.entry(s.id.clone()).or_insert(0);
                *n += 1;
                let n = *n;
                if s.role == "main" {
                    if let Ok(mut m) = self.open.lock() {
                        m.remove(&s.id);
                    }
                }
                /* شکستهای 0x8007139F موقتیاند و با تلاش دوباره (بعد از
                   یک تیک) درست میشوند؛ قبلاً گجت بیصدا از دست میرفت. */
                if n <= 4 {
                    crate::rpc::rlog(&format!("build:retry id={} try={}", s.id, n));
                    self.wins.remove(&key_of(&s.id, s.role));
                    let _ = self.proxy.send_event(UserEvent::Launch(s.id.clone()));
                } else {
                    crate::rpc::rlog(&format!("build:giveup id={} try={}", s.id, n));
                }
                return None;
            }
        };
        crate::rpc::rlog(&format!("build:webview_ok id={}", s.id));

        let key = key_of(&s.id, s.role);
        /* مقیاس ذخیره‌شده را همان اول اعمال کن تا گجت از فریم اول درست
           دیده شود، نه با یک پرش بعد از اولین resize. */
        if (s.zoom - 1.0).abs() > 0.01 {
            let _ = webview.zoom(s.zoom);
        }
        self.wins.insert(
            key,
            Win {
                hwnd: embed::hwnd_of(&window),
                window,
                webview,
                id: s.id.clone(),
                role: s.role,
                html: s.html.clone(),
                w: s.w,
                h: s.h,
                base_url: s.url.clone(),
                zoom: s.zoom,
                dpr: s.dpr,
                dpr0: 0.0,
                sizing: true,
                manual: s.manual,
                bw: s.bw,
                bh: s.bh,
                shown: show_now,
                hover: false,
                born: Instant::now(),
            },
        );
        if s.role == "main" && s.w > 40 && s.h > 40 {
            self.settle.push((Instant::now() + Duration::from_millis(900), s.id.clone(), s.w, s.h));
        }
        Some(())
    }

    fn launch(&mut self, target: &EventLoopWindowTarget<UserEvent>, id: &str) {
        /* ساخت WebView2 یک پمپ پیام تودرتو اجرا میکند و tao (پچشده) در همان
           پمپ، هندلر رویداد ما را دوباره صدا میزند. اگر داخل آن پمپ وبویوی
           دیگری بسازیم، WebView2 برای همیشه قفل میشود (گجتهای بعدی هرگز
           بالا نمیآیند). پس در حالت تودرتو فقط صف میکنیم و بیرون میزنیم. */
        if IN_BUILD.with(|f| f.get()) {
            if !self.boot_q.iter().any(|x| x == id) {
                self.boot_q.insert(0, id.to_string());
            }
            crate::rpc::rlog(&format!("launch:defer id={}", id));
            return;
        }
        // پیش از هر چیز: اگر یک ویجت بومی است، پروسهاش را اجرا کن
        let p = self.store.snapshot();
        // ویجت نصب‌شده یا گجت قدیمی 8GadgetPack (اگر هنوز نصب نشده باشد)
        let (e_kind, e_name, e_path, e_w, e_h, e_x, e_y, e_zoom, e_manual, e_bw, e_bh) =
            match p.installed.iter().find(|e| e.id == id) {
                Some(e) => (
                    e.kind.clone(), e.name.clone(), e.path.clone(), e.w, e.h, e.x, e.y,
                    /* اندازهٔ درصدی ستینگ بر هر زومِ قبلی اولویت دارد: کاربر
                       در پنجرهٔ مدیریت ۷۵ تا ۱۵۰٪ انتخاب کرده و همان باید
                       مرجع باشد، نه zoomی که از کشیدن لبهٔ قدیمی مانده. */
                    if e.pct != 100 { e.pct as f64 / 100.0 }
                    else if e.zoom > 0.2 { e.zoom } else { 1.0 },
                    e.manual, e.bw, e.bh,
                ),
                None => match crate::scan::scan_legacy().into_iter().find(|g| g.id == id) {
                    Some(g) => (
                        "web".to_string(),
                        g.name.clone(),
                        g.dir.to_string_lossy().to_string(),
                        0,
                        0,
                        -1,
                        -1,
                        1.0,
                        false,
                        0,
                        0,
                    ),
                    None => return,
                },
            };

        if e_kind == "exe" {
            if self.procs.contains_key(id) {
                return;
            }
            let cwd = PathBuf::from(&e_path)
                .parent()
                .map(|d| d.to_path_buf())
                .unwrap_or_else(|| PathBuf::from("."));
            match std::process::Command::new(&e_path)
                .current_dir(cwd)
                // حالت «زیرمجموعهٔ اپ مادر»: گجت آیکون تری مستقل نمی‌سازد
                .env("GH_HUB", "1")
                .spawn()
            {
                Ok(c) => {
                    self.procs.insert(id.to_string(), c);
                    // وضعیت «در حال اجرا» از واقعیت می‌آید، نه از لحظهٔ کلیک
                    if let Ok(mut m) = self.open.lock() {
                        m.insert(id.to_string(), e_path.clone());
                    }
                }
                Err(err) => {
                    eprintln!("[hub] cannot start {}: {}", e_path, err);
                    let _b = Busy::new();
                    win::message_box(
                        &format!("اجرای «{}» ناموفق بود:\n{}", e_name, err),
                        TITLE,
                        win::MB_ICONERROR,
                    );
                }
            }
            return;
        }

        // اگر پنجرهای از پیش برای این گجت ثبت شده ولی دیگر زنده نیست (مثلاً ساخت وبویو
        // شکست خورده)، ثبت کهنه پاک میشود تا اجرای دوباره قفل نشود.
        let mkey = key_of(id, "main");
        if self.wins.contains_key(&mkey) {
            let alive = self
                .wins
                .get(&mkey)
                .map(|w| embed::alive(w.hwnd))
                .unwrap_or(false);
            if alive {
                if let Some(w) = self.wins.get(&mkey) {
                    let _ = w.window.set_minimized(false);
                    w.window.set_visible(true);
                }
                return;
            }
            crate::rpc::rlog(&format!("launch:drop_stale id={}", id));
            self.wins.remove(&mkey);
        }
        crate::rpc::rlog(&format!("launch:enter id={} kind={}", id, e_kind));

        let (dir, html) = scan::resolve_html(&e_path);
        let g = scan::parse_manifest(&dir);
        let (dw, dh) = g.as_ref().map(|g| (g.w, g.h)).unwrap_or((320, 260));
        let e_path = dir.to_string_lossy().to_string();

        let w = if e_w > 0 { e_w } else { dw };
        let h = if e_h > 0 { e_h } else { dh };
        let (x, y) = if e_x >= 0 && e_y >= 0 {
            (e_x, e_y)
        } else {
            // پله‌ای بچین تا گجت‌های تازه دقیقاً روی هم نیفتند
            let wa = win::work_area();
            let n = self.wins.keys().filter(|k| k.ends_with("|main")).count() as i32;
            let d = 26 * (n % 9);
            (wa.0 + wa.2 - w - 24 - d, wa.1 + 24 + d)
        };
        // گجتی که مختصات ذخیره‌شده‌اش بیرون محدودهٔ کار افتاده (مانیتور دوم،
        // تغییر رزولوشن، نوار وظیفهٔ پایین) باید قبل از ساخت پنجره جا بیفتد.
        let (x, y) = fit_on_monitor(x, y, w, h);

        // تا وقتی این پنجره باز است، مسیر پوشهٔ گجت برای سرور داخلی شناخته‌شده باشد
        if let Ok(mut m) = self.open.lock() {
            m.insert(id.to_string(), e_path.clone());
        }

        let name = if e_name.is_empty() {
            id.to_string()
        } else {
            e_name.clone()
        };
        let url = format!(
            "http://127.0.0.1:{}/g/{}/{}/{}?role=main",
            self.port,
            pct(&self.token),
            pct(id),
            pct(&html)
        );

        // مدل تکآیکون: گجت پنجرهٔ مستقل خودش را میگیرد (پنجرهٔ بدون دکمهٔ نوار وظیفه،
        // بدون آیکون تری مستقل) — نه جاسازیشده داخل پنجرهٔ «NiHUB».
        crate::rpc::rlog(&format!(
            "launch:window id={} kind={} w={} h={} x={} y={}",
            id, e_kind, w, h, x, y
        ));
        let spec = Spec {
            id: id.to_string(),
            dir: e_path.clone(),
            name,
            html,
            url,
            role: "main",
            style: Style::Widget,
            w,
            h,
            x,
            y,
            on_top: p.on_top,
            zoom: e_zoom,
            dpr: 0.0,
            manual: e_manual,
            /* e_w/e_h همان اندازه‌ای است که شیم گزارش می‌کند و خودش گاتر
               (CHROME_W) را شامل می‌شود؛ دوباره اضافه کردنش پنجره را ۲۲px
               پهن‌تر از کارت می‌کرد و محتوا بیرون می‌زد. */
            bw: if e_bw > 40 { e_bw } else { e_w.max(60) },
            bh: if e_bh > 30 { e_bh } else { e_h.max(40) },
        };
        let proxy = self.proxy.clone();
        self.build(target, &proxy, spec);
    }

    fn proxy_handle(&self, _target: &EventLoopWindowTarget<UserEvent>) -> EventLoopProxy<UserEvent> {
        self.proxy.clone()
    }

    fn show_manager(&mut self, target: &EventLoopWindowTarget<UserEvent>) {
        if let Some(w) = self.wins.get(&key_of("@manager", "manager")) {
            let _ = w.window.set_visible(true);
            let _ = w.window.set_focus();
            return;
        }
        let p = self.store.snapshot();
        let (w, h) = (1180, 780);
        let url = format!(
            "http://127.0.0.1:{}/manager?t={}",
            self.port,
            pct(&self.token)
        );
        let spec = Spec {
            id: "@manager".to_string(),
            dir: String::new(),
            name: "NiHUB".to_string(),
            html: String::new(),
            url,
            role: "manager",
            style: Style::Manager,
            w,
            h,
            x: p.manager_x,
            y: p.manager_y,
            on_top: false,
            zoom: 1.0,
            dpr: 0.0,
            manual: false,
            bw: 0,
            bh: 0,
        };
        let proxy = self.proxy_handle(target);
        self.build(target, &proxy, spec);
    }

    /// پنجرهٔ تنظیمات یک گجت: settings.html خودِ بسته (همان فایلی که سایدبار
    /// با System.Gadget.settingsUI باز می‌کرد). یک پنجرهٔ جدا با decoration
    /// نیست — سایدبار هم آن را به‌شکل یک دیالوگ کوچک بی‌قاب نشان می‌داد.
    fn open_settings(&mut self, target: &EventLoopWindowTarget<UserEvent>, id: &str) {
        let dbg = |m: &str| {
            crate::rpc::rlog(&format!("settings.resolve {} {}", id, m));
            if std::env::var("GH_DBG").is_err() { return; }
            use std::io::Write;
            if let Ok(mut f) = std::fs::OpenOptions::new().create(true).append(true)
                .open("C:/Users/nima/AppData/Roaming/GadgetHub/so_dbg.log") {
                let _ = writeln!(f, "{} {}", id, m);
            }
        };
        /* مسیر گجت: از نقشهٔ open؛ اگر گجت با ری‌استارت/بازیابی بالا آمده و در
           نقشه نیست، از استور خوانده می‌شود — وگرنه ستینگ هیچ‌وقت باز نمی‌شد. */
        let fallback_dir = || {
            self.store
                .snapshot()
                .installed
                .iter()
                .find(|e| e.id == id)
                .map(|e| e.path.clone())
        };
        let raw = match self.open.lock().ok().and_then(|m| m.get(id).cloned()).or_else(fallback_dir) {
                    Some(d) => { dbg(&format!("dir={}", d)); d }
                    None => { dbg("no-dir"); return; }
                };
                /* مسیر استور ممکن است فایل باشد نه پوشه (گجت‌های نصب‌شدهٔ .gadget
                   با مسیر gadget.html ذخیره می‌شوند). قبلاً همین باعث می‌شد
                   settings.html پیدا نشود و به‌جای دیالوگ، NiHUB باز شود:
                   «ستینگ auto shutdown به‌هم‌ریخته». حالا پوشهٔ والد + فایلِ
                   شناخته‌شده جدا می‌شوند. */
                let rawp = std::path::Path::new(&raw);
                let (dirp, known): (std::path::PathBuf, String) = if rawp.is_file() {
                    (
                        rawp.parent().map(|p| p.to_path_buf()).unwrap_or_else(|| rawp.to_path_buf()),
                        rawp.file_name().map(|s| s.to_string_lossy().to_string()).unwrap_or_default(),
                    )
                } else {
                    (rawp.to_path_buf(), String::new())
                };
                let dir = dirp.to_string_lossy().to_string();
                /* کدام فایل؟ settings.html اگر موجود باشد، وگرنه صفحهٔ خود گجت با
                   flag — تنظیماتِ 8GadgetPack داخل gadget.html هم تعریف می‌شود. */
                let mut file = String::new();
                for cand in ["settings.html", "Settings.html", "options.html"] {
                    if dirp.join(cand).exists() { file = cand.to_string(); break; }
                }
                if file.is_empty() && !known.is_empty() && dirp.join(&known).exists() {
                    file = known.clone();
                }
                dbg(&format!("file={}", if file.is_empty() { "-" } else { &file }));
                if file.is_empty() {
                    /* گجت تنظیمات ندارد → NiHUB */
                    self.show_manager(target);
                    return;
                }
        /* فقط یک دیالوگ تنظیمات هم‌زمان: وگرنه چند پنجره دقیقاً روی هم
           می‌افتند و کاربر فکر می‌کند «بهم ریخته». */
        let others: Vec<String> = self
            .wins
            .keys()
            .filter(|k| k.ends_with("|settings") && !k.starts_with(&format!("{}|", id)))
            .cloned()
            .collect();
        for k in others {
            if let Some(w) = self.wins.remove(&k) {
                drop(w);
            }
        }
        let key = key_of(id, "settings");
        /* عکس فوری برای دکمهٔ «انصراف»: رکورد گجت + همهٔ تنظیماتش در همین
           لحظه. اگر کاربر تا بستن دیالوگ چیزی را عوض کند، «انصراف» به این
           حالت برمی‌گردد و «تأیید» همان تغییرات را نگه می‌دارد. */
        {
            let snap = self.store.snapshot();
            if let Some(e) = snap.installed.iter().find(|e| e.id == id) {
                let gs = snap.gsettings.get(id).cloned().unwrap_or_default();
                self.oset.insert(id.to_string(), (e.clone(), gs));
            }
        }
        /* ارتفاع از محتوای خودِ صفحه اندازه‌گیری می‌شود (reportSize)، پس
           ردیف «اندازه» در ستینگ گجت‌های خودمان پنجره را خودکار بلند می‌کند. */
        let (w, h) = (300, 230);
        if let Some(win) = self.wins.get(&key) {
            /* پنجرهٔ ستینگ بازاِستفاده می‌شود، پس سندِ قبلی در آن می‌ماند؛
               بدون بارگذاری تازه، فایل‌های تازهٔ CSS/JS دیده نمی‌شوند و مقادیر
               صفحه از اجرای قبل می‌مانند. مثل فلای‌اوت اجبار به بارگذاریِ نو
               می‌کنیم (r= زمان، پس کش نمی‌شود) و دوباره به گجت می‌چسبانیم. */
            let u = format!(
                "http://127.0.0.1:{}/g/{}/{}/{}?role=settings&r={}",
                self.port,
                pct(&self.token),
                pct(id),
                pct(&file),
                std::time::SystemTime::now()
                    .duration_since(std::time::UNIX_EPOCH)
                    .map(|d| d.as_millis())
                    .unwrap_or(0)
            );
            let _ = win.webview.evaluate_script(&format!(
                "(function(){{try{{var u='{}';if(location.href!==u)location.href=u;}}catch(e){{}}}})()",
                u
            ));
            let _ = win.window.set_visible(true);
            let _ = win.window.set_focus();
            win::bring_to_top(crate::embed::hwnd_of(&win.window));
            let (cw, ch) = (win.w, win.h);
            self.place_dock(id, "settings", cw.max(90), ch.max(70));
            return;
        }
        /* کنار گجت، مثل دیالوگ سایدبار — و همیشه روی همان مانیتورِ گجت.
           باگ قبلی: work_area از نقطه‌ای بیرونِ خودِ گجت (x+20) گرفته می‌شد؛
           اگر گجت کنارِ لبهٔ راستِ مانیتورش بود، آن نقطه روی مانیتور دیگر
           می‌افتاد و دیالوگ به آن مانیتور پرت می‌شد. حالا مرجع، مختصات خودِ
           پنجرهٔ گجت است. */
        let (mut x, mut y) = (300, 300);
        let mut sf = 1.0f64;
        let (mut gx, mut gy, mut gw, mut gh) = (0i32, 0i32, 0i32, 0i32);
        let mut have_main = false;
        if let Some(m) = self.wins.get(&key_of(id, "main")) {
            sf = m.window.scale_factor();
            if let Ok(p) = m.window.outer_position() {
                let sz = m.window.inner_size();
                gx = p.x;
                gy = p.y;
                gw = sz.width as i32;
                gh = sz.height as i32;
                have_main = true;
                x = p.x + gw + 8;
                y = p.y;
            }
        }
        let wa = if have_main {
            win::work_area_at(gx + 10, gy + 10)
        } else {
            win::work_area_at(x + 20, y + 20)
        };
        /* sf مرجع واحد tao/Chromium است، نه GetDpiForMonitor (روی مانیتور ۲
           این دو ۱٫۴۸۵ و ۱٫۱۹۸ اختلاف دارند). دیالوگ کنار خودِ گجت باز
           می‌شود، پس scale_factor همان پنجره درست است؛ فقط اگر پنجرهٔ گجت
           نبود، dpi نقطهٔ مقصد را می‌گیریم. */
        let sf = if sf > 0.5 {
            sf
        } else {
            let d = win::dpi_at(x + 10, y + 10);
            if d > 0.5 { d } else { 1.0 }
        };
        let pw = ((w as f64) * sf).round() as i32;
        let ph = ((h as f64) * sf).round() as i32;
        /* جای‌گیری: فقط نامزدهای داخلِ همین مانیتور. اول راست گجت، بعد چپ،
           بعد پایین/بالا، و در آخر روی خودِ گجت. اگر همه‌جا برخورد بود،
           گوشهٔ پایین-راستِ همان مانیتور. قبلاً در برخورد، دیالوگ به
           «مانیتور اصلی» پرت می‌شد — همان چیزی که کاربر دید: «ستینگ‌ها توی
           مانیتور دیگه باز می‌شن». */
        /* چسبیده به خودِ گجت با کمترین هم‌پوشانی (همان الگوریتمِ فلای‌اوت).
           قبلاً اگر هر چهار جهت برخورد داشت، دیالوگ به گوشهٔ پایینِ مانیتور
           می‌رفت — همان «ستینگ می‌چسبه پایین صفحه». */
        let (x, y) = self.dock_xy(id, pw, ph);
        dbg(&format!("mon={}x{}@{},{} place@{},{}", wa.2, wa.3, wa.0, wa.1, x, y));
        let url = format!(
            "http://127.0.0.1:{}/g/{}/{}/{}?role=settings",
            self.port, pct(&self.token), pct(id), pct(&file)
        );
        /* قانون یکپارچهٔ «نسبت»: دیالوگ تنظیمات هم مثل خودِ گجت به همان
           درصد پاسخ می‌دهد. زوم صفحه = pct/100 و کادر = محتوا × dpr × زوم
           (شاخهٔ "size" با sc = dpr × z)، پس هر دو با هم بزرگ/کوچک می‌شوند
           و هیچ‌گاه محتوا بریده نمی‌شود. */
        /* ── دیالوگ تنظیمات با زوم ۱۰۰٪ رندر می‌شود، نه با درصدِ خودِ گجت ──
           سایدبار هم همین کار را می‌کرد: دیالوگ واسط کاربری است، نه اسکین.
           با درصد گجت، ستینگ ۴۷۲pxی AutoShutdown در ۱۵۰٪ به دیالوگ
           ۴۵۹×۱۱۱۹px تبدیل می‌شد که کف صفحه می‌چسبید و ناخوانا بود. */
        let pct_z: f64 = 1.0;
        let spec = Spec {
            id: id.to_string(),
            dir: dir.clone(),
            name: format!("{} — تنظیمات", id),
            html: file.clone(),
            url,
            role: "settings",
            style: Style::Flyout,
            w: pw,
            h: ph,
            x,
            y,
            on_top: true,
            zoom: pct_z,
            dpr: 0.0,
            manual: false,
            bw: 0,
            bh: 0,
        };
        dbg(&format!("build at {}x{} ({},{})", pw, ph, x, y));
        let proxy = self.proxy_handle(target);
        self.build(target, &proxy, spec);
    }

    fn dock_xy(&self, id: &str, pw: i32, ph: i32) -> (i32, i32) {
        let (mut gx, mut gy, mut gw, mut gh) = (200, 200, 170, 170);
        if let Some(m) = self.wins.get(&key_of(id, "main")) {
            if let Ok(p) = m.window.outer_position() {
                gx = p.x;
                gy = p.y;
            }
            let s = m.window.inner_size();
            if s.width > 0 {
                gw = s.width as i32;
            }
            if s.height > 0 {
                gh = s.height as i32;
            }
        }
        let wa = win::work_area_at(gx + gw / 2, gy + gh / 2);
        let (wl, wt, ww, wh) = (wa.0, wa.1, wa.2, wa.3);
        let pad = 8;
        let (wr, wb) = (wl + ww, wt + wh);
        crate::rpc::rlog(&format!(
            "dock-xy id={} gadget={}x{}@{},{} work={}x{}@{},{} req={}x{}",
            id, gw, gh, gx, gy, ww, wh, wl, wt, pw, ph
        ));
        /* قانون: پنل (تنظیمات/فلای‌اوت) **همیشه** به یکی از چهار ضلعِ گجتِ
           خودش چسبیده است.
           قبلاً جست‌وجوی شبکه‌ای روی کلِ ناحیهٔ کاری بود با جریمهٔ «فاصله×۷۰۰»؛
           روی دسکتاپِ شلوغ یا کم‌ارتفاع (لپ‌تاپ) جای خالیِ دور می‌توانست از
           «چسبیده با کمی هم‌پوشانی با همسایه» ارزان‌تر تمام شود و پنل وسطِ
           صفحه شناور می‌ماند — همان «بعضی‌هاشون نچسبیده».
           حالا فقط چهار نامزدِ لنگرشده داریم: راست، چپ، پایین، بالا. محورِ
           آزاد داخلِ ناحیهٔ کاری clamp می‌شود (پنلِ بلند از صفحه بیرون نمی‌زند)
           ولی محورِ چسبیده هرگز جابه‌جا نمی‌شود. بین چهار نامزد:
           خروج از ناحیهٔ کاری >> هم‌پوشانی با خودِ گجت > هم‌پوشانی با بقیه. */
        let mine = key_of(id, "main");
        let mut others: Vec<(i32, i32, i32, i32)> = Vec::new();
        for (k, w) in self.wins.iter() {
            if !k.ends_with("|main") || *k == mine {
                continue;
            }
            if let Ok(q) = w.window.outer_position() {
                let sz = w.window.inner_size();
                others.push((q.x, q.y, q.x + sz.width as i32, q.y + sz.height as i32));
            }
        }
        let gx2 = gx + gw;
        let gy2 = gy + gh;
        let area = |ax: i32, ay: i32, bx: i32, by: i32, cx: i32, cy: i32, dx: i32, dy: i32| -> i64 {
            let ox = bx.min(dx) - ax.max(cx);
            let oy = by.min(dy) - ay.max(cy);
            if ox > 0 && oy > 0 {
                (ox as i64) * (oy as i64)
            } else {
                0
            }
        };
        /* بازهٔ مجاز برای محورِ آزاد؛ اگر پنل از خودِ ناحیهٔ کاری بزرگ‌تر بود،
           فقط به لبه چسبانده می‌شود (بیرون‌زدگی در هزینه حساب می‌شود). */
        let lo_x = wl + pad;
        let hi_x = (wr - pad - pw).max(lo_x);
        let lo_y = wt + pad;
        let hi_y = (wb - pad - ph).max(lo_y);
        /* روی محورِ آزاد، اگر پنل با امتدادِ گجت هم‌پوشانی نداشت، تا لبِ گجت
           کشیده می‌شود — بدون این، clamp می‌توانست پنل را «چسبیده به لبهٔ صفحه
           ولی جدا از گجت» بگذارد. */
        let pull = |v: i32, lo: i32, hi: i32, a: i32, b: i32, size: i32| -> i32 {
            let mut v = v.clamp(lo, hi);
            if v + size <= a {
                v = (a - size).clamp(lo, hi);
            } else if v >= b {
                v = b.clamp(lo, hi);
            }
            v
        };
        let mut cands: Vec<(&str, i32, i32, i32)> = Vec::new(); // (نام, x, y, rank)
        // راست
        let rx = gx2 + pad;
        let ry = pull(gy, lo_y, hi_y, gy, gy2, ph);
        cands.push(("right", rx, ry, 0));
        // چپ
        let lx = gx - pad - pw;
        cands.push(("left", lx, ry, 1));
        // پایین
        let bx = pull(gx, lo_x, hi_x, gx, gx2, pw);
        let by = gy2 + pad;
        cands.push(("below", bx, by, 2));
        // بالا
        let ty = gy - pad - ph;
        cands.push(("above", bx, ty, 3));
        let mut best = (i64::MAX, "none", 0, 0);
        for (name, x, y, rank) in cands.iter() {
            let (x, y) = (*x, *y);
            let mut over: i64 = 0;
            if x < wl + pad {
                over += (wl + pad - x) as i64;
            }
            if x + pw > wr - pad {
                over += (x + pw - (wr - pad)) as i64;
            }
            if y < wt + pad {
                over += (wt + pad - y) as i64;
            }
            if y + ph > wb - pad {
                over += (y + ph - (wb - pad)) as i64;
            }
            let own = area(gx, gy, gx2, gy2, x, y, x + pw, y + ph);
            let mut oth: i64 = 0;
            for (ax, ay, bx2, by2) in others.iter() {
                oth += area(*ax, *ay, *bx2, *by2, x, y, x + pw, y + ph);
            }
            let cost = over * 40 + own * 2 + oth + *rank as i64;
            if cost < best.0 {
                best = (cost, name, x, y);
            }
        }
        crate::rpc::rlog(&format!(
            "dock-pick id={} edge={} work={}x{}@{},{} cost={} -> {},{}",
            id, best.1, ww, wh, wl, wt, best.0, best.2, best.3
        ));
        (best.2, best.3)
    }

    /// جای‌گذاری مجددِ فلای‌اوت/دیالوگِ باز (بعد از هر گزارش اندازهٔ تازه).
    fn place_dock(&mut self, id: &str, role: &str, pw: i32, ph: i32) {
        let (x, y) = self.dock_xy(id, pw, ph);
        if let Some(f) = self.wins.get(&key_of(id, role)) {
            let _ = f
                .window
                .set_outer_position(tao::dpi::PhysicalPosition::new(x, y));
            crate::rpc::rlog(&format!(
                "dock id={} role={} size={}x{} -> {},{}",
                id, role, pw, ph, x, y
            ));
        } else {
            crate::rpc::rlog(&format!("dock-miss id={} role={}", id, role));
        }
    }

    fn open_flyout(&mut self, target: &EventLoopWindowTarget<UserEvent>, id: &str, file: &str, w: i32, h: i32) {
        let dir = match self
            .open
            .lock()
            .ok()
            .and_then(|m| m.get(id).cloned())
            .or_else(|| {
                self.store
                    .snapshot()
                    .installed
                    .iter()
                    .find(|e| e.id == id)
                    .map(|e| e.path.clone())
            })
        {
            Some(d) => d,
            None => return,
        };
        let key = key_of(id, "flyout");
        if let Some(win) = self.wins.get(&key) {
            // Every show reloads the flyout doc: .file can point at a different
            // page between opens (Agenda uses flyout.html + planner.html) and the
            // skins re-init from disk on load (stale content otherwise). Sizes in
            // Flyout.width/height are CSS px, so scale them to the display.
            /* بازکردن دوباره: اندازهٔ پنجره را از w/h اسکین نبند. قبلاً همین
               `set_inner_size` پنجرهٔ ۴۶۶×۴۷۵ اندازه‌گیری‌شده را به ۳۵۹×۲۴۰
               کوچک می‌کرد چون اسکین ۳۰۰×۲۰۰ اعلام کرده و اندازهٔ واقعی محتوا
               بزرگ‌تر است. اندازهٔ درست را خودِ صفحه با `flyout.ready` می‌دهد،
               پس فقط اجبار به بارگذاری تازه می‌کنیم تا اندازه‌گیری تکرار شود. */
            let _ = w;
            let _ = h;
            let u = format!(
                "http://127.0.0.1:{}/g/{}/{}/{}?role=flyout&r={}",
                self.port,
                pct(&self.token),
                pct(id),
                pct(file),
                std::time::SystemTime::now()
                    .duration_since(std::time::UNIX_EPOCH)
                    .map(|d| d.as_millis())
                    .unwrap_or(0)
            );
            let _ = win.webview.evaluate_script(&format!(
                "(function(){{try{{var u='{}';if(location.href!==u)location.href=u;}}catch(e){{}}}})()",
                u
            ));
            self.flyout_shown_at.insert(key.clone(), std::time::Instant::now());
                        self.flyout_fg0.insert(key.clone(), win::foreground_hwnd());
                        /* ⚠ webview هم باید دوباره visible شود: تیکِ بستن، هم پنجره و هم
                           وب‌ویو را پنهان می‌کند؛ با set_visible روی پنجره تنها، پنل از
                           دفعهٔ دوم به بعد خالی/نامرئی می‌ماند («فقط بار اول باز می‌شود»). */
                        let _ = win.webview.set_visible(true);
                        let _ = win.window.set_visible(true);
                        let _ = win.window.set_focus();
                        win::bring_to_top(crate::embed::hwnd_of(&win.window));
                        return;
        }
        // کنار پنجرهٔ اصلی همان گجت باز میشود
        let sf = self
            .wins
            .get(&key_of(id, "main"))
            .map(|m| m.window.scale_factor())
            .unwrap_or(1.0);
        let pw = ((w.max(80) as f64) * sf).round() as i32;
        let ph = ((h.max(60) as f64) * sf).round() as i32;
        let (x, y) = self.dock_xy(id, pw, ph);

        let url = format!(
            "http://127.0.0.1:{}/g/{}/{}/{}?role=flyout",
            self.port,
            pct(&self.token),
            pct(id),
            pct(file)
        );
        let spec = Spec {
            id: id.to_string(),
            dir: dir.clone(),
            name: String::new(),
            html: file.to_string(),
            url,
            role: "flyout",
            style: Style::Flyout,
            w: pw.max(80),
            h: ph.max(60),
            x,
            y,
            on_top: true,
            zoom: 1.0,
            dpr: 0.0,
            manual: false,
            bw: 0,
            bh: 0,
        };
        let proxy = self.proxy_handle(target);
        self.build(target, &proxy, spec);
        let fk = key_of(id, "flyout");
        self.flyout_shown_at.insert(fk.clone(), std::time::Instant::now());
        self.flyout_fg0.insert(fk.clone(), win::foreground_hwnd());
        if let Some(w) = self.wins.get(&fk) {
            let _ = w.window.set_focus();
        }
    }

    // ---- بستن -----------------------------------------------------------

    /// به صفحهٔ گجت خبر بده که دیالوگ تنظیماتش بسته شد. اسکین‌های
    /// 8GadgetPack همه‌چیز را در `onSettingsClosed` بازمی‌خوانند (مثل
    /// TopFive10: تغییرِ پس‌زمینه و بازهٔ به‌روزرسانی)؛ نبودنِ این رویداد
    /// یعنی «هر چه در ستینگ عوض می‌کنم اعمال نمی‌شود».
    fn notify_settings_closed(&mut self, id: &str) {
        if let Some(w) = self.wins.get(&key_of(id, "main")) {
            let _ = w.webview.evaluate_script(
                "try{window.__ghSettingsClosed&&window.__ghSettingsClosed();}catch(e){}",
            );
        }
    }

    fn close_key(&mut self, key: &str) {
        if let Some(win) = self.wins.remove(key) {
            if win.role == "main" {
                /* دیالوگ تنظیمات هم با گجت بسته شود */
                let sk = key_of(&win.id, "settings");
                if let Some(sw) = self.wins.remove(&sk) {
                    let _ = sw.window.set_visible(false);
                    drop(sw);
                }
                let fk = key_of(&win.id, "flyout");
                if let Some(f) = self.wins.remove(&fk) {
                    let _ = f.webview.set_visible(false);
                    drop(f);
                }
                self.hub.map.remove(&win.id);
                if let Ok(mut m) = self.open.lock() {
                    m.remove(&win.id);
                }
            }
            drop(win);
        }
    }

    fn stop(&mut self, id: &str) {
        self.hub.map.remove(id);
        if let Some(mut c) = self.procs.remove(id) {
            let _ = c.kill();
        }
        let keys: Vec<String> = self
            .wins
            .keys()
            .filter(|k| k.starts_with(&format!("{}|", id)))
            .cloned()
            .collect();
        for k in keys {
            self.close_key(&k);
        }
    }

    fn quit(&mut self, cf: &mut ControlFlow) {
        self.flush_geometry();
        self.store.mark_dirty();
        self.store.save();
        let ids: Vec<String> = self.procs.keys().cloned().collect();
        for id in ids {
            self.stop(&id);
        }
        win::tray_remove();
        *cf = ControlFlow::Exit;
    }

    // ---- تنظیمات --------------------------------------------------------

    fn apply_prefs(&mut self) {
        let p = self.store.snapshot();
        for (k, w) in self.wins.iter() {
            if k.ends_with("|main") || k.ends_with("|flyout") {
                let _ = w.window.set_always_on_top(p.on_top);
            }
        }
    }

    fn flush_geometry(&mut self) {
        let moves: Vec<(String, (i32, i32))> = self.move_buf.drain().collect();
        let sizes: Vec<(String, (i32, i32))> = self.size_buf.drain().collect();
        let zooms: Vec<(String, f64)> = self.zoom_buf.drain().collect();
        let mans: Vec<(String, bool)> = self.manual_buf.drain().collect();
        let bases: Vec<(String, (i32, i32))> = self.base_buf.drain().collect();
        if moves.is_empty() && sizes.is_empty() && zooms.is_empty() && mans.is_empty() && bases.is_empty() {
            return;
        }
        let store = self.store.clone();
        store.update(|p| {
            for (id, (x, y)) in &moves {
                if id == "@manager" {
                    p.manager_x = *x;
                    p.manager_y = *y;
                } else if let Some(e) = p.installed.iter_mut().find(|e| &e.id == id) {
                    e.x = *x;
                    e.y = *y;
                }
            }
            for (id, (w, h)) in &sizes {
                if let Some(e) = p.installed.iter_mut().find(|e| &e.id == id) {
                    e.w = *w;
                    e.h = *h;
                }
            }
            for (id, z) in &zooms {
                if let Some(e) = p.installed.iter_mut().find(|e| &e.id == id) {
                    e.zoom = *z;
                }
            }
            for (id, m) in &mans {
                if let Some(e) = p.installed.iter_mut().find(|e| &e.id == id) {
                    e.manual = *m;
                }
            }
            for (id, (bw, bh)) in &bases {
                if let Some(e) = p.installed.iter_mut().find(|e| &e.id == id) {
                    e.bw = *bw;
                    e.bh = *bh;
                }
            }
        });
        store.save();
    }

    // ---- تیک و تری -------------------------------------------------------

    fn tick(&mut self, target: &EventLoopWindowTarget<UserEvent>, cf: &mut ControlFlow) {
        /* کلیپ‌بورد: هر تغییر در ویندوز شمارهٔ توالی را عوض می‌کند؛ همان لحظه
           به گجت‌های کلیپ‌بورد خبر بده تا هرگز پُل نکنند. */
        {
            let cs = win::clip_seq();
            if cs != self.clip_seq {
                self.clip_seq = cs;
                let keys: Vec<String> = self
                    .wins
                    .iter()
                    .filter(|(k, w)| {
                        k.ends_with("|main")
                            && matches!(
                                w.id.to_ascii_lowercase().as_str(),
                                "flipclip" | "retroclip" | "niclip"
                            )
                    })
                    .map(|(k, _)| k.clone())
                    .collect();
                for k in keys {
                    if let Some(w) = self.wins.get(&k) {
                        let _ = w.webview.evaluate_script("window.ghClipNow&&window.ghClipNow()");
                    }
                }
            }
        }
        /* ── خالی‌کردن دوره‌ایِ حافظهٔ WebView2 ───────────────────────────────
           ۱۷ پروسهٔ msedgewebview2 روی ~۶۷۵MB working set می‌نشستند؛ ویندوز
           اجازه می‌دهد صفحاتِ بی‌کار به دیسک برگردند. هر ۴۵ ثانیه، فقط اگر
           کاربر ۴۰ ثانیه دست به ماوس/کیبورد نزده باشد (وگرنه باعث کندی
           محسوس می‌شود)، working set همهٔ پروسه‌های WebView2 خالی می‌شود. */
        if std::time::Instant::now() >= self.next_trim {
            self.next_trim = std::time::Instant::now() + Duration::from_secs(45);
            /* GH_TRIM_NOW=1 فقط برای تست: قید idle را نادیده می‌گیرد */
            let force = std::env::var("GH_TRIM_NOW").is_ok();
            if force || win::system_idle_ms() >= 40_000 {
                let (n, before, after) = win::trim_webview_memory();
                if n > 0 {
                    crate::rpc::rlog(&format!(
                        "mem:trim procs={} {}MB -> {}MB",
                        n,
                        before / 1048576,
                        after / 1048576
                    ));
                }
            }
        }
        /* فلای‌اوت باز را ببند وقتی کاربر جای دیگری رفته. WebView2 رویداد
           فوکوس قابل‌اعتمادی نمی‌دهد و گجت‌های قدیمی no-activate‌اند (کلیک روی
           خودشان fg را عوض نمی‌کند)، پس معیار: fg نسبت به لحظهٔ باز شدن
           *تغییر کرده* باشد و به پنجره‌ای از خودمان هم نباشد. */
        {
            let fg = win::root_of(win::foreground_hwnd());
                        let ours: Vec<isize> = self
                            .wins
                            .values()
                            .map(|w| win::root_of(crate::embed::hwnd_of(&w.window)))
                            .collect();
                        let keys: Vec<String> = self
                            .wins
                            .keys()
                            .filter(|k| k.ends_with("|flyout"))
                            .cloned()
                            .collect();
                        for k in keys {
                            let old_enough = self
                                .flyout_shown_at
                                .get(&k)
                                .map(|t| t.elapsed() >= Duration::from_millis(900))
                                .unwrap_or(false);
                            let fg0 = win::root_of(self.flyout_fg0.get(&k).copied().unwrap_or(0));
                            /* نشانگر روی فلای‌اوت یا روی گجتِ صاحبش ⇒ هرگز نبند.
                               بدون این شرط، تیک همان لحظه‌ای که کاربر ماوس را به سمت پنل
                               می‌برد آن را پنهان می‌کرد و گجت «کار نمی‌کند» به نظر می‌رسید. */
                            let under_cursor = |key: &str| -> bool {
                                                            match self.wins.get(key) {
                                                                Some(w) => match w.window.outer_position() {
                                                                    Ok(p) => {
                                                                        let s = w.window.outer_size();
                                                                        win::cursor_in(
                                                                            p.x,
                                                                            p.y,
                                                                            s.width as i32,
                                                                            s.height as i32,
                                                                        )
                                                                    }
                                                                    Err(_) => false,
                                                                },
                                                                None => false,
                                                            }
                                                        };
                            let main_key = format!("{}|main", k.trim_end_matches("|flyout"));
                            let keep = under_cursor(&k) || under_cursor(&main_key);
                            if old_enough && !keep && fg != 0 && fg != fg0 && !ours.contains(&fg) {
                                crate::rpc::rlog(&format!(
                                    "flyout:hide key={} fg=0x{:X} fg0=0x{:X}",
                                    k, fg, fg0
                                ));
                                if let Some(w) = self.wins.get(&k) {
                                    let _ = w.window.set_visible(false);
                                    let _ = w.webview.set_visible(false);
                                }
                            }
                        }
        }

        /* ---- راه‌اندازی تدریجی گجت‌ها (هر تیک یکی) ---- */
        if !self.boot_q.is_empty() && Instant::now() >= self.boot_next {
            let id = self.boot_q.remove(0);
            self.boot_next = Instant::now() + Duration::from_millis(BOOT_GAP_MS);
            self.launch(target, &id);
        }

        /* ---- تسویهٔ اندازهٔ درصدی ----
           پنجره تازه dpr ندارد و apply_pct نسبی حساب می‌کند؛ اندازه را
           یک‌بار به‌صورت مطلق از فرمول واحد می‌گذاریم:
           پنجرهٔ فیزیکی = جعبهٔ پایه (CSS) × مقیاس نمایشگر × درصد. */
        {
            let pend: Vec<(String, i32, i32, i32)> = self
                .wins
                .iter()
                .filter(|(k, w)| k.ends_with("|main") && w.role == "main")
                .filter(|(_, w)| {
                    !self.pct_done.contains(&w.id)
                        && w.born.elapsed() >= Duration::from_millis(2200)
                })
                .map(|(_, w)| {
                    let ent = self
                        .store
                        .snapshot()
                        .installed
                        .iter()
                        .find(|e| e.id == w.id)
                        .map(|e| {
                            let bw = if e.bw > 40 { e.bw } else { e.w.max(60) };
                            let bh = if e.bh > 30 { e.bh } else { e.h.max(40) };
                            /* Guard: a base that was learned from a collapsed
                               viewport (the 60x40 floor in build()/apply_pct)
                               must never be re-applied as the gadget's true
                               size — it would shrink every launch to a stub
                               (displayoff/niclip/analogclock were poisoned
                               exactly this way). Skip the settle for this
                               boot; the gadget's own first size report (or a
                               mgr.base call) repairs the store. */
                            let poisoned =
                                (e.bw > 0 && e.bw <= 60 && e.bh > 0 && e.bh <= 40)
                                    || (e.bw == 0 && e.bh == 0 && e.w == 60 && e.h == 40);
                            let base = if poisoned { (0, 0) } else { (bw, bh) };
                            (base.0, base.1, e.pct)
                        })
                        .unwrap_or((0, 0, 100));
                    (w.id.clone(), ent.0, ent.1, ent.2)
                })
                .collect();
            for (id, bw, bh, pv) in pend {
                self.pct_done.insert(id.clone());
                if bw <= 40 || bh <= 30 {
                    continue;
                }
                let z = (pv as f64 / 100.0).clamp(0.5, 1.5);
                /* مقیاس باید از مانیتوری باشد که پنجره روی آن است؛
                   scale_factor() تا جابه‌جاییِ اولیه همان مانیتور اصلی
                   (۱٫۱۹۸) را می‌دهد و همهٔ گجت‌ها ۱۹٪ کوچک می‌شدند. */
                let mut sf = 0.0;
                if let Some(w) = self.wins.get(&key_of(&id, "main")) {
                    if let Ok(p) = w.window.outer_position() {
                        sf = win::dpi_at(p.x + 10, p.y + 10);
                    }
                    if !(sf > 0.5 && sf < 4.0) {
                        sf = w.window.scale_factor();
                    }
                }
                if !(sf > 0.5 && sf < 4.0) {
                    sf = if self.scr_scale > 0.5 { self.scr_scale } else { 1.0 };
                }
                let nw = ((bw as f64) * z * sf).round() as i32;
                let nh = ((bh as f64) * z * sf).round() as i32;
                self.win_base.insert(id.clone(), (bw, bh));
                let k = key_of(&id, "main");
                if let Some(w) = self.wins.get_mut(&k) {
                    let cur = w.window.inner_size();
                    if (cur.width as i32 - nw).abs() > 1 || (cur.height as i32 - nh).abs() > 1 {
                        let _ = w
                            .window
                            .set_inner_size(PhysicalSize::new(nw.max(80) as u32, nh.max(60) as u32));
                    }
                    w.w = nw;
                    w.h = nh;
                    w.zoom = z;
                    let _ = w.webview.zoom(z);
                }
                crate::rpc::rlog(&format!(
                    "settle:size id={} pct={} base={}x{} sf={:.4} -> {}x{}",
                    id, pv, bw, bh, sf, nw, nh
                ));
            }
        }

        /* ---- آیکن سینی ---- */
        let tc = win::TRAY_CLICK.swap(0, Ordering::SeqCst);
        if tc != 0 {
            if tc == 0x0205 {
                /* کلیک راست: منو */
                let items: [(u32, &str); 5] = [
                    (1, "مرکز کنترل NiHUB"),
                    (2, "بستن همهٔ گجت‌ها"),
                    (0, ""),
                    (3, "راه‌اندازی دوبارهٔ گجت‌ها"),
                    (4, "خروج"),
                ];
                let _busy = Busy::new();
                match win::tray_menu(&items) {
                    1 => self.show_manager(target),
                    2 => {
                        let ks: Vec<String> = self
                            .wins
                            .keys()
                            .filter(|k| k.ends_with("|main"))
                            .cloned()
                            .collect();
                        for k in ks {
                            if let Some(w) = self.wins.get(&k) {
                                let _ = w.window.set_visible(false);
                            }
                        }
                    }
                    3 => {
                        let ids: Vec<String> = self
                            .store
                            .snapshot()
                            .installed
                            .iter()
                            .filter(|e| e.enabled)
                            .map(|e| e.id.clone())
                            .collect();
                        self.boot_q = ids;
                        self.boot_next = Instant::now();
                    }
                    4 => {
                        /* خروجِ منوی ترای بدونِ تأیید نباشد: یک کلیکِ اشتباهی کلِ هاب را می‌بست.
                           MB_YESNO(0x4)|MB_ICONQUESTION(0x20)، IDYES=6 */
                        let yes = {
                            let _b = Busy::new();
                            win::message_box(
                                "کل هاب و همهٔ گجت‌های باز بسته شوند؟",
                                "خروج از NiHUB",
                                0x4 | 0x20,
                            ) == 6
                        };
                        if yes {
                            self.quit(cf);
                        }
                    }

                    _ => {}
                }
            } else if tc == 0x0202 || tc == 0x0203 {
                /* فقط کلیکِ چپِ واقعی (up) یا دابل‌کلیک ⇒ مرکز کنترل.
                   هر رویدادِ دیگری (حتی اگر از یک اگزِ کهنه بیاید) کاری نمی‌کند. */
                self.show_manager(target);
            } else {
                crate::rpc::rlog(&format!("tray:ignore ev=0x{:04X}", tc));
            }
        }

        /* ---- ذخیرهٔ هندسه و جایگاه گجت‌های exe ---- */
        if !self.move_buf.is_empty()
            || !self.size_buf.is_empty()
            || !self.zoom_buf.is_empty()
            || !self.manual_buf.is_empty()
            || !self.base_buf.is_empty()
        {
            self.flush_geometry();
        }
        self.apply_slots(target);
    }

    /* ---------------------------------------------------------------------
       جایگاه‌های صفحهٔ مدیر (گجت‌های exe / child webview)
       --------------------------------------------------------------------- */
    fn apply_slots(&mut self, _target: &EventLoopWindowTarget<UserEvent>) {
        if self.hub.slots.is_empty() {
            return;
        }
        let slots = self.hub.slots.clone();
        let dpr = if self.hub.dpr > 0.4 { self.hub.dpr } else { 1.0 };
        for s in slots.iter() {
            match self.hub.map.get(&s.id) {
                Some(embed::Embed::Exe { hwnd, .. }) => {
                    if embed::alive(*hwnd) {
                        embed::place(
                            *hwnd,
                            (s.x * dpr).round() as i32,
                            (s.y * dpr).round() as i32,
                            (s.w * dpr).round() as i32,
                            (s.h * dpr).round() as i32,
                        );
                    }
                }
                Some(embed::Embed::Web(wv)) => embed::set_bounds(wv, &s, dpr),
                None => {}
            }
        }
    }

    /* ---------------------------------------------------------------------
       IPC صفحه‌ها (window.ipc.postMessage) — سطح تماس شیم با میزبان
       --------------------------------------------------------------------- */
    fn ipc(
        &mut self,
        target: &EventLoopWindowTarget<UserEvent>,
        id: &str,
        call: &str,
        args: &serde_json::Value,
    ) {
        let at = |i: usize| args.get(i).cloned().unwrap_or(serde_json::Value::Null);
        let astr = |i: usize| -> String {
            match at(i) {
                serde_json::Value::String(s) => s,
                serde_json::Value::Null => String::new(),
                v => v.to_string(),
            }
        };
        let aint = |i: usize| -> i64 {
            match at(i) {
                serde_json::Value::Number(n) => n.as_i64().map(|x| x).or_else(|| n.as_f64().map(|f| f as i64)).unwrap_or(0),
                serde_json::Value::String(s) => s.parse::<f64>().map(|f| f as i64).unwrap_or(0),
                serde_json::Value::Bool(b) => b as i64,
                _ => 0,
            }
        };
        let maink = key_of(id, "main");

        match call {
            "boot" => {}

            "log" => crate::rpc::rlog(&format!("page:{} {}", id, astr(0))),

            /* کشیدن پنجره با کپشن بومی: نرم و بدون لرزش */
            "drag" => {
                let k = if self.wins.contains_key(&maink) {
                    maink.clone()
                } else {
                    key_of(id, "manager")
                };
                if let Some(w) = self.wins.get(&k) {
                    win::start_drag(w.hwnd);
                }
            }

            /* تغییر اندازهٔ پنجره از نوار لبهٔ صفحه */
            "size" => {
                let (w, h) = (aint(0) as i32, aint(1) as i32);
                let role = astr(3);
                /* dpr صفحه ⇒ مقیاس نمایشگر (بدون زوم). اندازهٔ درصدی فقط
                   بعد از همین گزارش معنا دارد، چون قبلش dpr پنجره صفر است. */
                let d = match at(2) {
                    serde_json::Value::Number(n) => n.as_f64().unwrap_or(0.0),
                    serde_json::Value::String(s2) => s2.parse::<f64>().unwrap_or(0.0),
                    _ => 0.0,
                };
                if d > 0.5 {
                    /* اندازه از گزارش خودِ صفحه بسته می‌شود: جعبهٔ محتوا (CSS)
                       × dpr همان صفحه = پیکسل فیزیکی پنجره. با این روش زومِ
                       حافظه‌ای WebView2 هم بی‌اثر می‌شود. */
                    /* هر پنجرهٔ گجت فقط «یک‌بار» از گزارشِ صفحه اندازه می‌گیرد
                       (همان اولین اندازهٔ محتوا) و بعد قفل می‌شود. گزارش‌های
                       بعدی — که با تغییرِ محتوا بزرگ‌تر می‌شدند — نادیده
                       گرفته می‌شوند؛ وگرنه پنجره هر بار ۲ تا ۴ برابر می‌شد. */
                    /* گجت‌های اصلی: اندازه را **کامل** از استور/مدیر می‌گیرند و
                       هیچ گزارشِ صفحه‌ای را قبول نمی‌کنند. هر روشِ «اولین گزارش»
                       یا «رشد تا محتوا» پنجره را (بسته به لحظهٔ اندازه‌گیری)
                       بزرگ/کوچک می‌کرد و همان آشفتگیِ همیشگی بود. صفحه خودش با
                       مقیاسِ نسبی داخلِ هر اندازه‌ای جا می‌شود. */
                    /* گجتِ اصلی/داک: فقط **اولین** گزارشِ صفحه پذیرفته می‌شود
                       (همان اندازهٔ واقعیِ محتوا در لحظهٔ بالا آمدن) و بعد قفل
                       می‌شود. گزارش‌های بعدی — که با تغییرِ محتوا یا مقیاسِ
                       نسبی بزرگ‌تر می‌شدند — نادیده گرفته می‌شوند؛ وگرنه پنجره
                       هر بار ۲ تا ۴ برابر می‌شد (RetroClip ۱۳۰۷px، تقویم ۵۹۴). */
                    let once = role != "settings" && role != "flyout" && !self.fitted.contains(&maink);
                    if role != "settings" && role != "flyout" && !once {
                        crate::rpc::rlog(&format!("ipc:size IGNORE id={} role={} report={}x{}", id, role, w, h));
                    }
                    if w > 40 && h > 30 && (role == "settings" || role == "flyout" || once) {
                        if once {
                            self.fitted.insert(maink.clone());
                        }
                        let mut pw = (w as f64 * d).round() as i32;
                        let mut ph = (h as f64 * d).round() as i32;
                        /* دیالوگ تنظیمات پنجرهٔ خودش را دارد؛ اندازه‌اش هم از
                           محتوای همان صفحه می‌آید (پنل Advanced بلند می‌شود). */
                        let k = if role == "settings" {
                            key_of(id, "settings")
                        } else {
                            maink.clone()
                        };
                        /* دیالوگِ ستینگ اجازهٔ رشد ندارد: اولین اندازهٔ
                           اندازه‌گیری‌شده قفل می‌شود. گزارش‌های بعدیِ شیم
                           (بعد از هر تغییرِ گزینه) دیالوگ را بلندتر و بلندتر
                           می‌کردند تا نصفِ صفحه را می‌گرفت. */
                        let (mut pw, mut ph) = (pw, ph);
                        if role == "settings" {
                            let f = *self.settings_box.entry(id.to_string()).or_insert((pw, ph));
                            pw = pw.min(f.0.max(360));
                            /* رشد تا ۱٫۵ برابرِ اولین اندازه مجاز است (ردیفِ
                               هفتم و نوارِ اندازه جا شود) ولی نه بیشتر. */
                            /* سقفِ ستینگ = ارتفاعِ ناحیهٔ کارِ همان مانیتور (منهایِ
                               ۶۰px). سقفِ «۲ برابرِ اولین اندازه» دیالوگ را کوتاه
                               نگه می‌داشت و ردیف‌های پایین (عرض/فونت) بریده
                               می‌شدند. */
                            let mut cap = 900;
                            if let Some(x) = self.wins.get(&k) {
                                if let Ok(p) = x.window.outer_position() {
                                    let (_, _, _, ah) = win::work_area_at(p.x + 20, p.y + 20);
                                    if ah > 200 {
                                        cap = ah - 60;
                                    }
                                }
                            }
                            ph = ph.min(cap.max(f.1));
                        }
                        if let Some(x) = self.wins.get_mut(&k) {
                            let cur = x.window.inner_size();
                            if (cur.width as i32 - pw).abs() > 2
                                || (cur.height as i32 - ph).abs() > 2
                            {
                                let _ = x.window.set_inner_size(PhysicalSize::new(
                                    pw.max(80) as u32,
                                    ph.max(60) as u32,
                                ));
                                x.w = pw;
                                x.h = ph;
                                /* دیالوگ ستینگ هم پنهان ساخته می‌شود؛ نمایشش
                                   بعد از اولین اندازه‌گیری محتواست. */
                                if role == "settings" {
                                    let _ = x.window.set_visible(true);
                                    let _ = x.window.set_focus();
                                }
                                /* گاردِ سخت: هیچ گجتی از ناحیهٔ کارِ مانیتور بزرگ‌تر نشود.
                                   (یک گزارشِ اشتباهِ صفحه کلِ پنجره را ۱۳۰۰px می‌کرد و
                                   از مانیتور بیرون می‌رفت؛ این‌جا قطع می‌شود.) */
                                if role != "settings" && role != "flyout" {
                                    let wa = crate::win::work_area_at(200, 200);
                                    let cw = (wa.2 as f64 / d).round() as i32;
                                    let ch = (wa.3 as f64 / d).round() as i32;
                                    let pw2 = pw.min((cw as f64 * d).round() as i32).max(80);
                                    let ph2 = ph.min((ch as f64 * d).round() as i32).max(60);
                                    if pw2 != pw || ph2 != ph {
                                        crate::rpc::rlog(&format!(
                                            "ipc:size CLAMP id={} {}x{} -> {}x{} (work {}x{})",
                                            id, pw, ph, pw2, ph2, cw, ch
                                        ));
                                        pw = pw2;
                                        ph = ph2;
                                    }
                                }
                                crate::rpc::rlog(&format!(
                                    "ipc:size id={} box={}x{} dpr={:.4} -> {}x{}",
                                    id, w, h, d, pw, ph
                                ));
                            }
                        }
                        /* اندازهٔ واقعی معلوم شد: دیالوگ/فلای‌اوت را دوباره به
                           گجت بچسبان (نه فقط «داخل مانیتور نگه دار»). */
                        if role == "settings" || role == "flyout" {
                            self.place_dock(id, &role, pw.max(90), ph.max(70));
                            /* بعد از جای‌گذاری، پنجره را داخلِ ناحیهٔ کارِ
                               مانیتور مهار کن؛ وگرنه با هر تغییرِ ستینگ که ارتفاع
                               محتوا را عوض می‌کند دیالوگ جابه‌جا/بیرون می‌زد. */
                            if let Some(x) = self.wins.get(&k) {
                                if let Ok(p) = x.window.outer_position() {
                                    let (l, t, aw, ah) = win::work_area_at(p.x + 20, p.y + 20);
                                    let sz = x.window.outer_size();
                                    let nx = p.x.min(l + aw - sz.width as i32).max(l);
                                    let ny = p.y.min(t + ah - sz.height as i32).max(t);
                                    if nx != p.x || ny != p.y {
                                        let _ = x.window.set_outer_position(
                                            tao::dpi::PhysicalPosition::new(nx, ny),
                                        );
                                        crate::rpc::rlog(&format!(
                                            "settings:clamp {} ({},{}) -> ({},{})",
                                            id, p.x, p.y, nx, ny
                                        ));
                                    }
                                }
                            }
                        }
                        self.pct_done.insert(id.to_string());
                    }
                }
                if w > 40 && h > 30 {
                    if let Some(win) = self.wins.get_mut(&maink) {
                        if !win.manual {
                            let sf = win.window.scale_factor();
                            let pw = (w as f64 * sf).round() as i32;
                            let ph = (h as f64 * sf).round() as i32;
                            let cur = win.window.inner_size();
                            let nw = pw.max(cur.width as i32);
                            let nh = ph.max(cur.height as i32);
                            if nw > cur.width as i32 + 1 || nh > cur.height as i32 + 1 {
                                let _ = win.window.set_inner_size(PhysicalSize::new(
                                    nw as u32,
                                    nh as u32,
                                ));
                                win.w = nw;
                                win.h = nh;
                                crate::rpc::rlog(&format!("ipc:size id={} -> {}x{}", id, nw, nh));
                            }
                        }
                    }
                }
            }

            "size.pct" => {
                let p = aint(0) as i32;
                self.apply_pct(id, p);
            }

            "size.reset" => self.apply_pct(id, 100),

            "hover" => {}

            /* منوی راست‌کلیک روی بدنهٔ گجت */
            "menu" => {
                let items: [(u32, &str); 3] = [(1, "تنظیمات…"), (0, ""), (2, "بستن گجت")];
                let _busy = Busy::new();
                match win::tray_menu(&items) {
                    1 => self.open_settings(target, id),
                    2 => {
                        self.close_key(&maink);
                        if let Ok(mut m) = self.open.lock() {
                            m.remove(id);
                        }
                        let _ = self.store.update(|d| {
                            if let Some(e) = d.installed.iter_mut().find(|e| e.id == id) {
                                e.enabled = false;
                            }
                        });
                        self.store.save();
                    }
                    _ => {}
                }
            }

            "close" => {
                let role = astr(0);
                if role == "settings" {
                    self.close_key(&key_of(id, "settings"));
                    self.notify_settings_closed(id);
                } else if role == "flyout" {
                    self.close_key(&key_of(id, "flyout"));
                } else {
                    self.close_key(&maink);
                    if let Ok(mut m) = self.open.lock() {
                        m.remove(id);
                    }
                    /* «کاربر خودش بست» = در استور هم بسته بماند تا با
                       ری‌استارت دوباره بالا نیاید؛ مختصاتش دست‌نخورده
                       می‌ماند و با اجرای بعدی همان‌جا باز می‌شود. */
                    let sid = id.to_string();
                    let _ = self.store.update(|d| {
                        if let Some(e) = d.installed.iter_mut().find(|e| e.id == sid) {
                            e.enabled = false;
                        }
                    });
                    self.store.save();
                }
            }

            "hideAll" => {
                let ks: Vec<String> = self
                    .wins
                    .keys()
                    .filter(|k| k.ends_with("|main") || k.ends_with("|flyout"))
                    .cloned()
                    .collect();
                for k in ks {
                    if let Some(w) = self.wins.get(&k) {
                        let _ = w.window.set_visible(false);
                    }
                }
            }

            "settings.open" | "settings.show" => self.open_settings(target, id),

            /* «تأیید» و «انصراف» نوار پایین دیالوگ تنظیمات. قلاب
               SettingsClosing خودِ اسکین پیش از این پیام در صفحه صدا زده
               می‌شود (شیم)، اینجا فقط ذخیره/بازگردانی و بستن است. */
            "settings.ok" => {
                self.oset.remove(id);
                let k = key_of(id, "settings");
                self.close_key(&k);
                self.notify_settings_closed(id);
                self.store.save();
                let zp = self
                    .store
                    .snapshot()
                    .installed
                    .iter()
                    .find(|e| e.id == id)
                    .map(|x| (x.pct as f64 / 100.0).clamp(0.5, 1.5))
                    .unwrap_or(1.0);
                if let Some(w) = self.wins.get_mut(&key_of(id, "main")) {
                    w.zoom = zp;
                    let _ = w.webview.zoom(zp);
                    let _ = w.webview.evaluate_script("location.reload()");
                }
                crate::rpc::rlog(&format!("settings:ok id={}", id));
            }

            "settings.cancel" => {
                if let Some((e, gs)) = self.oset.remove(id) {
                    self.store.update(|d| {
                        if let Some(x) = d.installed.iter_mut().find(|x| x.id == id) {
                            *x = e.clone();
                        }
                        d.gsettings.insert(id.to_string(), gs.clone());
                    });
                    self.store.save();
                }
                let k = key_of(id, "settings");
                self.close_key(&k);
                self.notify_settings_closed(id);
                if let Some(w) = self.wins.get_mut(&key_of(id, "main")) {
                    let _ = w.webview.evaluate_script("location.reload()");
                }
                crate::rpc::rlog(&format!("settings:cancel id={}", id));
            }

            "settings.set" => {
                let k = astr(0);
                let v = at(1);
                if k == "pct" {
                    if let Some(n) = v.as_i64() {
                        self.apply_pct(id, n as i32);
                    }
                }
                self.store.set_setting(id, &k, v);
            }

            "flyout.show" => {
                let file = astr(0);
                let (w, h) = (aint(1) as i32, aint(2) as i32);
                if !file.is_empty() {
                    self.open_flyout(target, id, &file, w, h);
                }
            }

            /* صفحهٔ فلای‌اوت اندازهٔ واقعی محتوایش را اعلام می‌کند؛ پنجره فقط
               بزرگ می‌شود (هیچ‌وقت کوچک نمی‌شود تا محتوا نلرزد). */
            "flyout.ready" => {
                let (w, h) = (aint(0) as i32, aint(1) as i32);
                let dpr = match at(2) {
                    serde_json::Value::Number(n) => n.as_f64().unwrap_or(0.0),
                    _ => 0.0,
                };
                let k = key_of(id, "flyout");
                if let Some(win) = self.wins.get_mut(&k) {
                    let sf = win.window.scale_factor();
                    let d = if dpr > 0.4 { dpr } else { sf };
                    let pw = (w as f64 * d).round() as i32;
                    let ph = (h as f64 * d).round() as i32;
                    let cur = win.window.inner_size();
                    /* گزارش صفحه مرجع است، نه «فقط بزرگ‌تر». اندازهٔ اولیهٔ
                       پنجره از Flyout.width/height (پیش‌فرض ۳۰۰×۲۰۰) می‌آید و
                       با grow-only هیچ‌وقت کوچک نمی‌شد؛ نتیجه: پنل ۲۹۰×۱۹۴
                       برای محتوای ۱۳۵×۸۰. */
                    /* کمی حاشیهٔ امن: گزارش صفحه از لبهٔ متن گرفته می‌شود و
                       بدون آن، آخرین حرف تیتر («Shutdown») بریده می‌شد. */
                    let pad = (d * 10.0).round() as i32;
                    let nw = (pw + pad).max(90);
                    let nh = (ph + (d * 8.0).round() as i32).max(70);
                    if (cur.width as i32 - nw).abs() > 1 || (cur.height as i32 - nh).abs() > 1 {
                        let _ = win
                            .window
                            .set_inner_size(PhysicalSize::new(nw as u32, nh as u32));
                        win.w = nw;
                        win.h = nh;
                        crate::rpc::rlog(&format!(
                            "ipc:flyout.ready id={} -> {}x{}",
                            id, nw, nh
                        ));
                    }
                    /* فلای‌اوت پنهان ساخته می‌شود تا اندازه‌گیری بی‌لرزش باشد؛
                       نمایشش همین‌جاست، بعد از اینکه اندازهٔ درست ثبت شد. */
                    let _ = win.window.set_visible(true);
                }
                /* اندازهٔ واقعی حالا معلوم است: دوباره به گجت بچسبان تا پنلِ
                   بلندتر از لبهٔ مانیتور بیرون نزند. */
                let (fw, fh) = self
                    .wins
                    .get(&k)
                    .map(|w| (w.w.max(90), w.h.max(70)))
                    .unwrap_or((300, 200));
                self.place_dock(id, "flyout", fw, fh);
            }

            "flyout.hide" => {
                let k = key_of(id, "flyout");
                if let Some(w) = self.wins.get(&k) {
                    let _ = w.window.set_visible(false);
                    let _ = w.webview.set_visible(false);
                }
            }

            "sound" => win::beep(),

            other => {
                if other.starts_with("dbg.") {
                    crate::rpc::rlog(&format!("dbg:{} {} {:?}", id, other, at(0)));
                }
            }
        }
    }
}
