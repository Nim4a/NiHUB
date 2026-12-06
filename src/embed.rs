//! جاسازی گجت‌ها داخل پنجرهٔ «اپ مادر» — مدل تک‌اپ / تک‌آیکون.
//!
//! * گجت‌های وب (از جمله گجت‌های قدیمی 8GadgetPack) به‌صورت child webview
//!   داخل پنجرهٔ مدیر ساخته می‌شوند؛ پنجرهٔ مستقل و آیکون تری ندارند.
//! * گجت‌های exe (audio-widget / shamsi-widget) با `GH_HUB=1` اجرا می‌شوند،
//!   پس خودشان آیکون تری نمی‌سازند؛ پنجره‌شان به تملک پنجرهٔ مدیر درمی‌آید و
//!   روی همان جایگاه (slot)ی که صفحهٔ مدیر گزارش می‌کند می‌نشیند.

use std::collections::HashMap;
use std::sync::atomic::{AtomicIsize, AtomicU32, Ordering};

use tao::event_loop::EventLoopProxy;
use tao::window::Window;
use wry::dpi::{LogicalPosition, LogicalSize, Position, Size};
use wry::raw_window_handle::{HasWindowHandle, RawWindowHandle};
use wry::{Rect, WebView, WebViewBuilder};

use crate::UserEvent;

// ---------------------------------------------------------------------------
// کمینه‌ی Win32 که برای میزبانی لازم است (user32)
// ---------------------------------------------------------------------------

pub mod ffi {
    #[repr(C)]
    pub struct Point {
        pub x: i32,
        pub y: i32,
    }

    #[repr(C)]
    pub struct Rect4 {
        pub left: i32,
        pub top: i32,
        pub right: i32,
        pub bottom: i32,
    }

    #[link(name = "user32")]
    unsafe extern "system" {
        pub fn SetParent(child: isize, parent: isize) -> isize;
        pub fn SetWindowPos(
            h: isize,
            after: isize,
            x: i32,
            y: i32,
            cx: i32,
            cy: i32,
            flags: u32,
        ) -> i32;
        pub fn GetWindowLongPtrW(h: isize, idx: i32) -> isize;
        pub fn SetWindowLongPtrW(h: isize, idx: i32, val: isize) -> isize;
        pub fn GetWindow(h: isize, cmd: u32) -> isize;
        pub fn IsWindow(h: isize) -> i32;
        pub fn IsWindowVisible(h: isize) -> i32;
        pub fn IsIconic(h: isize) -> i32;
        pub fn ShowWindow(h: isize, cmd: i32) -> i32;
        pub fn GetWindowThreadProcessId(h: isize, pid: *mut u32) -> u32;
        pub fn GetClassNameW(h: isize, buf: *mut u16, max: i32) -> i32;
        pub fn GetWindowTextW(h: isize, buf: *mut u16, max: i32) -> i32;
        pub fn ClientToScreen(h: isize, pt: *mut Point) -> i32;
        pub fn MonitorFromPoint(pt: Point, flags: u32) -> isize;
        pub fn GetWindowRect(h: isize, r: *mut Rect4) -> i32;
        pub fn GetAsyncKeyState(vk: i32) -> i16;
        pub fn EnumWindows(
            cb: Option<unsafe extern "system" fn(isize, isize) -> i32>,
            lp: isize,
        ) -> i32;
    }

    #[link(name = "shcore")]
    unsafe extern "system" {
        pub fn GetDpiForMonitor(hmon: isize, dpi_type: i32, x: *mut u32, y: *mut u32) -> i32;
    }
}

pub const GW_OWNER: u32 = 4;
pub const GWL_HWNDPARENT: i32 = -8;
pub const SWP_NOZORDER: u32 = 0x0004;
pub const SWP_NOACTIVATE: u32 = 0x0010;
pub const SWP_SHOWWINDOW: u32 = 0x0040;

static SCAN_PID: AtomicU32 = AtomicU32::new(0);
static SCAN_HWND: AtomicIsize = AtomicIsize::new(0);
static SCAN_ANY: AtomicIsize = AtomicIsize::new(0);

unsafe extern "system" fn enum_cb(h: isize, _lp: isize) -> i32 {
    let mut pid: u32 = 0;
    ffi::GetWindowThreadProcessId(h, &mut pid);
    if pid == SCAN_PID.load(Ordering::SeqCst) {
        let mut buf = [0u16; 256];
        let n = ffi::GetClassNameW(h, buf.as_mut_ptr(), 256);
        let cls = String::from_utf16_lossy(&buf[..n.max(0) as usize]);
        let skip = cls == "tooltips_class32"
            || cls == "Shell_TrayWnd"
            || cls == "IME"
            || cls.starts_with("MSCTFIME");
        if !skip {
            SCAN_ANY.store(h, Ordering::SeqCst);
            let unowned = ffi::GetWindow(h, GW_OWNER) == 0;
            if unowned && ffi::IsWindowVisible(h) != 0 {
                SCAN_HWND.store(h, Ordering::SeqCst);
                return 0; // تمام
            }
        }
    }
    1
}

/// پنجرهٔ اصلی یک پروسه (اگر تا این لحظه ساخته و نمایان شده باشد).
pub fn window_of_pid(pid: u32) -> Option<isize> {
    SCAN_HWND.store(0, Ordering::SeqCst);
    SCAN_ANY.store(0, Ordering::SeqCst);
    SCAN_PID.store(pid, Ordering::SeqCst);
    unsafe {
        ffi::EnumWindows(Some(enum_cb), 0);
    }
    let h = SCAN_HWND.load(Ordering::SeqCst);
    if h != 0 {
        Some(h)
    } else {
        None
    }
}

pub fn hwnd_of(w: &Window) -> isize {
    match w.window_handle().map(|h| h.as_raw()) {
        Ok(RawWindowHandle::Win32(h)) => h.hwnd.get() as isize,
        _ => 0,
    }
}

pub fn alive(h: isize) -> bool {
    h != 0 && unsafe { ffi::IsWindow(h) != 0 }
}

/// پنجرهٔ گجت را به تملک پنجرهٔ مدیر درمی‌آورد: نه آیکون تری، نه دکمهٔ تسک‌بار،
/// و همیشه روی اپ مادر می‌ماند.
pub fn adopt(h: isize, owner: isize) {
    if h == 0 || owner == 0 {
        return;
    }
    unsafe {
        ffi::SetWindowLongPtrW(h, GWL_HWNDPARENT, owner);
    }
}

pub fn place(h: isize, x: i32, y: i32, w: i32, h_: i32) {
    if h == 0 {
        return;
    }
    unsafe {
        // اگر گجت خودش را مینیمایز کرده باشد، اول بازش میکنیم
        if ffi::IsIconic(h) != 0 {
            ffi::ShowWindow(h, 9); // SW_RESTORE
        }
        ffi::SetWindowPos(
            h,
            0,
            x,
            y,
            w.max(40),
            h_.max(30),
            SWP_NOZORDER | SWP_NOACTIVATE | SWP_SHOWWINDOW,
        );
    }
}

pub fn show(h: isize) {
    if h != 0 {
        unsafe {
            ffi::ShowWindow(h, 5);
        }
    }
}

/// گوشهٔ بالا-چپ ناحیهٔ کاری (client) یک پنجره، در مختصات صفحه.
pub fn client_origin(w: isize) -> (i32, i32) {
    let mut p = ffi::Point { x: 0, y: 0 };
    unsafe {
        ffi::ClientToScreen(w, &mut p);
    }
    (p.x, p.y)
}

/// آیا کلید چپ ماوس همین حالا پایین است؟ (یعنی کاربر در حال کشیدن پنجره است)
pub fn lbutton_down() -> bool {
    let st = unsafe { ffi::GetAsyncKeyState(0x01) };
    (st as u16 & 0x8000) != 0
}

/// گوشهٔ چپ-بالای واقعی پنجره روی صفحه (برای تشخیص جابه‌جایی دستی کاربر).
pub fn winpos(h: isize) -> Option<(i32, i32)> {
    if h == 0 {
        return None;
    }
    let mut r = ffi::Rect4 { left: 0, top: 0, right: 0, bottom: 0 };
    let ok = unsafe { ffi::GetWindowRect(h, &mut r) };
    if ok == 0 {
        None
    } else {
        Some((r.left, r.top))
    }
}

// ---------------------------------------------------------------------------
// جایگاه‌ها و جاسازی‌ها
// ---------------------------------------------------------------------------

/// یک جایگاه روی صفحهٔ مدیر؛ مختصات به پیکسل CSS صفحه است.
#[derive(Clone, Debug, Default)]
pub struct Slot {
    pub id: String,
    pub x: f64,
    pub y: f64,
    pub w: f64,
    pub h: f64,
}

pub enum Embed {
    /// گجت وب: child webview داخل پنجرهٔ مدیر.
    Web(WebView),
    /// گجت exe: پنجرهٔ خودش، تملک‌شده توسط پنجرهٔ مدیر.
    Exe { hwnd: isize, pid: u32, tries: u32 },
}

pub struct Hub {
    pub map: HashMap<String, Embed>,
    pub slots: Vec<Slot>,
    /// مقیاس صفحهٔ مدیر برای تبدیل px صفحه به px فیزیکی.
    pub dpr: f64,
}

impl Hub {
    pub fn new() -> Self {
        Hub {
            map: HashMap::new(),
            slots: Vec::new(),
            dpr: 1.0,
        }
    }

    pub fn slot_of(&self, id: &str) -> Option<Slot> {
        self.slots.iter().find(|s| s.id == id).cloned()
    }

    pub fn contains(&self, id: &str) -> bool {
        self.map.contains_key(id)
    }

    pub fn ids(&self) -> Vec<String> {
        self.map.keys().cloned().collect()
    }
}

/// ساخت child webview گجت وب داخل پنجرهٔ مدیر.
pub fn spawn_web(
    parent: &Window,
    url: &str,
    init: &str,
    proxy: EventLoopProxy<UserEvent>,
    id: &str,
    slot: &Slot,
    dpr: f64,
) -> Result<WebView, String> {
    let p = proxy;
    let wid = id.to_string();
    /* کشیدن‌و‌رهاکردنِ فایل/میانبر روی پنجرهٔ گجت: WebView2 رویداد را به ما
       می‌دهد؛ مسیرها را به‌عنوان UserEvent به حلقهٔ اصلی می‌فرستیم تا گجت
       (تابع window.ghDrop) آیتم را به داک اضافه کند. روی ویندوز مقدار برگشتیِ
       هندلر نادیده گرفته می‌شود. */
    let dnd = {
        let p2 = p.clone();
        let wid2 = wid.clone();
        move |e: wry::DragDropEvent| {
            if let wry::DragDropEvent::Drop { paths, .. } = e {
                let list: Vec<String> = paths.iter().map(|x| x.to_string_lossy().to_string()).collect();
                if !list.is_empty() {
                    let _ = p2.send_event(UserEvent::Drop { id: wid2.clone(), paths: list });
                }
            }
            true
        }
    };
    let vb = WebViewBuilder::new()
        .with_url(url)
        .with_initialization_script(init)
        .with_bounds(bounds(slot, dpr))
        .with_transparent(true)
        .with_background_color((0, 0, 0, 0))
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
                let _ = p.send_event(UserEvent::Ipc {
                    id: wid.clone(),
                    call,
                    args,
                });
            }
        });
    vb.build_as_child(parent).map_err(|e| e.to_string())
}

pub fn bounds(s: &Slot, _dpr: f64) -> Rect {
    Rect {
        position: Position::Logical(LogicalPosition::new(s.x, s.y)),
        size: Size::Logical(LogicalSize::new(s.w.max(60.0), s.h.max(40.0))),
    }
}

pub fn set_bounds(wv: &WebView, s: &Slot, dpr: f64) {
    let _ = wv.set_bounds(bounds(s, dpr));
}

pub fn set_visible(wv: &WebView, v: bool) {
    let _ = wv.set_visible(v);
}
