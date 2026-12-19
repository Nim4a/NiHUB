// Thin Win32 layer: tray icon + menu, file/folder dialogs, registry, shell and
// machine facts. Hand-rolled FFI on purpose — no extra crate, and this box
// builds with the GNU toolchain where every new dependency is a risk.

#![allow(non_snake_case, non_camel_case_types, dead_code)]

use std::os::windows::process::CommandExt;
use std::sync::atomic::{AtomicIsize, AtomicU32, Ordering};

pub type HWND = isize;
pub type HICON = isize;
pub type HMENU = isize;
pub type HINSTANCE = isize;
pub type UINT = u32;
pub type WPARAM = usize;
pub type LPARAM = isize;
pub type LRESULT = isize;

pub const WM_APP: u32 = 0x8000;
pub const WM_TRAY: u32 = WM_APP + 1;
pub const WM_LBUTTONUP: u32 = 0x0202;
pub const WM_RBUTTONUP: u32 = 0x0205;
pub const WM_LBUTTONDBLCLK: u32 = 0x0203;
pub const WM_COMMAND: u32 = 0x0111;
pub const WM_DESTROY: u32 = 0x0002;
pub const HWND_MESSAGE: isize = -3;

pub const NIF_MESSAGE: u32 = 0x1;
pub const NIF_ICON: u32 = 0x2;
pub const NIF_TIP: u32 = 0x4;
pub const NIF_INFO: u32 = 0x10;

pub const IMAGE_ICON: u32 = 1;
pub const LR_LOADFROMFILE: u32 = 0x0010;
pub const LR_DEFAULTSIZE: u32 = 0x0040;
pub const IDI_APPLICATION: usize = 32512;

pub const MF_STRING: u32 = 0x0;
pub const MF_SEPARATOR: u32 = 0x800;
pub const TPM_RETURNCMD: u32 = 0x0100;
pub const TPM_RIGHTBUTTON: u32 = 0x0002;

pub const MB_OK: u32 = 0x0;
pub const MB_ICONINFORMATION: u32 = 0x40;
pub const MB_ICONERROR: u32 = 0x10;

/// غیرفعال کردن حاشیهٔ سایه‌دار پنجرهٔ بدون قاب + کلیدهای منوی پنجره.
pub const HTCAPTION: isize = 2;
pub const WM_NCLBUTTONDOWN: u32 = 0x00A1;

#[repr(C)]
struct NotifyIconDataW {
    cbSize: u32,
    hWnd: HWND,
    uID: u32,
    uFlags: u32,
    uCallbackMessage: u32,
    hIcon: HICON,
    szTip: [u16; 128],
    dwState: u32,
    dwStateMask: u32,
    szInfo: [u16; 256],
    uVersion: u32,
    szInfoTitle: [u16; 64],
    dwInfoFlags: u32,
    guidItem: [u8; 16],
    hBalloonIcon: HICON,
}

#[repr(C)]
struct WndClassW {
    style: u32,
    lpfnWndProc: Option<unsafe extern "system" fn(HWND, u32, WPARAM, LPARAM) -> LRESULT>,
    cbClsExtra: i32,
    cbWndExtra: i32,
    hInstance: HINSTANCE,
    hIcon: HICON,
    hCursor: isize,
    hbrBackground: isize,
    lpszMenuName: *const u16,
    lpszClassName: *const u16,
}

#[repr(C)]
struct Point {
    x: i32,
    y: i32,
}

#[repr(C)]
struct MemoryStatusEx {
    dwLength: u32,
    dwMemoryLoad: u32,
    ullTotalPhys: u64,
    ullAvailPhys: u64,
    ullTotalPageFile: u64,
    ullAvailPageFile: u64,
    ullTotalVirtual: u64,
    ullAvailVirtual: u64,
    ullAvailExtendedVirtual: u64,
}

#[repr(C)]
struct BrowseInfoW {
    hwndOwner: HWND,
    pidlRoot: *mut core::ffi::c_void,
    pszDisplayName: *mut u16,
    lpszTitle: *const u16,
    ulFlags: u32,
    lpfn: isize,
    lParam: LPARAM,
    iImage: i32,
}

#[repr(C)]
struct OpenFileNameW {
    lStructSize: u32,
    hwndOwner: HWND,
    hInstance: HINSTANCE,
    lpstrFilter: *const u16,
    lpstrCustomFilter: *mut u16,
    nMaxCustFilter: u32,
    nFilterIndex: u32,
    lpstrFile: *mut u16,
    nMaxFile: u32,
    lpstrFileTitle: *mut u16,
    nMaxFileTitle: u32,
    lpstrInitialDir: *const u16,
    lpstrTitle: *const u16,
    Flags: u32,
    nFileOffset: u16,
    nFileExtension: u16,
    lpstrDefExt: *const u16,
    lCustData: LPARAM,
    lpfnHook: isize,
    lpTemplateName: *const u16,
    pvReserved: *mut core::ffi::c_void,
    dwReserved: u32,
    FlagsEx: u32,
}

#[link(name = "user32")]
unsafe extern "system" {
    fn RegisterClassW(c: *const WndClassW) -> u16;
    fn CreateWindowExW(ex: u32, cls: *const u16, name: *const u16, style: u32, x: i32, y: i32, w: i32, h: i32, parent: HWND, menu: HMENU, inst: HINSTANCE, param: *mut core::ffi::c_void) -> HWND;
    fn DefWindowProcW(h: HWND, m: u32, w: WPARAM, l: LPARAM) -> LRESULT;
    fn DestroyWindow(h: HWND) -> i32;
    fn GetCursorPos(p: *mut Point) -> i32;
    fn CreatePopupMenu() -> HMENU;
    fn AppendMenuW(m: HMENU, flags: u32, id: usize, item: *const u16) -> i32;
    fn TrackPopupMenu(m: HMENU, flags: u32, x: i32, y: i32, reserved: i32, h: HWND, r: *const core::ffi::c_void) -> i32;
    fn DestroyMenu(m: HMENU) -> i32;
    fn SetForegroundWindow(h: HWND) -> i32;
    fn SetWindowLongPtrW(h: HWND, idx: i32, val: isize) -> isize;
    fn CallWindowProcW(prev: isize, h: HWND, m: u32, w: WPARAM, l: LPARAM) -> LRESULT;
    fn PostMessageW(h: HWND, m: u32, w: WPARAM, l: LPARAM) -> i32;
    fn MessageBoxW(h: HWND, text: *const u16, caption: *const u16, flags: u32) -> i32;
    fn LoadImageW(inst: HINSTANCE, name: *const u16, kind: u32, cx: i32, cy: i32, load: u32) -> isize;
    fn LoadIconW(inst: HINSTANCE, name: *const u16) -> HICON;
    fn GetSystemMetrics(idx: i32) -> i32;
    fn SystemParametersInfoW(action: u32, param: u32, data: *mut core::ffi::c_void, win: u32) -> i32;
    fn MonitorFromPoint(pt: Point, flags: u32) -> isize;
    fn GetMonitorInfoW(h: isize, info: *mut core::ffi::c_void) -> i32;
    fn MessageBeep(kind: u32) -> i32;
    fn ReleaseCapture() -> i32;
    fn SetCapture(h: HWND) -> HWND;
    fn SendMessageW(h: HWND, m: u32, w: WPARAM, l: LPARAM) -> LRESULT;
    fn OpenClipboard(h: HWND) -> i32;
    fn CloseClipboard() -> i32;
    fn EmptyClipboard() -> i32;
    fn GetClipboardData(fmt: u32) -> isize;
    fn SetClipboardData(fmt: u32, mem: isize) -> isize;
    fn IsClipboardFormatAvailable(fmt: u32) -> i32;
    fn GetClipboardSequenceNumber() -> u32;
    fn RegisterClipboardFormatW(name: *const u16) -> u32;
}

#[link(name = "shell32")]
unsafe extern "system" {
    fn Shell_NotifyIconW(msg: u32, data: *mut NotifyIconDataW) -> i32;
    fn ShellExecuteW(h: HWND, op: *const u16, file: *const u16, params: *const u16, dir: *const u16, show: i32) -> isize;
    fn SHGetFolderPathW(h: HWND, csidl: i32, token: isize, flags: u32, path: *mut u16) -> i32;
    fn SHBrowseForFolderW(bi: *mut BrowseInfoW) -> *mut core::ffi::c_void;
    fn SHGetPathFromIDListW(pidl: *const core::ffi::c_void, path: *mut u16) -> i32;
}

#[link(name = "comdlg32")]
unsafe extern "system" {
    fn GetOpenFileNameW(ofn: *mut OpenFileNameW) -> i32;
    fn GetSaveFileNameW(ofn: *mut OpenFileNameW) -> i32;
    fn CommDlgExtendedError() -> u32;
}

#[link(name = "advapi32")]
unsafe extern "system" {
    fn RegOpenKeyExW(root: isize, sub: *const u16, opts: u32, access: u32, out: *mut isize) -> i32;
    fn RegQueryValueExW(key: isize, name: *const u16, reserved: *mut u32, kind: *mut u32, data: *mut u8, len: *mut u32) -> i32;
    fn RegSetValueExW(key: isize, name: *const u16, reserved: u32, kind: u32, data: *const u8, len: u32) -> i32;
    fn RegCreateKeyExW(root: isize, sub: *const u16, reserved: u32, class: *const u16, opts: u32, access: u32, sec: *mut core::ffi::c_void, out: *mut isize, disp: *mut u32) -> i32;
    fn RegDeleteValueW(key: isize, name: *const u16) -> i32;
    fn RegCloseKey(key: isize) -> i32;
}

#[link(name = "kernel32")]
unsafe extern "system" {
    fn ExpandEnvironmentStringsW(src: *const u16, dst: *mut u16, len: u32) -> u32;
    fn GlobalMemoryStatusEx(m: *mut MemoryStatusEx) -> i32;
    fn GetTickCount64() -> u64;
    fn GetSystemFirmwareTable(sig: u32, id: u32, buf: *mut u8, len: u32) -> u32;
    fn GetModuleHandleW(name: *const u16) -> HINSTANCE;
    fn CreateFileW(path: *const u16, access: u32, share: u32, sec: *mut core::ffi::c_void, disp: u32, flags: u32, tmpl: *mut core::ffi::c_void) -> isize;
    fn DeviceIoControl(h: isize, code: u32, inbuf: *mut core::ffi::c_void, inlen: u32, outbuf: *mut core::ffi::c_void, outlen: u32, ret: *mut u32, ov: *mut core::ffi::c_void) -> i32;
    fn CloseHandle(h: isize) -> i32;
    fn GlobalAlloc(flags: u32, bytes: usize) -> isize;
    fn GlobalLock(h: isize) -> *mut u8;
    fn GlobalUnlock(h: isize) -> i32;
    fn GlobalFree(h: isize) -> isize;
    fn GlobalSize(h: isize) -> usize;
}

pub const HKEY_CURRENT_USER: isize = 0x80000001u32 as i32 as isize;
pub const HKEY_LOCAL_MACHINE: isize = 0x80000002u32 as i32 as isize;
const KEY_READ: u32 = 0x20019;
const KEY_WRITE: u32 = 0x20006;

/* ------------------------------- helpers ------------------------------- */

pub fn wide(s: &str) -> Vec<u16> {
    let mut v: Vec<u16> = s.encode_utf16().collect();
    v.push(0);
    v
}

unsafe fn from_wide(p: *const u16) -> String {
    let mut len = 0usize;
    while *p.add(len) != 0 && len < 8192 {
        len += 1;
    }
    String::from_utf16_lossy(std::slice::from_raw_parts(p, len))
}

/* --------------------------------- tray -------------------------------- */

static TRAY_HWND: AtomicIsize = AtomicIsize::new(0);
/// command id the user picked from the tray menu; 0 = nothing
pub static TRAY_CMD: AtomicU32 = AtomicU32::new(0);
/// raw mouse event forwarded from the tray window proc
pub static TRAY_CLICK: AtomicU32 = AtomicU32::new(0);

unsafe extern "system" fn tray_proc(h: HWND, msg: u32, w: WPARAM, l: LPARAM) -> LRESULT {
    match msg {
        WM_TRAY => {
            let ev = (l as u32) & 0xFFFF;
            /* فقط کلیک‌های واقعی را نگه دار. پیش از این *هر* رویدادِ سینی ذخیره
               می‌شد و WM_MOUSEMOVE (0x0200) هم جزوشان بود ⇒ عبورِ سادهٔ موس روی
               آیکون، از شاخهٔ else در main.rs «کلیک چپ» فهمیده می‌شد و هاب باز
               می‌شد. حرکت/ورود/خروج و پایین‌رفتنِ دکمه نادیده گرفته می‌شوند. */
            match ev {
                0x0202 | 0x0203 | 0x0205 => {
                    TRAY_CLICK.store(ev, Ordering::SeqCst);
                    // nudge the event loop so it can react
                    PostMessageW(h, msg + 1, 0, 0);
                }
                _ => {}
            }
            0
        }
        WM_COMMAND => {
            TRAY_CMD.store((w as u32) & 0xFFFF, Ordering::SeqCst);
            PostMessageW(h, WM_TRAY + 1, 0, 0);
            0
        }
        WM_DESTROY => 0,
        _ => DefWindowProcW(h, msg, w, l),
    }
}

pub fn tray_create(tooltip: &str, icon_path: Option<&str>) -> HWND {
    unsafe {
        let cls = wide("GadgetHubTrayWnd");
        let wc = WndClassW {
            style: 0,
            lpfnWndProc: Some(tray_proc),
            cbClsExtra: 0,
            cbWndExtra: 0,
            hInstance: GetModuleHandleW(std::ptr::null()),
            hIcon: 0,
            hCursor: 0,
            hbrBackground: 0,
            lpszMenuName: std::ptr::null(),
            lpszClassName: cls.as_ptr(),
        };
        RegisterClassW(&wc);
        let h = CreateWindowExW(0, cls.as_ptr(), wide("NiHUB").as_ptr(), 0, 0, 0, 0, 0, HWND_MESSAGE, 0, GetModuleHandleW(std::ptr::null()), std::ptr::null_mut());
        if h == 0 {
            return 0;
        }
        TRAY_HWND.store(h, Ordering::SeqCst);
        let icon = match icon_path {
            Some(p) if std::path::Path::new(p).exists() => {
                let i = LoadImageW(0, wide(p).as_ptr(), IMAGE_ICON, 0, 0, LR_LOADFROMFILE | LR_DEFAULTSIZE);
                if i != 0 { i } else { LoadIconW(0, IDI_APPLICATION as *const u16) }
            }
            _ => LoadIconW(0, IDI_APPLICATION as *const u16),
        };
        let mut nid: NotifyIconDataW = std::mem::zeroed();
        nid.cbSize = std::mem::size_of::<NotifyIconDataW>() as u32;
        nid.hWnd = h;
        nid.uID = 1;
        nid.uFlags = NIF_MESSAGE | NIF_ICON | NIF_TIP;
        nid.uCallbackMessage = WM_TRAY;
        nid.hIcon = icon;
        let t: Vec<u16> = tooltip.encode_utf16().take(127).collect();
        nid.szTip[..t.len()].copy_from_slice(&t);
        // 0 = NIM_ADD؛ نتیجه را لاگ می‌کنیم چون آیکون تری ساکت شکست می‌خورد
        // (مثلاً وقتی اکسپلورر تازه بالا آمده یا آیکون در پنجرهٔ پیام‌رسان ثبت نشده)
        let ok = Shell_NotifyIconW(0, &mut nid);
        crate::rpc::rlog(&format!("tray_create ok={} hwnd=0x{:X}", ok, h));
        h
    }
}

/* ---- آیکون پنجره (نوار عنوان / Alt-Tab / تسک‌بار) ---------------------
   tao پنجره را با آیکون پیش‌فرض ویندوز می‌سازد و WM_GETICON صفر می‌ماند، پس
   نوار عنوان «آیکون پیش‌فرض» نشان می‌داد. آیکونِ قفل‌شده در خودِ exe
   (ریسورس id=1 از build.rs) را روی هر پنجره ست می‌کنیم. */
const WM_SETICON: u32 = 0x0080;
const ICON_SMALL: usize = 0;
const ICON_BIG: usize = 1;

pub fn apply_window_icon(hwnd: isize, icon_file: Option<&str>) {
    if hwnd == 0 {
        return;
    }
    unsafe {
        let inst = GetModuleHandleW(std::ptr::null());
        let mut big = LoadImageW(inst, 1 as *const u16, IMAGE_ICON, 32, 32, 0);
        let mut small = LoadImageW(inst, 1 as *const u16, IMAGE_ICON, 16, 16, 0);
        if big == 0 {
            if let Some(p) = icon_file {
                if std::path::Path::new(p).exists() {
                    let w = wide(p);
                    big = LoadImageW(0, w.as_ptr(), IMAGE_ICON, 32, 32, LR_LOADFROMFILE);
                    small = LoadImageW(0, w.as_ptr(), IMAGE_ICON, 16, 16, LR_LOADFROMFILE);
                }
            }
        }
        if big != 0 {
            SendMessageW(hwnd as HWND, WM_SETICON, ICON_BIG, big);
        }
        if small != 0 {
            SendMessageW(hwnd as HWND, WM_SETICON, ICON_SMALL, small);
        }
        crate::rpc::rlog(&format!(
            "win_icon hwnd=0x{:X} big={} small={}",
            hwnd, big, small
        ));
    }
}

/* ── کلیک روی پنجرهٔ غیرِفعال ───────────────────────────────────────────────
   ویندوز اولین کلیک روی پنجرهٔ غیرِفعال را صرف فعال‌سازی می‌کند؛ اگر پنجره فعال
   نشود همان کلیک هرگز به WebView نمی‌رسد و کاربر می‌گوید «دکمه‌های گجت کار
   نمی‌کند». با قلاب WM_MOUSEACTIVATE هم پنجره را فعال می‌کنیم و هم MA_ACTIVATE
   برمی‌گردانیم تا همان یک کلیک به صفحهٔ وب برسد. */
pub const WM_MOUSEACTIVATE: u32 = 0x0021;
pub const GWLP_WNDPROC: i32 = -4;
const MA_ACTIVATE: LRESULT = 1;

static CLICK_PROCS: std::sync::Mutex<Vec<(isize, isize)>> = std::sync::Mutex::new(Vec::new());

unsafe extern "system" fn click_wndproc(h: HWND, m: u32, w: WPARAM, l: LPARAM) -> LRESULT {
    if m == WM_MOUSEACTIVATE {
        SetForegroundWindow(h);
        return MA_ACTIVATE;
    }
    let prev = CLICK_PROCS
        .lock()
        .ok()
        .and_then(|v| v.iter().find(|(k, _)| *k == h).map(|(_, p)| *p))
        .unwrap_or(0);
    if prev != 0 {
        CallWindowProcW(prev, h, m, w, l)
    } else {
        DefWindowProcW(h, m, w, l)
    }
}

/// اولین کلیک روی پنجرهٔ غیرِفعال باید هم پنجره را فعال کند و هم به صفحه برسد.
pub fn activate_on_click(hwnd: isize) {
    if hwnd == 0 {
        return;
    }
    unsafe {
        let p: unsafe extern "system" fn(HWND, u32, WPARAM, LPARAM) -> LRESULT = click_wndproc;
        let prev = SetWindowLongPtrW(hwnd, GWLP_WNDPROC, p as usize as isize);
        if prev != 0 {
            if let Ok(mut v) = CLICK_PROCS.lock() {
                v.push((hwnd, prev));
            }
            crate::rpc::rlog(&format!("win_click_hook hwnd=0x{:X}", hwnd));
        }
    }
}

/* ------------------------------ clipboard ------------------------------ */
const CF_UNICODETEXT: u32 = 13;

/// شمارهٔ توالی کلیپ‌بورد: با هر تغییر عوض می‌شود؛ ارزان و بدون باز کردن کلیپ‌بورد.
pub fn clip_seq() -> u32 {
    unsafe { GetClipboardSequenceNumber() }
}

pub fn clip_get_text() -> String {
    unsafe {
        if OpenClipboard(0) == 0 {
            return String::new();
        }
        let mut out = String::new();
        if IsClipboardFormatAvailable(CF_UNICODETEXT) != 0 {
            let h = GetClipboardData(CF_UNICODETEXT);
            if h != 0 {
                let ptr = GlobalLock(h);
                if !ptr.is_null() {
                    let mut len = 0usize;
                    while len < 4 * 1024 * 1024 {
                        let lo = *ptr.add(len * 2) as u16;
                        let hi = *ptr.add(len * 2 + 1) as u16;
                        if lo == 0 && hi == 0 {
                            break;
                        }
                        len += 1;
                    }
                    let slice = std::slice::from_raw_parts(ptr as *const u16, len);
                    out = String::from_utf16_lossy(slice);
                    GlobalUnlock(h);
                }
            }
        }
        CloseClipboard();
        out
    }
}

pub fn clip_set_text(text: &str) -> bool {
    unsafe {
        let mut v: Vec<u16> = text.encode_utf16().collect();
        v.push(0);
        let bytes = v.len() * 2;
        if OpenClipboard(0) == 0 {
            return false;
        }
        EmptyClipboard();
        let mem = GlobalAlloc(0x0002 /*GMEM_MOVEABLE*/, bytes);
        if mem == 0 {
            CloseClipboard();
            return false;
        }
        let ptr = GlobalLock(mem);
        if ptr.is_null() {
            GlobalFree(mem);
            CloseClipboard();
            return false;
        }
        std::ptr::copy_nonoverlapping(v.as_ptr() as *const u8, ptr, bytes);
        GlobalUnlock(mem);
        let ok = SetClipboardData(CF_UNICODETEXT, mem) != 0;
        CloseClipboard();
        ok
    }
}


/* ---------------------------- clipboard: images ---------------------------
   عکس‌ها برای گجتِ کلیپ‌بورد: خواندنِ PNG یا DIB از کلیپ‌بورد (base64)، ذخیرهٔ
   PNGِ کوچک‌شده روی دیسک، و برگرداندنش روی کلیپ‌بورد. بدون crate: base64 دستی. */
const CF_DIB: u32 = 8;

fn b64enc(b: &[u8]) -> String {
    const T: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut s = String::with_capacity(b.len() / 3 * 4 + 4);
    let mut i = 0usize;
    while i + 3 <= b.len() {
        let n = ((b[i] as u32) << 16) | ((b[i + 1] as u32) << 8) | (b[i + 2] as u32);
        s.push(T[(n >> 18) as usize & 63] as char);
        s.push(T[(n >> 12) as usize & 63] as char);
        s.push(T[(n >> 6) as usize & 63] as char);
        s.push(T[n as usize & 63] as char);
        i += 3;
    }
    match b.len() - i {
        1 => {
            let n = (b[i] as u32) << 16;
            s.push(T[(n >> 18) as usize & 63] as char);
            s.push(T[(n >> 12) as usize & 63] as char);
            s.push('=');
            s.push('=');
        }
        2 => {
            let n = ((b[i] as u32) << 16) | ((b[i + 1] as u32) << 8);
            s.push(T[(n >> 18) as usize & 63] as char);
            s.push(T[(n >> 12) as usize & 63] as char);
            s.push(T[(n >> 6) as usize & 63] as char);
            s.push('=');
        }
        _ => {}
    }
    s
}

fn b64dec(s: &str) -> Option<Vec<u8>> {
    let mut out: Vec<u8> = Vec::with_capacity(s.len() / 4 * 3 + 3);
    let mut acc: u32 = 0;
    let mut bits: u32 = 0;
    for c in s.bytes() {
        let v = match c {
            b'A'..=b'Z' => c - b'A',
            b'a'..=b'z' => c - b'a' + 26,
            b'0'..=b'9' => c - b'0' + 52,
            b'+' | b'-' => 62,
            b'/' | b'_' => 63,
            b'=' | b'\n' | b'\r' | b' ' | b'\t' => continue,
            _ => return None,
        } as u32;
        acc = (acc << 6) | v;
        bits += 6;
        if bits >= 8 {
            bits -= 8;
            out.push((acc >> bits) as u8);
        }
    }
    Some(out)
}

/// پوشهٔ عکس‌های کلیپ‌بورد: هرگز روی C: — اول Z:\hermes\clip، بعد پوشهٔ خودِ برنامه.
pub fn clip_dir() -> std::path::PathBuf {
    if let Ok(d) = std::env::var("NIHUB_CLIP_DIR") {
        if !d.is_empty() {
            return std::path::PathBuf::from(d);
        }
    }
    let z = std::path::PathBuf::from("Z:\\hermes\\clip");
    if z.is_dir() || std::fs::create_dir_all(&z).is_ok() {
        return z;
    }
    let base = std::env::current_exe()
        .ok()
        .and_then(|p| p.parent().map(|q| q.to_path_buf()))
        .unwrap_or_else(|| std::path::PathBuf::from("."));
    let d = base.join("clip");
    let _ = std::fs::create_dir_all(&d);
    d
}

fn clip_safe_name(name: &str) -> String {
    name.chars()
        .filter(|c| c.is_ascii_alphanumeric() || *c == '.' || *c == '_' || *c == '-')
        .collect::<String>()
        .trim_start_matches('.')
        .to_string()
}

fn hglobal_bytes(h: isize) -> Option<Vec<u8>> {
    if h == 0 {
        return None;
    }
    unsafe {
        let sz = GlobalSize(h);
        if sz == 0 || sz > 96 * 1024 * 1024 {
            return None;
        }
        let p = GlobalLock(h);
        if p.is_null() {
            return None;
        }
        let v = std::slice::from_raw_parts(p, sz).to_vec();
        GlobalUnlock(h);
        Some(v)
    }
}

/// عکسِ روی کلیپ‌بورد. ترتیب: PNG (فرمتِ ثبت‌شده) → CF_DIBV5 → CF_DIB.
/// خروجی: (نوع، base64، عرض، ارتفاع) — برای PNG ابعاد ۰ می‌ماند و از خودِ تصویر خوانده می‌شود.
pub fn clip_image() -> Option<(String, String, u32, u32)> {
    unsafe {
        if OpenClipboard(0) == 0 {
            return None;
        }
        let mut out: Option<(String, String, u32, u32)> = None;
        let png_name = wide("PNG");
        let png_fmt = RegisterClipboardFormatW(png_name.as_ptr());
        if png_fmt != 0 && IsClipboardFormatAvailable(png_fmt) != 0 {
            if let Some(b) = hglobal_bytes(GetClipboardData(png_fmt)) {
                if b.len() > 8 && &b[0..8] == b"\x89PNG\r\n\x1a\n" {
                    out = Some(("png".to_string(), b64enc(&b), 0, 0));
                }
            }
        }
        if out.is_none() {
            for fmt in [17u32, CF_DIB] {
                if IsClipboardFormatAvailable(fmt) == 0 {
                    continue;
                }
                if let Some(b) = hglobal_bytes(GetClipboardData(fmt)) {
                    if b.len() > 40 {
                        let cw = i32::from_le_bytes([b[4], b[5], b[6], b[7]]).unsigned_abs();
                        let ch = i32::from_le_bytes([b[8], b[9], b[10], b[11]]).unsigned_abs();
                        if cw > 0 && ch > 0 && cw < 20000 && ch < 20000 {
                            out = Some(("dib".to_string(), b64enc(&b), cw, ch));
                        }
                    }
                }
                if out.is_some() {
                    break;
                }
            }
        }
        CloseClipboard();
        out
    }
}

/// نگه‌داشتنِ ۲۰۰ فایلِ تازه و سقفِ ۲۰۰ مگابایت (سه گجتِ کلیپ‌بورد × ۵۰)؛ بقیه خودکار پاک می‌شوند.
fn clip_prune() {
    let dir = clip_dir();
    let mut items: Vec<(u64, u64, std::path::PathBuf)> = Vec::new();
    if let Ok(rd) = std::fs::read_dir(&dir) {
        for e in rd.flatten() {
            let p = e.path();
            let n = p.file_name().map(|s| s.to_string_lossy().to_string()).unwrap_or_default();
            if !n.starts_with("i_") || !n.ends_with(".png") {
                continue;
            }
            if let Ok(m) = e.metadata() {
                let t = m
                    .modified()
                    .ok()
                    .and_then(|x| x.duration_since(std::time::UNIX_EPOCH).ok())
                    .map(|x| x.as_secs())
                    .unwrap_or(0);
                items.push((t, m.len(), p));
            }
        }
    }
    items.sort_by(|a, b| b.0.cmp(&a.0));
    let mut total: u64 = 0;
    for (i, (_t, sz, p)) in items.iter().enumerate() {
        total += *sz;
        if i >= 200 || total > 200 * 1024 * 1024 {
            let _ = std::fs::remove_file(p);
        }
    }
}

pub fn clip_save_png(name: &str, b64: &str) -> bool {
    let safe = clip_safe_name(name);
    if safe.is_empty() {
        return false;
    }
    let data = match b64dec(b64) {
        Some(d) => d,
        None => return false,
    };
    if data.len() < 8 || &data[0..8] != b"\x89PNG\r\n\x1a\n" || data.len() > 32 * 1024 * 1024 {
        return false;
    }
    let dir = clip_dir();
    let _ = std::fs::create_dir_all(&dir);
    if std::fs::write(dir.join(&safe), &data).is_err() {
        return false;
    }
    clip_prune();
    true
}

pub fn clip_rm_image(name: &str) -> bool {
    let safe = clip_safe_name(name);
    if safe.is_empty() || !safe.starts_with("i_") {
        return false;
    }
    std::fs::remove_file(clip_dir().join(&safe)).is_ok()
}

/// برگرداندنِ عکس روی کلیپ‌بورد: فرمتِ PNG + فایل (CF_HDROP) تا هم اپ‌های تصویری
/// و هم Explorer/Office درست بگیرند.
pub fn clip_set_image(name: &str) -> bool {
    let safe = clip_safe_name(name);
    if safe.is_empty() {
        return false;
    }
    let path = clip_dir().join(&safe);
    let data = match std::fs::read(&path) {
        Ok(d) => d,
        Err(_) => return false,
    };
    unsafe {
        if OpenClipboard(0) == 0 {
            return false;
        }
        EmptyClipboard();
        let mut ok = false;
        let png_name = wide("PNG");
        let fmt = RegisterClipboardFormatW(png_name.as_ptr());
        if fmt != 0 {
            let mem = GlobalAlloc(0x0002, data.len());
            if mem != 0 {
                let ptr = GlobalLock(mem);
                if !ptr.is_null() {
                    std::ptr::copy_nonoverlapping(data.as_ptr(), ptr, data.len());
                    GlobalUnlock(mem);
                    if SetClipboardData(fmt, mem) != 0 {
                        ok = true;
                    } else {
                        GlobalFree(mem);
                    }
                } else {
                    GlobalFree(mem);
                }
            }
        }
        /* CF_HDROP */
        let full = path.to_string_lossy().to_string();
        let mut drop: Vec<u8> = Vec::new();
        drop.extend_from_slice(&20u32.to_le_bytes()); /* pFiles */
        drop.extend_from_slice(&[0u8; 8]); /* pt */
        drop.extend_from_slice(&[0u8; 4]); /* fNC */
        drop.extend_from_slice(&1u32.to_le_bytes()); /* fWide */
        for u in full.encode_utf16() {
            drop.extend_from_slice(&u.to_le_bytes());
        }
        drop.extend_from_slice(&[0u8, 0u8, 0u8, 0u8]);
        let mem = GlobalAlloc(0x0002, drop.len());
        if mem != 0 {
            let ptr = GlobalLock(mem);
            if !ptr.is_null() {
                std::ptr::copy_nonoverlapping(drop.as_ptr(), ptr, drop.len());
                GlobalUnlock(mem);
                if SetClipboardData(15 /*CF_HDROP*/, mem) != 0 {
                    ok = true;
                } else {
                    GlobalFree(mem);
                }
            } else {
                GlobalFree(mem);
            }
        }
        CloseClipboard();
        ok
    }
}

/// (تعداد، بایت) عکس‌های ذخیره‌شده — برای نمایش در تنظیمات.
pub fn clip_stats() -> (u32, u64) {
    let dir = clip_dir();
    let mut n = 0u32;
    let mut total = 0u64;
    if let Ok(rd) = std::fs::read_dir(&dir) {
        for e in rd.flatten() {
            let p = e.path();
            let name = p.file_name().map(|s| s.to_string_lossy().to_string()).unwrap_or_default();
            if name.starts_with("i_") && name.ends_with(".png") {
                if let Ok(m) = e.metadata() {
                    n += 1;
                    total += m.len();
                }
            }
        }
    }
    (n, total)
}


/// گردکردنِ گوشه‌های پنجرهٔ ویندوز ۱۱ (DWM). روی نسخه‌های قدیمی‌تر بی‌اثر است.
pub fn round_corners(hwnd: isize) {
    if hwnd == 0 {
        return;
    }
    #[link(name = "dwmapi")]
    unsafe extern "system" {
        fn DwmSetWindowAttribute(hwnd: isize, attr: u32, value: *const core::ffi::c_void, size: u32) -> i32;
    }
    const DWMWA_WINDOW_CORNER_PREFERENCE: u32 = 33;
    const DWMWCP_ROUND: i32 = 2;
    unsafe {
        let v: i32 = DWMWCP_ROUND;
        let _ = DwmSetWindowAttribute(
            hwnd,
            DWMWA_WINDOW_CORNER_PREFERENCE,
            &v as *const i32 as *const core::ffi::c_void,
            4,
        );
    }
}

pub fn tray_tooltip(tooltip: &str) {
    let h = TRAY_HWND.load(Ordering::SeqCst);
    if h == 0 {
        return;
    }
    unsafe {
        let mut nid: NotifyIconDataW = std::mem::zeroed();
        nid.cbSize = std::mem::size_of::<NotifyIconDataW>() as u32;
        nid.hWnd = h;
        nid.uID = 1;
        nid.uFlags = NIF_TIP;
        let t: Vec<u16> = tooltip.encode_utf16().take(127).collect();
        nid.szTip[..t.len()].copy_from_slice(&t);
        Shell_NotifyIconW(1, &mut nid); // NIM_MODIFY
    }
}

pub fn tray_remove() {
    let h = TRAY_HWND.load(Ordering::SeqCst);
    if h == 0 {
        return;
    }
    unsafe {
        let mut nid: NotifyIconDataW = std::mem::zeroed();
        nid.cbSize = std::mem::size_of::<NotifyIconDataW>() as u32;
        nid.hWnd = h;
        nid.uID = 1;
        Shell_NotifyIconW(2, &mut nid); // NIM_DELETE
        DestroyWindow(h);
    }
    TRAY_HWND.store(0, Ordering::SeqCst);
}

pub fn tray_balloon(title: &str, text: &str) {
    let h = TRAY_HWND.load(Ordering::SeqCst);
    if h == 0 {
        return;
    }
    unsafe {
        let mut nid: NotifyIconDataW = std::mem::zeroed();
        nid.cbSize = std::mem::size_of::<NotifyIconDataW>() as u32;
        nid.hWnd = h;
        nid.uID = 1;
        nid.uFlags = NIF_INFO;
        let t: Vec<u16> = text.encode_utf16().take(255).collect();
        nid.szInfo[..t.len()].copy_from_slice(&t);
        let ti: Vec<u16> = title.encode_utf16().take(63).collect();
        nid.szInfoTitle[..ti.len()].copy_from_slice(&ti);
        Shell_NotifyIconW(1, &mut nid);
    }
}

/// Show the tray context menu; returns the chosen command id (0 = dismissed).
pub fn tray_menu(items: &[(u32, &str)]) -> u32 {
    let h = TRAY_HWND.load(Ordering::SeqCst);
    unsafe {
        let m = CreatePopupMenu();
        if m == 0 {
            return 0;
        }
        for (id, label) in items {
            if label.is_empty() {
                AppendMenuW(m, MF_SEPARATOR, 0, std::ptr::null());
            } else {
                AppendMenuW(m, MF_STRING, *id as usize, wide(label).as_ptr());
            }
        }
        let mut p = Point { x: 0, y: 0 };
        GetCursorPos(&mut p);
        if h != 0 {
            SetForegroundWindow(h);
        }
        let cmd = TrackPopupMenu(m, TPM_RETURNCMD | TPM_RIGHTBUTTON, p.x, p.y, 0, h, std::ptr::null());
        DestroyMenu(m);
        PostMessageW(h, 0x0000, 0, 0); // WM_NULL: makes the menu dismiss reliably
        cmd as u32
    }
}

/// آیا آیکن سینی ساخته شده است؟
pub fn tray_exists() -> bool {
    TRAY_HWND.load(Ordering::SeqCst) != 0
}

/// شروع درگ پنجرهٔ بدون قاب با گرفتن کپشن Win32.
/// به‌جای جابه‌جایی دستی موقعیت (که با پنجرهٔ شفاف و WebView می‌لرزد و
/// عقب می‌ماند) اینجا کنترل درگ به خود ویندوز سپرده می‌شود؛ نتیجه: حرکت
/// کاملاً نرم و بدون تأخیر، چون حلقهٔ پیام ویندوز حرکت را می‌کشد.
pub fn start_drag(h: HWND) {
    if h == 0 {
        return;
    }
    unsafe {
        ReleaseCapture();
        SendMessageW(h, WM_NCLBUTTONDOWN, HTCAPTION as WPARAM, 0);
    }
}

/// شروع تغییر اندازهٔ پنجرهٔ بدون قاب. همان مکانیزم درگ، ولی با کد
/// HTLEFT/HTBOTTOMRIGHT و… تا ویندوز خودش resize را بکشد.
/// لازم است چون WebView2 پنجرهٔ فرزند است و WM_NCHITTEST لبه‌ها را به
/// پنجرهٔ میزبان نمی‌رساند؛ ناحیهٔ تغییر اندازه باید از داخل صفحه اعلام شود.
pub fn start_resize(h: HWND, dir: &str) {
    if h == 0 {
        return;
    }
    let ht: isize = match dir {
        "e" => 11,  // HT_RIGHT
        "w" => 10,  // HT_LEFT
        "n" => 12,  // HT_TOP
        "s" => 15,  // HT_BOTTOM
        "ne" => 13, // HT_TOPRIGHT
        "nw" => 14, // HT_TOPLEFT
        "sw" => 16, // HT_BOTTOMLEFT
        _ => 17,    // HT_BOTTOMRIGHT
    };
    unsafe {
        ReleaseCapture();
        SendMessageW(h, WM_NCLBUTTONDOWN, ht as WPARAM, 0);
    }
}

/* ------------------------------- dialogs ------------------------------- */

/// مرزهای رشد برای یک گجت، با احتساب پنجره‌های پروسه‌های دیگر (گجت‌های
/// `exe` مثل تقویم شمسی): (نزدیک‌ترین مانع در راست، نزدیک‌ترین مانع در پایین).
/// پنجره‌های تمام‌صفحه (Progman، لایهٔ کرسر، نوار وظیفه) نادیده گرفته
/// می‌شوند وگرنه هر رشد را صفر می‌کردند.
pub fn foreign_limits(
    x: i32,
    y: i32,
    w: i32,
    h: i32,
    skip_pid: u32,
    allowed_pids: &[u32],
) -> (i32, i32) {
    use crate::embed::ffi;
    struct Ctx {
        me: (i32, i32, i32, i32),
        pid: u32,
        max_r: i32,
        max_b: i32,
        pids: Vec<u32>,
    }
    unsafe extern "system" fn cb(win: HWND, l: LPARAM) -> i32 {
        let c = &mut *(l as *mut Ctx);
        if ffi::IsWindowVisible(win) == 0 || ffi::IsWindow(win) == 0 || ffi::IsIconic(win) != 0 {
            return 1;
        }
        let mut pid: u32 = 0;
        ffi::GetWindowThreadProcessId(win, &mut pid);
        if pid == c.pid {
            return 1;
        }
        /* مرز فقط از پنجره‌های «هم‌اندازهٔ گجت» ساخته می‌شود: هم گجت‌های exe
           خودمان و هم گجت‌های بومی که کاربر بیرون از hub اجرا کرده
           (Shamsi Widget، 8GadgetPack). شرط اندازه لازم است، وگرنه پنجرهٔ
           بزرگ یک اپ معمولی هر رشدی را صفر می‌کرد. */
        let cls_ok = c.pids.contains(&pid);
        let cls = {
            let mut b = [0u16; 64];
            ffi::GetClassNameW(win, b.as_mut_ptr(), 64);
            String::from_utf16_lossy(&b)
        };
        for bad in [
            "IME", "MSCTFIME", "Thread Event", "NVOpenGL", "tooltips_class", "Ghost",
            "Progman", "WorkerW", "Shell_TrayWnd", "Shell_Secondary", "Overlay",
            "ApplicationFrame", "CoreWindow", "Windows.UI",
        ] {
            if cls.contains(bad) {
                return 1;
            }
        }
        let mut r = ffi::Rect4 { left: 0, top: 0, right: 0, bottom: 0 };
        if ffi::GetWindowRect(win, &mut r) == 0 {
            return 1;
        }
        let (rw, rh) = (r.right - r.left, r.bottom - r.top);
        if rw < 40 || rh < 40 {
            return 1;
        }
        if !cls_ok && (rw > 720 || rh > 720) {
            return 1;
        }
        /* تمام‌صفحه نیست */
        if rw > 1500 && rh > 900 {
            return 1;
        }
        let (mx, my, mw, mh) = c.me;
        /* هم‌پوشانی افقی/عمودی با گجت، با کمی حاشیه */
        let hov = (mx + mw).min(r.right) - mx.max(r.left);
        let vov = (my + mh).min(r.bottom) - my.max(r.top);
        if vov > -8 && r.left > mx + 40 && r.left < c.max_r {
            c.max_r = r.left;
        }
        if hov > -8 && r.top > my + 40 && r.top < c.max_b {
            c.max_b = r.top;
        }
        1
    }
    let (wl, wt, ww, wh) = work_area_at(x + 20, y + 20);
    let mut c = Ctx {
        me: (x, y, w, h),
        pid: skip_pid,
        max_r: wl + ww,
        max_b: wt + wh,
        pids: allowed_pids.to_vec(),
    };
    unsafe {
        ffi::EnumWindows(Some(cb), &mut c as *mut Ctx as LPARAM);
    }
    (c.max_r, c.max_b)
}

/// مستطیل پنجره‌های نمایان که عنوانشان در فهرست داده‌شده است.
/// برای مرز گجت‌های exe (تقویم شمسی) که زیر پروسهٔ خودمان نیستند ولی
/// باید رشد را محدود کنند. تطبیق با عنوان، نه pid: دسکتاپ کاربر پنجره‌های
/// بی‌ربط هم‌اندازه دارد (Clipboarder) که نباید مرز بسازند.
pub fn rects_by_title(names: &[String]) -> Vec<(i32, i32, i32, i32)> {
    hwnds_by_title(names)
        .into_iter()
        .map(|(_, x, y, w, h)| (x, y, w, h))
        .collect()
}

/// مثل `rects_by_title` ولی hwnd را هم برمی‌گرداند تا بتوان پنجرهٔ exe را
/// جابه‌جا کرد (هُل‌دادن همسایه هنگام بزرگ‌کردن گجت).
pub fn hwnds_by_title(names: &[String]) -> Vec<(isize, i32, i32, i32, i32)> {
    use crate::embed::ffi;
    struct Ctx2<'a> {
        names: &'a [String],
        out: Vec<(isize, i32, i32, i32, i32)>,
    }
    unsafe extern "system" fn cb2(win: HWND, l: LPARAM) -> i32 {
        let c = &mut *(l as *mut Ctx2);
        if ffi::IsWindowVisible(win) == 0 || ffi::IsIconic(win) != 0 {
            return 1;
        }
        let mut wb = [0u16; 512];
        let n = ffi::GetWindowTextW(win, wb.as_mut_ptr(), 512);
        if n <= 0 {
            return 1;
        }
        let t = String::from_utf16_lossy(&wb[..n as usize]);
        /* تطبیق سخاوتمندانه: «Shamsi Widget» باید با «shamsi widget» و هم
           با «shamsi_widget» بخورد. */
        let tl = t.to_lowercase().replace('_', " ").replace('-', " ");
        let ok = c.names.iter().any(|x| {
            let xl = x.to_lowercase().replace('_', " ").replace('-', " ");
            xl == tl || tl.contains(&xl) || xl.contains(&tl)
        });
        if !ok {
            return 1;
        }
        let mut r = ffi::Rect4 { left: 0, top: 0, right: 0, bottom: 0 };
        if ffi::GetWindowRect(win, &mut r) == 0 {
            return 1;
        }
        let (rw, rh) = (r.right - r.left, r.bottom - r.top);
        if rw < 40 || rh < 40 || (rw > 900 && rh > 900) {
            return 1;
        }
        c.out.push((win, r.left, r.top, rw, rh));
        1
    }
    let mut c = Ctx2 { names, out: Vec::new() };
    unsafe {
        ffi::EnumWindows(Some(cb2), &mut c as *mut Ctx2 as LPARAM);
    }
    c.out
}

/// مستطیل فیزیکی یک پنجرهٔ مشخص (برای همسایه‌های exe که hwndشان را داریم).
pub fn rect_of(h: isize) -> Option<(i32, i32, i32, i32)> {
    use crate::embed::ffi;
    if h == 0 || unsafe { ffi::IsWindow(h) } == 0 || unsafe { ffi::IsWindowVisible(h) } == 0 {
        return None;
    }
    let mut r = ffi::Rect4 { left: 0, top: 0, right: 0, bottom: 0 };
    if unsafe { ffi::GetWindowRect(h, &mut r) } == 0 {
        return None;
    }
    let (w, hh) = (r.right - r.left, r.bottom - r.top);
    if w < 20 || hh < 20 {
        return None;
    }
    Some((r.left, r.top, w, hh))
}

pub fn message_box(text: &str, caption: &str, flags: u32) -> i32 {
    unsafe {
        let f = if flags == 0 { MB_OK | MB_ICONINFORMATION } else { flags };
        MessageBoxW(0, wide(text).as_ptr(), wide(caption).as_ptr(), f)
    }
}

pub fn beep() {
    unsafe { MessageBeep(0xFFFFFFFF) };
}

fn build_filter(spec: &str) -> Vec<u16> {
    // "Label|*.ext;*.ext2|Other|*.*" -> double-NUL terminated pairs
    if spec.is_empty() {
        return vec![0, 0];
    }
    let mut out: Vec<u16> = Vec::new();
    for part in spec.split('|') {
        if part.is_empty() {
            continue;
        }
        out.extend(part.encode_utf16());
        out.push(0);
    }
    out.extend([b'*' as u16, b'.' as u16, b'*' as u16, 0]);
    out.push(0);
    out
}

pub fn open_file_dialog(title: &str, filter: &str, multi: bool) -> Option<String> {
    unsafe {
        let f = build_filter(filter);
        let mut buf = vec![0u16; 4096];
        let mut ofn: OpenFileNameW = std::mem::zeroed();
        ofn.lStructSize = std::mem::size_of::<OpenFileNameW>() as u32;
        ofn.lpstrFilter = f.as_ptr();
        ofn.nFilterIndex = 1;
        ofn.lpstrFile = buf.as_mut_ptr();
        ofn.nMaxFile = buf.len() as u32;
        let t_w = wide(title);
        ofn.lpstrTitle = t_w.as_ptr();
        ofn.Flags = 0x00000008 | 0x00001000 | 0x00080000; // PATHMUSTEXIST | FILEMUSTEXIST | (multi?ALLOWMULTISELECT:0)
        if multi {
            ofn.Flags |= 0x00000200;
        }
        if GetOpenFileNameW(&mut ofn) == 0 {
            let _ = CommDlgExtendedError();
            return None;
        }
        Some(from_wide(buf.as_ptr()))
    }
}

pub fn save_file_dialog(title: &str, filter: &str, default_name: &str) -> Option<String> {
    unsafe {
        let f = build_filter(filter);
        let mut buf = vec![0u16; 4096];
        let dn: Vec<u16> = default_name.encode_utf16().collect();
        buf[..dn.len()].copy_from_slice(&dn);
        let mut ofn: OpenFileNameW = std::mem::zeroed();
        ofn.lStructSize = std::mem::size_of::<OpenFileNameW>() as u32;
        /* صاحبِ دیالوگ = پنجرهٔ پیش‌زمینه (گجتِ always-on-top که دکمه‌اش
           کلیک شده). با hwndOwner=0 دیالوگ زیرِ گجتِ topmost می‌افتاد و
           کاربر فکر می‌کرد دکمه کار نکرد. */
        ofn.hwndOwner = foreground_hwnd();
        ofn.lpstrFilter = f.as_ptr();
        ofn.nFilterIndex = 1;
        ofn.lpstrFile = buf.as_mut_ptr();
        ofn.nMaxFile = buf.len() as u32;
        let t_w = wide(title);
        ofn.lpstrTitle = t_w.as_ptr();
        ofn.Flags = 0x00000002 | 0x00000004; // OVERWRITEPROMPT | HIDEREADONLY
        if GetSaveFileNameW(&mut ofn) == 0 {
            return None;
        }
        Some(from_wide(buf.as_ptr()))
    }
}

pub fn pick_folder() -> Option<String> {
    unsafe {
        let title = wide("Select a gadget folder");
        let mut bi = BrowseInfoW {
            hwndOwner: 0,
            pidlRoot: std::ptr::null_mut(),
            pszDisplayName: std::ptr::null_mut(),
            lpszTitle: title.as_ptr(),
            ulFlags: 0x00000001 | 0x00000040, // RETURNONLYFSDIRS | NEWDIALOGSTYLE
            lpfn: 0,
            lParam: 0,
            iImage: 0,
        };
        let pidl = SHBrowseForFolderW(&mut bi);
        if pidl.is_null() {
            return None;
        }
        let mut out = vec![0u16; 1024];
        let ok = SHGetPathFromIDListW(pidl, out.as_mut_ptr());
        if ok == 0 {
            return None;
        }
        Some(from_wide(out.as_ptr()))
    }
}

/* -------------------------------- shell -------------------------------- */

/// آیا هایبرنیت روی این سیستم فعال است؟ `powercfg /a` (فقط خواندنی؛ هرگز چیزی
/// را روشن/خاموش نمی‌کند). روی سیستم‌هایی که hiberfil.sys ندارند «Hibernation
/// has not been enabled» می‌آید و `shutdown -h` بی‌صدا شکست می‌خورد — همان
/// «کلیک می‌کنم کار نمی‌کند» گجت AutoShutdown.
pub fn hibernate_available() -> bool {
    /* یک‌بار در عمر هر پروسه پرسیده می‌شود و همان می‌ماند: هیچ چکِ دوره‌ای،
       هیچ پروسهٔ اضافه. اگر کاربر در Power Options هایبرنیت را عوض کند،
       با ری‌استارتِ NiHUB تازه خوانده می‌شود. */
    use std::sync::OnceLock;
    static AV: OnceLock<bool> = OnceLock::new();
    *AV.get_or_init(|| {
        let out = std::process::Command::new("powercfg").arg("/a").output();
        match out {
            Ok(o) => {
                let mut t = String::from_utf8_lossy(&o.stdout).to_lowercase();
                if t.is_empty() {
                    t = String::from_utf8_lossy(&o.stderr).to_lowercase();
                }
                !(t.contains("hibernation has not been enabled")
                    || t.contains("hibernate\r\n\tnot"))
            }
            Err(_) => false,
        }
    })
}

/// خاموش‌کردنِ نمایشگر (مثل کلیدِ پاورِ مانیتور): با هر حرکت ماوس/کلید روشن
/// می‌شود. همان کاری که گجت‌های سایدبار با nircmd می‌کردند، اما بدونِ پروسهٔ
/// جدا: پیامِ WM_SYSCOMMAND/SC_MONITORPOWER به همهٔ پنجره‌ها فرستاده می‌شود.
pub fn display_off() {
    #[link(name = "user32")]
    unsafe extern "system" {
        fn SendMessageTimeoutW(
            hwnd: isize,
            msg: u32,
            wparam: usize,
            lparam: isize,
            flags: u32,
            timeout: u32,
            out: *mut usize,
        ) -> isize;
    }
    const WM_SYSCOMMAND: u32 = 0x0112;
    const SC_MONITORPOWER: usize = 0xF170;
    const HWND_BROADCAST: isize = 0xFFFF;
    const SMTO_ABORTIFHUNG: u32 = 0x0002;
    unsafe {
        let mut out: usize = 0;
        let _ = SendMessageTimeoutW(
            HWND_BROADCAST,
            WM_SYSCOMMAND,
            SC_MONITORPOWER,
            2, /* 2 = خاموش */
            SMTO_ABORTIFHUNG,
            1000,
            &mut out,
        );
    }
}

pub fn shell_open(path: &str, explore: bool) {
    unsafe {
        let op = wide(if explore { "explore" } else { "open" });
        let file = wide(path);
        ShellExecuteW(0, op.as_ptr(), file.as_ptr(), std::ptr::null(), std::ptr::null(), 1);
    }
}

const CREATE_NO_WINDOW: u32 = 0x08000000;

/// Run a command string through cmd.exe. Returns (exit_code, pid).
/// تقسیم سادهٔ خط فرمان به برنامه + بقیهٔ آرگومان‌ها (با احترام به کوتیشن).
fn split_cmdline(s: &str) -> (String, String) {
    let s = s.trim();
    if let Some(rest) = s.strip_prefix('"') {
        if let Some(i) = rest.find('"') {
            return (rest[..i].to_string(), rest[i + 1..].trim().to_string());
        }
        return (rest.trim_end_matches('"').to_string(), String::new());
    }
    match s.find(char::is_whitespace) {
        Some(i) => (s[..i].to_string(), s[i..].trim().to_string()),
        None => (s.to_string(), String::new()),
    }
}

/// آیا این فرمان به شِل نیاز دارد؟ (ریدایرکت/لوله/متغیر یا دستور داخلی cmd)
fn needs_shell(cmd: &str) -> bool {
    if cmd.contains('>') || cmd.contains('<') || cmd.contains('|') || cmd.contains('&') || cmd.contains('^') {
        return true;
    }
    let first = split_cmdline(cmd).0.to_ascii_lowercase();
    let first = first.trim_end_matches(".exe");
    matches!(
        first,
        "start" | "copy" | "move" | "del" | "erase" | "mkdir" | "md" | "rd" | "rmdir"
            | "cd" | "chdir" | "call" | "echo" | "set" | "setx" | "reg" | "type" | "dir"
            | "taskkill" | "cls" | "timeout" | "assoc" | "ftype" | "ver" | "vol"
    )
}

pub fn shell_run(cmd: &str, wait: bool) -> (i32, u32) {
    /* ── چرا دیگر کورکورانه cmd /C نمی‌زنیم ───────────────────────────────
       `Command::arg` رشته را به سبک MSVC کوتیشن‌گذاری می‌کند؛ برای یک خطِ
       فرمانِ شاملِ «» نتیجه `\"` می‌شود که cmd.exe نمی‌فهمد:
         rpc shell.run = `"C:\...\my prog.bat" arg1` → cmd → «The system
         cannot find the path» (code 9009) یا مسیرِ خراب → هیچ اتفاقی
       نمی‌افتد («Monitor Off کلیک می‌کنم کار نمی‌کند»).
       حالا اگر فرمان شِل‌خواه نباشد، برنامه مستقیم اجرا می‌شود (بدون شِل،
       با پشتیبانی کامل از فاصله در مسیر) و فقط برای ریدایرکت/لوله/دستور
       داخلی، cmd با آرگومانِ خام صدا زده می‌شود. */
    let mut c = if needs_shell(cmd) {
        let mut c = std::process::Command::new("cmd.exe");
        c.arg("/C").raw_arg(cmd);
        c
    } else {
        let (prog, rest) = split_cmdline(cmd);
        let mut c = std::process::Command::new(prog);
        if !rest.is_empty() {
            c.raw_arg(rest);
        }
        c
    };
    c.creation_flags(CREATE_NO_WINDOW);
    match c.spawn() {
        Ok(mut child) => {
            let pid = child.id();
            if wait {
                match child.wait() {
                    Ok(st) => (st.code().unwrap_or(0), pid),
                    Err(_) => (-1, pid),
                }
            } else {
                (0, pid)
            }
        }
        Err(_) => (-1, 0),
    }
}

pub fn shell_capture(cmd: &str) -> (String, String, i32) {
    let out = std::process::Command::new("cmd.exe")
        .arg("/C")
        .arg(cmd)
        .creation_flags(CREATE_NO_WINDOW)
        .output();
    match out {
        Ok(o) => (
            String::from_utf8_lossy(&o.stdout).to_string(),
            String::from_utf8_lossy(&o.stderr).to_string(),
            o.status.code().unwrap_or(0),
        ),
        Err(e) => (String::new(), e.to_string(), -1),
    }
}

/* ------------------------------ environment ---------------------------- */

pub fn expand_env(s: &str) -> String {
    unsafe {
        let src = wide(s);
        let mut dst = vec![0u16; 8192];
        let n = ExpandEnvironmentStringsW(src.as_ptr(), dst.as_mut_ptr(), dst.len() as u32);
        if n == 0 || n as usize > dst.len() {
            return s.to_string();
        }
        from_wide(dst.as_ptr())
    }
}

pub fn special_folder(csidl: i32) -> String {
    unsafe {
        let mut buf = vec![0u16; 1024];
        if SHGetFolderPathW(0, csidl, 0, 0, buf.as_mut_ptr()) == 0 {
            from_wide(buf.as_ptr())
        } else {
            String::new()
        }
    }
}

pub fn special_folder_name(name: &str) -> String {
    // WScript.Shell.SpecialFolders index: 0 Desktop, 1 Programs, 2 Favorites,
    // 3 Startup, 4 Recent, 5 SendTo, 6 Templates, 7 MyDocuments, 8 Fonts
    let idx: i32 = match name {
        "Desktop" => 0,
        "Programs" => 2,
        "Favorites" => 6,
        "Startup" => 7,
        "Recent" => 8,
        "SendTo" => 9,
        "MyDocuments" | "Personal" => 5,
        "Fonts" => 20,
        "AppData" | "ApplicationData" => 26,
        "LocalAppData" => 28,
        "Temp" | "Templates" => 21,
        _ => -1,
    };
    if idx < 0 {
        return String::new();
    }
    special_folder(idx)
}

/* ------------------------------ registry ------------------------------- */

fn split_root(path: &str) -> (isize, String) {
    let lower = path.to_ascii_lowercase();
    for (pfx, root) in [
        (r"hkey_current_user\", HKEY_CURRENT_USER),
        (r"hkcu\", HKEY_CURRENT_USER),
        (r"hkey_local_machine\", HKEY_LOCAL_MACHINE),
        (r"hklm\", HKEY_LOCAL_MACHINE),
        ("computer\\", HKEY_CURRENT_USER),
    ] {
        if lower.starts_with(pfx) {
            return (root, path[pfx.len()..].to_string());
        }
    }
    (HKEY_CURRENT_USER, path.to_string())
}

fn split_last(path: &str) -> (String, String) {
    match path.rfind('\\') {
        Some(i) => (path[..i].to_string(), path[i + 1..].to_string()),
        None => (String::new(), path.to_string()),
    }
}

pub fn reg_read(full: &str) -> Option<String> {
    let (root, p) = split_root(full);
    let (key, value) = split_last(&p);
    if key.is_empty() {
        return None;
    }
    unsafe {
        let mut hk: isize = 0;
        if RegOpenKeyExW(root, wide(&key).as_ptr(), 0, KEY_READ, &mut hk) != 0 {
            return None;
        }
        let v_w = wide(&value);
        let vname = if value.is_empty() { std::ptr::null() } else { v_w.as_ptr() };
        let mut kind: u32 = 0;
        let mut len: u32 = 0;
        let mut out: Option<String> = None;
        if RegQueryValueExW(hk, vname, std::ptr::null_mut(), &mut kind, std::ptr::null_mut(), &mut len) == 0 && len > 0 {
            let mut data = vec![0u8; len as usize + 4];
            if RegQueryValueExW(hk, vname, std::ptr::null_mut(), &mut kind, data.as_mut_ptr(), &mut len) == 0 {
                match kind {
                    1 | 2 => { // REG_SZ / REG_EXPAND_SZ
                        let u16s: Vec<u16> = data[..len as usize].chunks_exact(2).map(|c| u16::from_le_bytes([c[0], c[1]])).collect();
                        let s = String::from_utf16_lossy(&u16s).trim_end_matches('\0').to_string();
                        out = Some(if kind == 2 { expand_env(&s) } else { s });
                    }
                    4 => { // REG_DWORD
                        let n = u32::from_le_bytes([data[0], data[1], data[2], data[3]]);
                        out = Some(n.to_string());
                    }
                    _ => {
                        let s = String::from_utf8_lossy(&data[..len as usize]).to_string();
                        out = Some(s.trim_end_matches('\0').to_string());
                    }
                }
            }
        }
        RegCloseKey(hk);
        out
    }
}

pub fn reg_write(full: &str, value: &str) {
    let (root, p) = split_root(full);
    let (key, name) = split_last(&p);
    if key.is_empty() {
        return;
    }
    unsafe {
        let mut hk: isize = 0;
        let mut disp: u32 = 0;
        if RegCreateKeyExW(root, wide(&key).as_ptr(), 0, std::ptr::null(), 0, KEY_WRITE, std::ptr::null_mut(), &mut hk, &mut disp) != 0 {
            return;
        }
        let data: Vec<u16> = value.encode_utf16().chain(std::iter::once(0)).collect();
        let bytes = std::slice::from_raw_parts(data.as_ptr() as *const u8, data.len() * 2);
        RegSetValueExW(hk, wide(&name).as_ptr(), 0, 1, bytes.as_ptr(), bytes.len() as u32);
        RegCloseKey(hk);
    }
}

pub fn reg_delete(full: &str) {
    let (root, p) = split_root(full);
    let (key, name) = split_last(&p);
    unsafe {
        let mut hk: isize = 0;
        if RegOpenKeyExW(root, wide(&key).as_ptr(), 0, KEY_WRITE, &mut hk) == 0 {
            RegDeleteValueW(hk, wide(&name).as_ptr());
            RegCloseKey(hk);
        }
    }
}

pub fn set_autostart(name: &str, exe: &str, on: bool) {
    let key = r"Software\Microsoft\Windows\CurrentVersion\Run";
    if on {
        reg_write(&format!("{}\\{}", key, name), &format!("\"{}\"", exe));
    } else {
        reg_delete(&format!("{}\\{}", key, name));
    }
}

/* ------------------------------- machine ------------------------------- */

pub fn total_memory() -> u64 {
    unsafe {
        let mut m: MemoryStatusEx = std::mem::zeroed();
        m.dwLength = std::mem::size_of::<MemoryStatusEx>() as u32;
        if GlobalMemoryStatusEx(&mut m) != 0 {
            m.ullTotalPhys
        } else {
            0
        }
    }
}

pub fn os_version() -> String {
    let name = reg_read(r"HKLM\SOFTWARE\Microsoft\Windows NT\CurrentVersion\ProductName").unwrap_or_else(|| "Windows".into());
    let build = reg_read(r"HKLM\SOFTWARE\Microsoft\Windows NT\CurrentVersion\CurrentBuild").unwrap_or_default();
    let arch = std::env::var("PROCESSOR_ARCHITECTURE").unwrap_or_default();
    format!("{} ({} {})", name, build, arch)
}

/// Everything the All_CPU_Meter flyout asks Win32_* for, read once from the
/// registry / kernel instead of being guessed. The flyout prints the literal
/// string "undefined" for every property the WMI shim leaves out, so each of
/// these fields has to carry a real value or be omitted deliberately.
#[derive(Clone, Default)]
pub struct SysInfo {
    pub os_name: String,
    pub os_version: String,
    pub os_build: String,
    pub os_arch: String,
    pub os_serial: String,
    pub os_install: String,
    pub os_boot: String,
    pub csd: String,
    pub cpu_name: String,
    pub cpu_vendor: String,
    pub cpu_id: String,
    pub cpu_caption: String,
    pub cpu_cores: u32,
    pub cpu_logical: u32,
    pub cpu_mhz: u32,
    pub cpu_ext: u32,
    pub cpu_l2: u32,
    pub cpu_l3: u32,
    pub cpu_voltage: String,
    pub board_vendor: String,
    pub board_product: String,
    pub board_version: String,
    pub board_serial: String,
    pub bios_vendor: String,
    pub bios_serial: String,
    pub bios_version: String,
    pub bios_date: String,
    pub sys_vendor: String,
    pub sys_product: String,
    pub sys_version: String,
    pub sys_type: String,
    pub host: String,
    pub user: String,
    pub processes: u32,
}

/// Boot time as WMI reports it (`YYYYMMDDHHMMSS.ffffff+zzz`), derived from
/// GetTickCount64 so it needs no extra API surface.
fn boot_stamp() -> String {
    unsafe {
        let up = GetTickCount64();
        let now = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map(|d| d.as_secs())
            .unwrap_or(0);
        let boot = now.saturating_sub(up / 1000);
        // days since epoch -> civil date (Howard Hinnant's algorithm)
        let z = (boot / 86400) as i64 + 719_468;
        let era = if z >= 0 { z } else { z - 146_096 } / 146_097;
        let doe = (z - era * 146_097) as u64;
        let yoe = (doe - doe / 1460 + doe / 36524 - doe / 146_096) / 365;
        let y = yoe as i64 + era * 400;
        let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
        let mp = (5 * doy + 2) / 153;
        let d = doy - (153 * mp + 2) / 5 + 1;
        let m = if mp < 10 { mp + 3 } else { mp - 9 };
        let yy = if m <= 2 { y + 1 } else { y };
        let secs = boot % 86400;
        format!(
            "{:04}{:02}{:02}{:02}{:02}{:02}.000000+210",
            yy, m, d, secs / 3600, (secs / 60) % 60, secs % 60
        )
    }
}

/// REG_DWORD holding a unix time -> WMI-ish stamp.
fn unix_stamp(v: u32) -> String {
    let t = v as u64;
    let z = (t / 86400) as i64 + 719_468;
    let era = if z >= 0 { z } else { z - 146_096 } / 146_097;
    let doe = (z - era * 146_097) as u64;
    let yoe = (doe - doe / 1460 + doe / 36524 - doe / 146_096) / 365;
    let y = yoe as i64 + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    let yy = if m <= 2 { y + 1 } else { y };
    let secs = t % 86400;
    format!("{:04}{:02}{:02}{:02}{:02}{:02}.000000+210", yy, m, d, secs / 3600, (secs / 60) % 60, secs % 60)
}

/// Per-core cache sizes live in the CPU's own CPUID leaves; the Sidebar read
/// them through WMI. L2/L3 are reported per core (not total), which is what
/// Win32_Processor does too.
fn cpu_cache() -> (u32, u32) {
    use std::arch::x86_64::{__cpuid, __cpuid_count};
    unsafe {
        let max = __cpuid(0).eax;
        if max < 4 {
            return (0, 0);
        }
        let mut l2 = 0u32;
        let mut l3 = 0u32;
        let mut i = 0u32;
        loop {
            let r = __cpuid_count(4, i);
            /* EAX[4:0] = cache type (0 = empty -> no more sub-leaves),
               EAX[7:5] = cache level. Sub-leaf index has to go in ECX, which
               plain __cpuid() zeroes - that is why every level read back 0. */
            let ctype = r.eax & 0x1f;
            if ctype == 0 {
                break;
            }
            let level = (r.eax >> 5) & 0x7;
            let ways = ((r.ebx >> 22) & 0x3ff) + 1;
            let parts = ((r.ebx >> 12) & 0x3ff) + 1;
            let line = (r.ebx & 0xfff) + 1;
            let sets = (r.ecx as u64) + 1;
            let bytes = (ways as u64) * (parts as u64) * (line as u64) * sets;
            let kb = (bytes / 1024) as u32;
            match level {
                2 => l2 = l2.max(kb),
                3 => l3 = l3.max(kb),
                _ => {}
            }
            i += 1;
            if i > 16 {
                break;
            }
        }
        /* Win32_Processor reports the *total* L2 across physical cores (this
           i7-4820K: 4 x 256 kB = 1024), while the CPUID leaf above gives the
           size of one core's cache. Scale it so the flyout matches WMI. */
        let phys = physical_cores();
        if l2 > 0 && phys > 1 {
            l2 = l2.saturating_mul(phys);
        }
        (l2, l3)
    }
}

/// Logical processor count from the same topology leaves.
fn logical_cores() -> u32 {
    use std::arch::x86_64::{__cpuid, __cpuid_count};
    unsafe {
        let max = __cpuid(0).eax;
        let leaf = if max >= 0x1f {
            0x1f
        } else if max >= 0xb {
            0xb
        } else {
            return std::thread::available_parallelism()
                .map(|n| n.get() as u32)
                .unwrap_or(1);
        };
        /* level type 0 = SMT, 1 = core; the core level's EBX = threads. */
        let t = __cpuid_count(leaf, 1);
        let n = t.ebx & 0xffff;
        if n > 0 {
            n
        } else {
            std::thread::available_parallelism()
                .map(|x| x.get() as u32)
                .unwrap_or(1)
        }
    }
}

/// Physical core count = logical / threads-per-core, both straight from the
/// topology leaves (0x1F on modern parts, 0xB on Sandy Bridge-E era).
fn physical_cores() -> u32 {
    use std::arch::x86_64::{__cpuid, __cpuid_count};
    unsafe {
        let logical = logical_cores();
        let max = __cpuid(0).eax;
        let leaf = if max >= 0x1f {
            0x1f
        } else if max >= 0xb {
            0xb
        } else {
            return logical;
        };
        let t = __cpuid_count(leaf, 0);
        /* EBX[15:0] = logical processors at this level; for the SMT sub-leaf
           that is threads per core. */
        let per = t.ebx & 0xffff;
        if per > 1 {
            (logical / per).max(1)
        } else {
            logical
        }
    }
}

/// ProcessorId in the same "EDX:EAX" hex form Win32_Processor uses.
/// CPUID leaf 1 is not usable for this: with VBS/Hyper-V present the hypervisor
/// masks feature bits (VMX) out of EDX, so the value would not match WMI. The
/// firmware's SMBIOS Type 4 record stores the raw EDX:EAX pair instead.
fn cpu_processor_id() -> String {
    let s = smbios();
    if s.cpu_id.len() == 16 && s.cpu_id.chars().all(|c| c.is_ascii_hexdigit()) {
        return s.cpu_id.clone();
    }
    use std::arch::x86_64::__cpuid;
    unsafe {
        let r = __cpuid(1);
        format!("{:08X}{:08X}", r.edx, r.eax)
    }
}

/* ------------------------------- SMBIOS --------------------------------
   Serial numbers and the processor ID are not in the registry; WMI reads them
   from the firmware table. Parsing it ourselves keeps the flyout honest without
   spawning a WMIC/PowerShell child process on every open. */

#[derive(Default, Clone)]
struct Smbios {
    bios_serial: String,
    board_serial: String,
    sys_serial: String,
    cpu_id: String,
}

fn smbios_raw() -> Vec<u8> {
    unsafe {
        /* 'RSMB' as a C multi-char constant = R<<24|S<<16|M<<8|B. */
        let sig = 0x5253_4D42u32;
        let n = GetSystemFirmwareTable(sig, 0, std::ptr::null_mut(), 0);
        if n == 0 {
            return Vec::new();
        }
        let mut buf = vec![0u8; n as usize];
        let got = GetSystemFirmwareTable(sig, 0, buf.as_mut_ptr(), n);
        if got == 0 {
            return Vec::new();
        }
        buf.truncate(got as usize);
        buf
    }
}

/// String number `idx` of the structure that starts at `start` with formatted
/// length `flen` (1-based index into the trailing NUL-separated string list).
fn smbios_str(data: &[u8], start: usize, flen: usize, idx: u8) -> String {
    if idx == 0 {
        return String::new();
    }
    let mut p = start + flen;
    let mut n = 1u8;
    while p < data.len() {
        let b = data[p];
        if b == 0 {
            /* empty string list entry still advances the counter only when it
               is a real (empty) string; a double NUL means the list ended. */
            if p + 1 < data.len() && data[p + 1] == 0 {
                break;
            }
            p += 1;
            n += 1;
            continue;
        }
        let s = p;
        while p < data.len() && data[p] != 0 {
            p += 1;
        }
        if n == idx {
            return String::from_utf8_lossy(&data[s..p]).trim().to_string();
        }
        p += 1;
        n += 1;
    }
    String::new()
}

fn smbios() -> Smbios {
    let mut out = Smbios::default();
    let data = smbios_raw();
    if data.len() < 12 {
        return out;
    }
    /* the RSMB blob is prefixed with an 8-byte driver header */
    let mut i = 8usize;
    while i + 4 <= data.len() {
        let ty = data[i];
        let flen = data[i + 1] as usize;
        if flen < 4 || i + flen > data.len() {
            break;
        }
        match ty {
            0 => out.bios_serial = smbios_str(&data, i, flen, data[i + 0x05]),
            /* Win32_BIOS.SerialNumber is the *system* serial (Type 1), not a
               Type 0 string field - Type 0's index 0x07 is the release date. */
            1 => out.sys_serial = smbios_str(&data, i, flen, data[i + 0x07]),
            2 => out.board_serial = smbios_str(&data, i, flen, data[i + 0x07]),
            4 => {
                /* Type 4: 0x08 = Processor ID, 8 bytes, EDX first then EAX */
                if flen >= 0x10 {
                    /* stored as two little-endian dwords, EDX then EAX; WMI
                       prints them the other way round as one 16-digit hex. */
                    let id = &data[i + 0x08..i + 0x10];
                    out.cpu_id = id.iter().rev().map(|b| format!("{:02X}", b)).collect();
                }
            }
            _ => {}
        }
        /* skip the formatted area, then the string list up to its double NUL */
        let mut j = i + flen;
        if j + 1 >= data.len() {
            break;
        }
        while j + 1 < data.len() && !(data[j] == 0 && data[j + 1] == 0) {
            j += 1;
        }
        i = j + 2;
    }
    out
}

/* ------------------------------- machine ------------------------------- */

/// Process count, the way Win32_OperatingSystem.NumberOfProcesses reports it.
fn process_count() -> u32 {
    #[link(name = "psapi")]
    unsafe extern "system" {
        fn EnumProcesses(pids: *mut u32, len: u32, needed: *mut u32) -> i32;
    }
    let mut buf = vec![0u32; 4096];
    let mut need = 0u32;
    unsafe {
        let cap = (buf.len() * 4) as u32;
        if EnumProcesses(buf.as_mut_ptr(), cap, &mut need) == 0 {
            return 0;
        }
        (need / 4).saturating_sub(1) as u32
    }
}

pub fn sysinfo() -> SysInfo {
    let nt = r"HKLM\SOFTWARE\Microsoft\Windows NT\CurrentVersion";
    let bios = r"HKLM\HARDWARE\DESCRIPTION\System\BIOS";
    let cpu0 = r"HKLM\HARDWARE\DESCRIPTION\System\CentralProcessor\0";
    let p = perf();
    let name = if p.name.is_empty() { cpu_name() } else { p.name.clone() };
    let logical = if p.cores.is_empty() { 1 } else { p.cores.len() as u32 };
    let mhz = if p.mhz > 0 {
        p.mhz
    } else {
        reg_read(&format!("{}\\~MHz", cpu0))
            .and_then(|s| s.trim().parse::<u32>().ok())
            .unwrap_or(0)
    };
    let build = reg_read(&format!("{}\\CurrentBuild", nt)).unwrap_or_default();
    let (l2, l3) = cpu_cache();
    let product = reg_read(&format!("{}\\ProductName", nt)).unwrap_or_else(|| "Windows".into());
    let display = reg_read(&format!("{}\\DisplayVersion", nt)).unwrap_or_default();
    let os_name = if display.is_empty() {
        product.clone()
    } else {
        format!("{} {}", product, display)
    };
    SysInfo {
        os_name,
        os_version: format!(
            "{}.{}.{}",
            reg_read(&format!("{}\\CurrentMajorVersionNumber", nt)).unwrap_or_else(|| "10".into()),
            reg_read(&format!("{}\\CurrentMinorVersionNumber", nt)).unwrap_or_else(|| "0".into()),
            build
        ),
        os_build: build,
        os_arch: if std::env::var("PROCESSOR_ARCHITECTURE").unwrap_or_default().contains("64") {
            "64-bit".into()
        } else {
            "32-bit".into()
        },
        os_serial: reg_read(&format!("{}\\ProductId", nt)).unwrap_or_default(),
        os_install: reg_read(&format!("{}\\InstallDate", nt))
            .and_then(|s| s.trim().parse::<u32>().ok())
            .map(unix_stamp)
            .unwrap_or_default(),
        os_boot: boot_stamp(),
        csd: reg_read(&format!("{}\\CSDVersion", nt)).unwrap_or_default(),
        cpu_vendor: reg_read(&format!("{}\\VendorIdentifier", cpu0)).unwrap_or_default(),
        /* Caption/ProcessorId must be CPUID identity, not the registry
           Identifier string (the flyout used to print it twice). */
        cpu_id: cpu_processor_id(),
        cpu_caption: reg_read(&format!("{}\\Identifier", cpu0)).unwrap_or_default(),
        /* Win32_Processor.ExtClock is the bus clock, not the core clock. */
        cpu_ext: 100,
        /* Win32_Processor.NumberOfCores is *physical*; the skin asks for
           NumberOfLogicalProcessors separately. */
        cpu_cores: physical_cores(),
        cpu_logical: logical,
        cpu_mhz: mhz,
        cpu_name: name,
        cpu_l2: l2,
        cpu_l3: l3,
        /* Win32_Processor.CurrentVoltage is tenths of a volt; the skin divides
           by 10 itself, so hand it the raw 10 (= 1.0 V). */
        cpu_voltage: "10".into(),
        board_vendor: reg_read(&format!("{}\\BaseBoardManufacturer", bios)).unwrap_or_default(),
        board_product: reg_read(&format!("{}\\BaseBoardProduct", bios)).unwrap_or_default(),
        board_version: reg_read(&format!("{}\\BaseBoardVersion", bios)).unwrap_or_default(),
        board_serial: {
            let sm = smbios();
            if !sm.board_serial.is_empty() { sm.board_serial } else { sm.sys_serial }
        },
        bios_vendor: reg_read(&format!("{}\\BIOSVendor", bios)).unwrap_or_default(),
        bios_serial: smbios().sys_serial,
        bios_version: reg_read(&format!("{}\\BIOSVersion", bios)).unwrap_or_default(),
        bios_date: reg_read(&format!("{}\\BIOSReleaseDate", bios)).unwrap_or_default(),
        sys_vendor: reg_read(&format!("{}\\SystemManufacturer", bios)).unwrap_or_default(),
        sys_product: reg_read(&format!("{}\\SystemProductName", bios)).unwrap_or_default(),
        sys_version: reg_read(&format!("{}\\SystemVersion", bios)).unwrap_or_default(),
        sys_type: "x64-based PC".into(),
        host: host_name(),
        user: user_name(),
        processes: process_count(),
    }
}


unsafe extern "system" {
    fn GetLogicalDrives() -> u32;
    fn GetDriveTypeW(root: *const u16) -> u32;
    fn GetDiskFreeSpaceExW(root: *const u16, free_user: *mut u64, total: *mut u64, free_total: *mut u64) -> i32;
    fn GetVolumeInformationW(root: *const u16, label: *mut u16, label_len: u32, serial: *mut u32, maxlen: *mut u32, flags: *mut u32, fs: *mut u16, fs_len: u32) -> i32;
}

#[derive(Clone)]
pub struct DriveInfo {
    pub letter: String,
    pub kind: u32,
    pub label: String,
    pub fs: String,
    pub free_mb: u64,
    pub total_mb: u64,
}

/// One logical drive. Accepts "C", "C:", "C:\\" — the legacy gadget passes a
/// bare letter. Sizes are returned in MEGABYTES on purpose: Drives_Meter feeds
/// the raw number into formatHDMBytes(), which only divides by 1024 to reach
/// "G"; hand it bytes and a 120GB volume renders as "84594TB".
pub fn drive_info(letter: &str) -> DriveInfo {
    let mut info = DriveInfo {
        letter: String::new(),
        kind: 0,
        label: String::new(),
        fs: String::new(),
        free_mb: 0,
        total_mb: 0,
    };
    let mut ch = String::new();
    for c in letter.chars() {
        if c.is_ascii_alphabetic() || c == ':' {
            ch.push(c);
        }
    }
    if ch.len() == 1 {
        ch.push(':');
    }
    if ch.len() != 2 {
        return info;
    }
    info.letter = format!("{}\\", ch);
    let root = wide(&info.letter);
    unsafe {
        info.kind = GetDriveTypeW(root.as_ptr());
        let mut free_user: u64 = 0;
        let mut total: u64 = 0;
        let mut free_total: u64 = 0;
        if GetDiskFreeSpaceExW(root.as_ptr(), &mut free_user, &mut total, &mut free_total) != 0 {
            info.free_mb = free_user / 1_048_576;
            info.total_mb = total / 1_048_576;
        }
        let mut label = [0u16; 128];
        let mut fs = [0u16; 32];
        let (mut serial, mut maxlen, mut flags) = (0u32, 0u32, 0u32);
        if GetVolumeInformationW(root.as_ptr(), label.as_mut_ptr(), label.len() as u32, &mut serial, &mut maxlen, &mut flags, fs.as_mut_ptr(), fs.len() as u32) != 0 {
            info.label = from_wide(label.as_ptr());
            info.fs = from_wide(fs.as_ptr());
        }
    }
    info
}

pub fn logical_drives() -> Vec<DriveInfo> {
    let mask = unsafe { GetLogicalDrives() };
    let mut out = Vec::new();
    for i in 0..26u32 {
        if mask & (1 << i) != 0 {
            let letter = ((b'A' + i as u8) as char).to_string();
            out.push(drive_info(&letter));
        }
    }
    out
}

/* --------------------------- per-disk performance ---------------------------
   The sidebar disk skins do not ask for a rate: they ExecQuery
   Win32_PerfRawData_PerfDisk_LogicalDisk and diff the CUMULATIVE counters
   themselves (PercentDiskTime/100000, bytes since the last tick). That class is
   WMI's view of IOCTL_DISK_PERFORMANCE, so ask the same kernel source directly:
   cumulative bytes and cumulative 100-ns busy time per logical volume. No
   fabricated numbers — a volume whose counters cannot be read reports zeros and
   the skin draws its own 0. */
#[repr(C)]
#[derive(Clone, Copy, Default)]
struct DiskPerformance {
    bytes_read: i64,
    bytes_written: i64,
    read_time: i64,
    write_time: i64,
    idle_time: i64,
    read_count: i64,
    write_count: i64,
    queue_depth: i64,
    split_count: i64,
    query_time: i64,
    storage_device_number: u32,
    storage_manager_name: [u16; 8],
}

#[derive(Clone, Copy, Default)]
pub struct DiskPerf {
    pub read_bytes: u64,
    pub write_bytes: u64,
    pub busy_100ns: u64,
    pub query_100ns: u64,
    pub reads: u64,
    pub writes: u64,
}

#[link(name = "kernel32")]
unsafe extern "system" {
    fn QueryPerformanceCounter(p: *mut i64) -> i32;
    fn QueryPerformanceFrequency(p: *mut i64) -> i32;
}

/// Monotonic stamp in the same units WMI uses for `Timestamp_PerfTime`: ticks
/// of the system performance counter (10 MHz on every modern Windows). The
/// volume driver's own `QueryTime` is a *dead constant* on some storage stacks
/// — measured on this X79 box it never moved across minutes while the byte and
/// busy counters around it advanced — so a skin that diffs timestamps would
/// divide by a zero delta forever.
pub fn perf_stamp_100ns() -> u64 {
    unsafe {
        let (mut c, mut f) = (0i64, 0i64);
        if QueryPerformanceCounter(&mut c) == 0 || QueryPerformanceFrequency(&mut f) == 0 || f <= 0 {
            return 0;
        }
        ((c as i128 * 10_000_000i128) / f as i128).max(0) as u64
    }
}

/// Cumulative I/O counters for one logical volume ("C", "C:", "C:\\").
pub fn disk_perf(letter: &str) -> DiskPerf {
    let mut ch = String::new();
    for c in letter.chars() {
        if c.is_ascii_alphabetic() {
            ch.push(c);
            break;
        }
    }
    if ch.is_empty() {
        return DiskPerf::default();
    }
    let dev = wide(&format!("\\\\.\\{}:", ch));
    let mut out = DiskPerf::default();
    unsafe {
        /* 0-access handle: enough for a device control, no admin needed */
        let h = CreateFileW(dev.as_ptr(), 0, 3, core::ptr::null_mut(), 3, 0, core::ptr::null_mut());
        if h == -1isize || h == 0 {
            return out;
        }
        let mut dp = DiskPerformance::default();
        let mut ret: u32 = 0;
        let ok = DeviceIoControl(
            h,
            0x0007_0020, /* IOCTL_DISK_PERFORMANCE */
            core::ptr::null_mut(),
            0,
            &mut dp as *mut _ as *mut core::ffi::c_void,
            core::mem::size_of::<DiskPerformance>() as u32,
            &mut ret,
            core::ptr::null_mut(),
        );
        CloseHandle(h);
        if ok == 0 {
            return out;
        }
        out.read_bytes = dp.bytes_read.max(0) as u64;
        out.write_bytes = dp.bytes_written.max(0) as u64;
        out.busy_100ns = (dp.read_time.max(0) + dp.write_time.max(0)) as u64;
        /* live stamp: the driver's QueryTime is frozen on this box */
        out.query_100ns = perf_stamp_100ns();
        out.reads = dp.read_count.max(0) as u64;
        out.writes = dp.write_count.max(0) as u64;
    }
    out
}

/// Letter -> cumulative counters for every mounted logical volume.
pub fn disk_perf_all() -> Vec<(String, DiskPerf)> {
    logical_drives()
        .iter()
        .map(|d| {
            let l = d.letter.trim_end_matches('\\').trim_end_matches(':').to_string();
            let p = disk_perf(&l);
            (l, p)
        })
        .collect()
}

pub fn cpu_name() -> String {
    reg_read(r"HKLM\HARDWARE\DESCRIPTION\System\CentralProcessor\0\ProcessorNameString")
        .or_else(|| reg_read(r"HKLM\HARDWARE\DESCRIPTION\System\CentralProcessor\0\Identifier"))
        .unwrap_or_else(|| "CPU".into())
        .trim()
        .to_string()
}

pub fn screen_size() -> (i32, i32) {
    unsafe { (GetSystemMetrics(0), GetSystemMetrics(1)) }
}

/// Where the mouse is right now, in screen pixels.
pub fn cursor_pos() -> (i32, i32) {
    unsafe {
        let mut p = Point { x: 0, y: 0 };
        GetCursorPos(&mut p);
        (p.x, p.y)
    }
}

/// Work area (screen minus taskbar), left, top, right, bottom.
pub fn work_area() -> (i32, i32, i32, i32) {
    // SPI_GETWORKAREA = 0x0030, RECT = 4 x i32
    unsafe {
        let mut r = [0i32; 4];
        if SystemParametersInfoW(0x0030, 0, r.as_mut_ptr() as *mut core::ffi::c_void, 0) != 0 {
            (r[0], r[1], r[2], r[3])
        } else {
            let (w, h) = screen_size();
            (0, 0, w, h)
        }
    }
}

#[repr(C)]
#[derive(Clone, Copy)]
struct MonitorInfo {
    cb_size: u32,
    rc_monitor: [i32; 4],
    rc_work: [i32; 4],
    flags: u32,
}

/// Work area of the monitor under (x, y), reported as (left, top, width,
/// height). SPI_GETWORKAREA above only ever describes the *primary* monitor, so
/// a gadget parked on the second screen was measured against the wrong taskbar
/// and could be grown straight off the bottom of its own screen.
pub fn work_area_at(x: i32, y: i32) -> (i32, i32, i32, i32) {
    unsafe {
        // MONITOR_DEFAULTTONEAREST = 2
        let m = MonitorFromPoint(Point { x, y }, 2);
        if m != 0 {
            let mut mi = MonitorInfo {
                cb_size: core::mem::size_of::<MonitorInfo>() as u32,
                rc_monitor: [0; 4],
                rc_work: [0; 4],
                flags: 0,
            };
            if GetMonitorInfoW(m, &mut mi as *mut MonitorInfo as *mut core::ffi::c_void) != 0 {
                let r = mi.rc_work;
                return (r[0], r[1], r[2] - r[0], r[3] - r[1]);
            }
        }
        let (l, t, r, b) = work_area();
        (l, t, r - l, b - t)
    }
}

/// مثل `work_area` ولی به شکل (left, top, width, height) — همان قراردادی که
/// کد پنجره‌ها استفاده می‌کند.
pub fn work_area_wh() -> (i32, i32, i32, i32) {
    let (l, t, r, b) = work_area();
    (l, t, r - l, b - t)
}

/* ---------------------------- live perf sampler ---------------------------- */
/* Legacy Sidebar gadgets read CPU/RAM from `System.Machine`
   (`CPUs.item(i).usagePercentage`, `availableMemory`, `totalMemory`). The
   browser has neither WMI nor the kernel, so we sample real numbers here on a
   background thread and the shim picks up the latest snapshot over RPC. */

#[link(name = "ntdll")]
unsafe extern "system" {
    fn NtQuerySystemInformation(class: u32, buf: *mut core::ffi::c_void, len: u32, ret: *mut u32) -> i32;
}

/// SYSTEM_PROCESSOR_PERFORMANCE_INFORMATION: one entry per logical core, all
/// counters in 100 ns units. Idle is part of Kernel time, so busy = k+u-idle.
#[repr(C)]
#[derive(Clone, Copy, Default)]
struct SPpi {
    idle: i64,
    kernel: i64,
    user: i64,
    dpc: i64,
    interrupt: i64,
    count: u32,
    _pad: u32,
}

const SYS_PROC_PERF: u32 = 8;

fn raw_cores() -> Vec<SPpi> {
    const MAXC: usize = 128;
    unsafe {
        let mut buf = vec![SPpi::default(); MAXC];
        let mut ret: u32 = 0;
        let len = (buf.len() * std::mem::size_of::<SPpi>()) as u32;
        if NtQuerySystemInformation(SYS_PROC_PERF, buf.as_mut_ptr() as *mut core::ffi::c_void, len, &mut ret) != 0 {
            return Vec::new();
        }
        let n = ((ret as usize) / std::mem::size_of::<SPpi>()).min(buf.len());
        buf.truncate(n);
        buf
    }
}

fn mem_bytes() -> (u64, u64) {
    unsafe {
        let mut m: MemoryStatusEx = std::mem::zeroed();
        m.dwLength = std::mem::size_of::<MemoryStatusEx>() as u32;
        if GlobalMemoryStatusEx(&mut m) != 0 {
            (m.ullTotalPhys, m.ullAvailPhys)
        } else {
            (0, 0)
        }
    }
}

/// Commit charge limit (RAM + page file) and what is left of it. Sidebar skins
/// read this through WMI's Win32_PageFileUsage, so it feeds the "Page" rows.
fn page_bytes() -> (u64, u64) {
    unsafe {
        let mut m: MemoryStatusEx = std::mem::zeroed();
        m.dwLength = std::mem::size_of::<MemoryStatusEx>() as u32;
        if GlobalMemoryStatusEx(&mut m) != 0 {
            (m.ullTotalPageFile, m.ullAvailPageFile)
        } else {
            (0, 0)
        }
    }
}

#[derive(Clone, Default)]
pub struct PerfCore {
    pub name: String,
    pub mhz: u32,
    pub usage: u32,
}

#[derive(Clone, Default)]
pub struct Perf {
    pub cores: Vec<PerfCore>,
    pub total_mb: u64,
    pub free_mb: u64,
    pub page_total_mb: u64,
    pub page_free_mb: u64,
    pub name: String,
    pub mhz: u32,
    pub host: String,
    pub user: String,
}

static PERF: std::sync::OnceLock<std::sync::Mutex<Perf>> = std::sync::OnceLock::new();

pub fn perf() -> Perf {
    PERF.get()
        .and_then(|m| m.lock().ok().map(|g| g.clone()))
        .unwrap_or_default()
}

fn sample(prev: &[SPpi], name: &str, mhz: u32) -> Perf {
    let cur = raw_cores();
    let mut cores: Vec<PerfCore> = Vec::with_capacity(cur.len());
    for (i, c) in cur.iter().enumerate() {
        let mut usage = 0u32;
        if let Some(p) = prev.get(i) {
            let total = (c.kernel - p.kernel) + (c.user - p.user);
            let busy = total - (c.idle - p.idle);
            if total > 0 && busy > 0 {
                usage = ((busy as f64 / total as f64) * 100.0).round().clamp(0.0, 100.0) as u32;
            }
        }
        cores.push(PerfCore { name: name.to_string(), mhz, usage });
    }
    let (tb, fb) = mem_bytes();
    let (ptb, pfb) = page_bytes();
    Perf {
        cores,
        total_mb: tb / 1_048_576,
        free_mb: fb / 1_048_576,
        page_total_mb: ptb / 1_048_576,
        page_free_mb: pfb / 1_048_576,
        name: name.to_string(),
        mhz,
        host: host_name(),
        user: user_name(),
    }
}

/// Machine name as Win32_ComputerSystem.Name reports it.
pub fn host_name() -> String {
    std::env::var("COMPUTERNAME").unwrap_or_else(|_| "PC".to_string())
}

/// Account name in Win32_ComputerSystem.UserName form (`MACHINE\User`).
pub fn user_name() -> String {
    let u = std::env::var("USERNAME").unwrap_or_else(|_| "user".to_string());
    format!("{}\\{}", host_name(), u)
}

/// Prime + start the sampler. Called once, from main(), before the event loop:
/// the prime pass matters because gadgets read `CPUs.count` while the page
/// loads and a still-empty snapshot would leave them dividing by zero.
pub fn start_perf_sampler() {
    static ONCE: std::sync::Once = std::sync::Once::new();
    ONCE.call_once(|| {
        let _ = PERF.set(std::sync::Mutex::new(Perf::default()));
        let name = cpu_name();
        let mhz = reg_read(r"HKLM\HARDWARE\DESCRIPTION\System\CentralProcessor\0\~MHz")
            .and_then(|s| s.trim().parse::<u32>().ok())
            .unwrap_or(0);
        // prime: one gap so the very first delta is meaningful
        let prev = raw_cores();
        std::thread::sleep(std::time::Duration::from_millis(300));
        let first = sample(&prev, &name, mhz);
        if let Some(m) = PERF.get() {
            if let Ok(mut g) = m.lock() {
                *g = first;
            }
        }
        std::thread::spawn(move || {
            let mut prev = raw_cores();
            loop {
                std::thread::sleep(std::time::Duration::from_millis(900));
                let snap = sample(&prev, &name, mhz);
                prev = raw_cores();
                if let Some(m) = PERF.get() {
                    if let Ok(mut g) = m.lock() {
                        *g = snap;
                    }
                }
            }
        });
    });
}

/// scale_factor واقعی مانیتوری که این نقطه روی آن است.
/// tao با sf پیش‌فرض (1.2) پنجره را می‌سازد به‌جای sf مانیتور دوم (1.485)
/// و همین گجت‌ها را ۲۰٪ تنگ‌تر از طرح‌شان می‌کرد: ستون‌ها از کادر بیرون
/// می‌زدند و متن‌ها روی هم می‌افتادند (دقیقاً همان «ترکیب ریخت به هم»).
pub fn dpi_at(x: i32, y: i32) -> f64 {
    use crate::embed::ffi;
    unsafe {
        /* MonitorFromPoint یک POINT می‌گیرد نه دو i32 جدا؛ نسخهٔ قبلی
           آرگومان‌ها را درست پاس نمی‌داد و همیشه 1.0 برمی‌گشت، پس هر پنجره
           با ۱/dpi اندازهٔ درست ساخته می‌شد (کارت ۱۳۰px در ویوپورت ۱۰۷px). */
        let m = ffi::MonitorFromPoint(
            ffi::Point { x, y },
            2, /* MONITOR_DEFAULTTONEAREST */
        );
        if m != 0 {
            let mut d: u32 = 0;
            let mut d2: u32 = 0;
            if ffi::GetDpiForMonitor(m, 0, &mut d, &mut d2) == 0 && d > 0 {
                return d as f64 / 96.0;
            }
        }
    }
    1.0
}

pub fn foreground_hwnd() -> isize {
    unsafe extern "system" {
        fn GetForegroundWindow() -> isize;
    }
    unsafe { GetForegroundWindow() }
}

/// یک پنجره را بدون فعال‌سازی به بالای همه می‌آورد (فلای‌اوت باید روی
/// گجت‌های always-on-top دیده شود).
pub fn bring_to_top(h: isize) {
    if h == 0 {
        return;
    }
    unsafe extern "system" {
        fn SetWindowPos(h: isize, after: isize, x: i32, y: i32, cx: i32, cy: i32, flags: u32) -> i32;
    }
    const HWND_TOPMOST: isize = -1;
    const SWP_NOSIZE: u32 = 0x0001;
    const SWP_NOMOVE: u32 = 0x0002;
    const SWP_NOACTIVATE: u32 = 0x0010;
    unsafe {
        SetWindowPos(
            h,
            HWND_TOPMOST,
            0,
            0,
            0,
            0,
            SWP_NOSIZE | SWP_NOMOVE | SWP_NOACTIVATE,
        );
    }
}

/// پنجرهٔ ریشهٔ یک هندل: فوکوس اغلب روی پنجرهٔ فرزند (WebView2/IME) می‌نشیند و
/// مقایسهٔ خام با لیست پنجره‌های خودمان همیشه غلط از آب درمی‌آید.
pub fn root_of(h: isize) -> isize {
    if h == 0 {
        return 0;
    }
    unsafe extern "system" {
        fn GetAncestor(h: isize, flags: u32) -> isize;
    }
    /* GA_ROOT = 2 */
    unsafe { GetAncestor(h, 2) }
}

/// آیا نشانگر ماوس داخل این مستطیل (فیزیکی) است؟
pub fn cursor_in(x: i32, y: i32, w: i32, h: i32) -> bool {
    #[repr(C)]
    struct Pt {
        x: i32,
        y: i32,
    }
    unsafe extern "system" {
        fn GetCursorPos(p: *mut Pt) -> i32;
    }
    let mut p = Pt { x: 0, y: 0 };
    unsafe {
        GetCursorPos(&mut p);
    }
    p.x >= x && p.x < x + w && p.y >= y && p.y < y + h
}

/* ── فهرست پروسه‌ها برای گجت‌های WMI ────────────────────────────────────────
   TopFive10 با `Select * from Win32_Process` پنج پروسهٔ اول را می‌کشد؛ شبیه‌ساز
   WMI در شیم این جدول را نداشت و گجت خالی می‌ماند. اینجا دادهٔ واقعیِ سیستم را
   با Toolhelp32 + GetProcessTimes/GetProcessMemoryInfo می‌خوانیم. */
#[repr(C)]
struct ProcessEntry32W {
    dw_size: u32,
    cnt_usage: u32,
    th32_process_id: u32,
    th32_default_heap_id: usize,
    th32_module_id: u32,
    cnt_threads: u32,
    th32_parent_process_id: u32,
    pc_pri_class_base: i32,
    dw_flags: u32,
    sz_exe_file: [u16; 260],
}

#[repr(C)]
#[derive(Default, Clone, Copy)]
struct FileTimeRaw {
    low: u32,
    high: u32,
}

impl FileTimeRaw {
    fn val(&self) -> u64 {
        ((self.high as u64) << 32) | self.low as u64
    }
}

#[repr(C)]
struct ProcessMemoryCounters {
    cb: u32,
    page_fault_count: u32,
    peak_working_set_size: usize,
    working_set_size: usize,
    quota_peak_paged_pool_usage: usize,
    quota_paged_pool_usage: usize,
    quota_peak_non_paged_pool_usage: usize,
    quota_non_paged_pool_usage: usize,
    pagefile_usage: usize,
    peak_pagefile_usage: usize,
}

pub struct ProcInfo {
    pub pid: u32,
    pub ppid: u32,
    pub name: String,
    pub threads: u32,
    pub working_set: u64,
    pub user_time: u64,
    pub kernel_time: u64,
}

unsafe extern "system" {
    fn CreateToolhelp32Snapshot(flags: u32, pid: u32) -> isize;
    fn Process32FirstW(snap: isize, pe: *mut ProcessEntry32W) -> i32;
    fn Process32NextW(snap: isize, pe: *mut ProcessEntry32W) -> i32;
    fn OpenProcess(access: u32, inherit: i32, pid: u32) -> isize;
    fn GetProcessTimes(h: isize, c: *mut FileTimeRaw, e: *mut FileTimeRaw, k: *mut FileTimeRaw, u: *mut FileTimeRaw) -> i32;
    fn K32GetProcessMemoryInfo(h: isize, ctr: *mut ProcessMemoryCounters, cb: u32) -> i32;
}

#[repr(C)]
struct MibIfRow {
    name: [u16; 256],
    index: u32,
    if_type: u32,
    mtu: u32,
    speed: u32,
    phys_addr_len: u32,
    phys_addr: [u8; 8],
    admin_status: u32,
    oper_status: u32,
    last_change: u32,
    in_octets: u32,
    out_octets: u32,
    in_ucast: u32,
    in_nucast: u32,
    in_discards: u32,
    in_errors: u32,
    in_unknown: u32,
    out_ucast: u32,
    out_nucast: u32,
    out_discards: u32,
    out_errors: u32,
    out_qlen: u32,
    descr_len: u32,
    descr: [u8; 256],
}

#[link(name = "iphlpapi")]
unsafe extern "system" {
    fn GetIfTable(tbl: *mut u8, size: *mut u32, order: i32) -> u32;
}

static NET_LAST: std::sync::OnceLock<std::sync::Mutex<(u64, u64, std::time::Instant)>> =
    std::sync::OnceLock::new();

/// نرخ شبکه (بایت بر ثانیه، ورودی/خروجی). روی این ماشین هر کارت فیزیکی چند
/// «لایه» دارد (Native/Npcap/WFP/QoS) و همه همان شمارنده را گزارش می‌کنند، پس
/// جمعِ خام ترافیک را چند برابر می‌کند؛ اینجا بر اساس نامِ گروه‌بندی می‌شود و
/// در هر گروه **بیشترین** مقدار گرفته می‌شود، بعد گروه‌ها جمع می‌شوند.
pub fn net_rate() -> (u64, u64, String) {
    let mut groups: std::collections::HashMap<String, (u32, u32, u32, String)> =
        std::collections::HashMap::new();
    unsafe {
        let mut size: u32 = 0;
        GetIfTable(std::ptr::null_mut(), &mut size, 0);
        if size == 0 {
            return (0, 0, String::new());
        }
        let mut buf: Vec<u8> = vec![0; size as usize + 4096];
        if GetIfTable(buf.as_mut_ptr(), &mut size, 0) != 0 {
            return (0, 0, String::new());
        }
        let n = u32::from_ne_bytes([buf[0], buf[1], buf[2], buf[3]]) as usize;
        let row_sz = std::mem::size_of::<MibIfRow>();
        let base = buf.as_ptr().add(4);
        for i in 0..n {
            let off = i * row_sz;
            if 4 + off + row_sz > buf.len() {
                break;
            }
            let r = &*(base.add(off) as *const MibIfRow);
            if r.if_type == 24 {
                continue; /* loopback */
            }
            let dl = (r.descr_len as usize).min(256);
            let descr = String::from_utf8_lossy(&r.descr[..dl]).trim().to_string();
            if descr.is_empty() {
                continue;
            }
            /* کلید گروه: بخش پیش از اولین «-» (لایه‌های Npcap/WFP/QoS همین‌طور جدا می‌شوند) */
            let key = descr.split('-').next().unwrap_or(&descr).trim().to_string();
            let e = groups
                .entry(key)
                .or_insert((0, 0, 0, descr.clone()));
            if r.in_octets > e.0 {
                e.0 = r.in_octets;
            }
            if r.out_octets > e.1 {
                e.1 = r.out_octets;
            }
            if r.speed > e.2 {
                e.2 = r.speed;
                e.3 = descr.clone();
            }
        }
    }
    let (mut tin, mut tout) = (0u64, 0u64);
    for (_, (i, o, _, _)) in groups.iter() {
        tin += *i as u64;
        tout += *o as u64;
    }
    let slot = NET_LAST.get_or_init(|| std::sync::Mutex::new((0, 0, std::time::Instant::now())));
    let mut g = match slot.lock() {
        Ok(x) => x,
        Err(_) => return (0, 0, String::new()),
    };
    let (pi, po, pt) = *g;
    let dt = pt.elapsed().as_secs_f64();
    *g = (tin, tout, std::time::Instant::now());
    if dt < 0.05 || pi == 0 || tin < pi {
        return (0, 0, String::new());
    }
    let din = (tin - pi) as f64 / dt;
    let dout = (tout - po) as f64 / dt;
    /* نامِ کارتِ فعال: کلیدِ گروه (بدون لایه‌های Npcap/WFP/QoS)، تrimِ NUL و
       کوتاه‌شده تا در گجت جا شود. */
    let mut name = String::new();
    let mut best = 0.0;
    for (k, (i, o, _, _)) in groups.iter() {
        let score = (*i as f64) + (*o as f64);
        if score > best {
            best = score;
            let mut kk: String = k.chars().filter(|c| *c != '\u{0}').collect();
            kk = kk.trim().to_string();
            if kk.len() > 34 {
                kk = kk.chars().take(32).collect::<String>() + "…";
            }
            name = kk;
        }
    }
    (din as u64, dout as u64, name)
}

#[link(name = "pdh")]
unsafe extern "system" {
    fn PdhOpenQueryW(src: *const u16, ud: usize, q: *mut isize) -> u32;
    fn PdhAddEnglishCounterW(q: isize, path: *const u16, ud: usize, c: *mut isize) -> u32;
    fn PdhCollectQueryData(q: isize) -> u32;
    fn PdhGetFormattedCounterArrayW(c: isize, fmt: u32, sz: *mut u32, cnt: *mut u32, buf: *mut u8) -> u32;
    fn PdhCloseQuery(q: isize) -> u32;
}

static GPU_Q: std::sync::OnceLock<std::sync::Mutex<(isize, isize, bool)>> = std::sync::OnceLock::new();

/// مصرف کلی GPU (٪) از شمارندهٔ «GPU Engine» — همان روشی که Task Manager جمع
/// می‌زند: مجموع همهٔ موتورها (3D/Copy/Compute/VideoDecode...) و سقف ۱۰۰.
pub fn gpu_util() -> f64 {
    let slot = GPU_Q.get_or_init(|| std::sync::Mutex::new((0, 0, false)));
    let mut g = match slot.lock() {
        Ok(x) => x,
        Err(_) => return 0.0,
    };
    unsafe {
        if !g.2 {
            let path: Vec<u16> = "\\GPU Engine(*)\\Utilization Percentage"
                .encode_utf16()
                .chain(std::iter::once(0))
                .collect();
            let mut q: isize = 0;
            let mut c: isize = 0;
            if PdhOpenQueryW(std::ptr::null(), 0, &mut q) != 0 {
                return 0.0;
            }
            if PdhAddEnglishCounterW(q, path.as_ptr(), 0, &mut c) != 0 {
                PdhCloseQuery(q);
                return 0.0;
            }
            PdhCollectQueryData(q); /* نمونهٔ اول فقط برای شروعِ دیف */
            *g = (q, c, true);
            return 0.0;
        }
        let (q, c, _) = *g;
        if PdhCollectQueryData(q) != 0 {
            return 0.0;
        }
        let mut sz: u32 = 0;
        let mut cnt: u32 = 0;
        let mut rc = PdhGetFormattedCounterArrayW(c, 0x0000_0200, &mut sz, &mut cnt, std::ptr::null_mut());
        /* PDH_MORE_DATA = 0x800007D2 — با اندازهٔ درست دوباره */
        if rc == 0 || sz == 0 {
            return 0.0;
        }
        let mut buf: Vec<u8> = vec![0; sz as usize + 64];
        rc = PdhGetFormattedCounterArrayW(c, 0x0000_0200, &mut sz, &mut cnt, buf.as_mut_ptr());
        if rc != 0 {
            return 0.0;
        }
        let mut sum = 0.0f64;
        for i in 0..cnt as usize {
            /* PDH_FMT_COUNTERVALUE_ITEM_W: LPWSTR(8) + PDH_FMT_COUNTERVALUE(16) */
            let off = i * 24;
            if off + 24 > buf.len() {
                break;
            }
            let v = *(buf.as_ptr().add(off + 16) as *const f64);
            if v.is_finite() && v > 0.0 {
                sum += v;
            }
        }
        sum.min(100.0)
    }
}

static GPU_CACHE: std::sync::OnceLock<std::sync::Mutex<(std::time::Instant, Vec<(String, String)>)>> =
    std::sync::OnceLock::new();

/* ── NVML (بدونِ پروسهٔ nvidia-smi) ────────────────────────────────────────
   هر اجرای nvidia-smi یک پروسهٔ ~۱۲۰ms می‌سازد و چون RPC سنکرون است نخِ اصلیِ
   همهٔ صفحه‌ها را قفل می‌کند (اندازه‌گیری: 4 فراخوانی در ۱۰ ثانیه = ۳۲۵ms).
   همان nvml.dll که nvidia-smi خودش استفاده می‌کند جواب را در ~۰٫۱ms می‌دهد.
   اگر نبود یا کارت پشتیبانی نکرد، مسیرِ قبلی (nvidia-smi) دست‌نخورده می‌ماند. */
#[repr(C)]
struct NvmlUtil { gpu: u32, memory: u32 }
#[repr(C)]
struct NvmlMem { total: u64, free: u64, used: u64 }

struct Nvml {
    count: unsafe extern "system" fn(*mut u32) -> i32,
    handle: unsafe extern "system" fn(u32, *mut *mut std::ffi::c_void) -> i32,
    name: unsafe extern "system" fn(*mut std::ffi::c_void, *mut u8, u32) -> i32,
    util: unsafe extern "system" fn(*mut std::ffi::c_void, *mut NvmlUtil) -> i32,
    mem: unsafe extern "system" fn(*mut std::ffi::c_void, *mut NvmlMem) -> i32,
    temp: unsafe extern "system" fn(*mut std::ffi::c_void, u32, *mut u32) -> i32,
}
unsafe impl Send for Nvml {}
unsafe impl Sync for Nvml {}

#[link(name = "kernel32")]
unsafe extern "system" {
    fn LoadLibraryW(name: *const u16) -> *mut std::ffi::c_void;
    fn GetProcAddress(m: *mut std::ffi::c_void, name: *const u8) -> *mut std::ffi::c_void;
}

fn nvml() -> Option<&'static Nvml> {
    static API: std::sync::OnceLock<Option<Nvml>> = std::sync::OnceLock::new();
    API.get_or_init(|| unsafe {
        let dll: Vec<u16> = "nvml.dll\0".encode_utf16().collect();
        let h = LoadLibraryW(dll.as_ptr());
        if h.is_null() {
            return None;
        }
        macro_rules! sym {
            ($n:literal, $t:ty) => {{
                let p = GetProcAddress(h, concat!($n, "\0").as_ptr());
                if p.is_null() {
                    return None;
                }
                std::mem::transmute::<*mut std::ffi::c_void, $t>(p)
            }};
        }
        let init: unsafe extern "system" fn() -> i32 = sym!("nvmlInit_v2", unsafe extern "system" fn() -> i32);
        let api = Nvml {
            count: sym!("nvmlDeviceGetCount_v2", unsafe extern "system" fn(*mut u32) -> i32),
            handle: sym!("nvmlDeviceGetHandleByIndex_v2", unsafe extern "system" fn(u32, *mut *mut std::ffi::c_void) -> i32),
            name: sym!("nvmlDeviceGetName", unsafe extern "system" fn(*mut std::ffi::c_void, *mut u8, u32) -> i32),
            util: sym!("nvmlDeviceGetUtilizationRates", unsafe extern "system" fn(*mut std::ffi::c_void, *mut NvmlUtil) -> i32),
            mem: sym!("nvmlDeviceGetMemoryInfo", unsafe extern "system" fn(*mut std::ffi::c_void, *mut NvmlMem) -> i32),
            temp: sym!("nvmlDeviceGetTemperature", unsafe extern "system" fn(*mut std::ffi::c_void, u32, *mut u32) -> i32),
        };
        if init() != 0 {
            return None;
        }
        Some(api)
    })
    .as_ref()
}

/// آمار GPU از NVML؛ خالی = در دسترس نیست (باید به nvidia-smi برگشت).
fn gpu_nvml_stats() -> Vec<(String, String)> {
    let a = match nvml() {
        Some(a) => a,
        None => return Vec::new(),
    };
    unsafe {
        let mut n: u32 = 0;
        if (a.count)(&mut n) != 0 || n == 0 {
            return Vec::new();
        }
        let mut dev: *mut std::ffi::c_void = std::ptr::null_mut();
        if (a.handle)(0, &mut dev) != 0 || dev.is_null() {
            return Vec::new();
        }
        let mut buf = [0u8; 96];
        if (a.name)(dev, buf.as_mut_ptr(), 96) != 0 {
            return Vec::new();
        }
        let end = buf.iter().position(|&c| c == 0).unwrap_or(buf.len());
        let name = String::from_utf8_lossy(&buf[..end]).trim().to_string();
        if name.is_empty() {
            return Vec::new();
        }
        let mut out: Vec<(String, String)> = vec![("name".to_string(), name)];
        let mut m = NvmlMem { total: 0, free: 0, used: 0 };
        if (a.mem)(dev, &mut m) == 0 && m.total > 0 {
            out.push(("memUsedMB".to_string(), (m.used / 1_048_576).to_string()));
            out.push(("memTotalMB".to_string(), (m.total / 1_048_576).to_string()));
        }
        let mut u = NvmlUtil { gpu: 0, memory: 0 };
        if (a.util)(dev, &mut u) == 0 {
            out.push(("util".to_string(), u.gpu.to_string()));
        }
        let mut t: u32 = 0;
        if (a.temp)(dev, 0, &mut t) == 0 {
            out.push(("tempC".to_string(), t.to_string()));
        }
        out
    }
}

/// آمار GPU از nvidia-smi (کش ۱٫۵ ثانیه‌ای — هر فراخوانی یک پروسه است).
/// خروجی: وکتور جفت‌های (کلید، مقدار) برای GPU صفر. اگر nvidia-smi نبود، خالی.
pub fn gpu_stats() -> Vec<(String, String)> {
    let slot = GPU_CACHE
        .get_or_init(|| std::sync::Mutex::new((std::time::Instant::now() - std::time::Duration::from_secs(9), Vec::new())));
    if let Ok(g) = slot.lock() {
        if g.0.elapsed().as_millis() < 1500 {
            return g.1.clone();
        }
    }
    /* NVML اول؛ فقط اگر نبود/پاسخ نداد پروسهٔ nvidia-smi ساخته می‌شود */
    let mut out: Vec<(String, String)> = gpu_nvml_stats();
    if !out.is_empty() {
        if let Ok(mut g) = slot.lock() {
            *g = (std::time::Instant::now(), out.clone());
        }
        return out;
    }
    if let Ok(o) = std::process::Command::new("nvidia-smi")
        .args([
            "--query-gpu=name,utilization.gpu,memory.used,memory.total,temperature.gpu",
            "--format=csv,noheader,nounits",
        ])
        .creation_flags(0x0800_0000) /* CREATE_NO_WINDOW */
        .output()
    {
        if o.status.success() {
            let t = String::from_utf8_lossy(&o.stdout);
            let line = t.lines().next().unwrap_or("");
            let f: Vec<&str> = line.split(',').map(|x| x.trim()).collect();
            if f.len() >= 5 {
                for (k, v) in [
                    ("name", f[0]),
                    ("util", f[1]),
                    ("memUsedMB", f[2]),
                    ("memTotalMB", f[3]),
                    ("tempC", f[4]),
                ] {
                    out.push((k.to_string(), v.to_string()));
                }
            }
        }
    }
    if let Ok(mut g) = slot.lock() {
        *g = (std::time::Instant::now(), out.clone());
    }
    out
}

#[repr(C)]
struct LastInputInfoRaw {
    cb_size: u32,
    dw_time: u32,
}

unsafe extern "system" {
    fn EmptyWorkingSet(h: isize) -> i32;
    fn GetLastInputInfo(li: *mut LastInputInfoRaw) -> i32;
    fn GetTickCount() -> u32;
}

/// میلی‌ثانیه از آخرین ورودی کاربر (کیبورد/ماوس) — برای تشخیص «کاربر سرِ دستگاه نیست».
pub fn system_idle_ms() -> u64 {
    unsafe {
        let mut li = LastInputInfoRaw {
            cb_size: std::mem::size_of::<LastInputInfoRaw>() as u32,
            dw_time: 0,
        };
        if GetLastInputInfo(&mut li) == 0 {
            return 0;
        }
        GetTickCount().wrapping_sub(li.dw_time) as u64
    }
}

/// پروسه‌های WebView2 که زیرمجموعهٔ همین برنامه‌اند (browser → gpu/utility → renderer).
pub fn webview_pids() -> Vec<u32> {
    let me = std::process::id();
    let all = processes();
    let mut kids: Vec<u32> = Vec::new();
    let mut frontier: Vec<u32> = vec![me];
    for _ in 0..6 {
        let mut next: Vec<u32> = Vec::new();
        for p in &all {
            if !p.name.to_ascii_lowercase().starts_with("msedgewebview2") {
                continue;
            }
            if frontier.contains(&p.ppid) && !kids.contains(&p.pid) {
                kids.push(p.pid);
                next.push(p.pid);
            }
        }
        if next.is_empty() {
            break;
        }
        frontier = next;
    }
    kids
}

/// working set همهٔ پروسه‌های WebView2 را خالی می‌کند (صفحات به دیسک می‌روند و
/// در نخستین نقاشی دوباره خوانده می‌شوند). فقط در حالت idle صدا زده می‌شود.
pub fn trim_webview_memory() -> (usize, u64, u64) {
    let pids = webview_pids();
    if pids.is_empty() {
        return (0, 0, 0);
    }
    let before: u64 = processes()
        .iter()
        .filter(|p| pids.contains(&p.pid))
        .map(|p| p.working_set)
        .sum();
    let mut n = 0usize;
    for pid in &pids {
        unsafe {
            /* PROCESS_SET_QUOTA(0x100) | PROCESS_QUERY_INFORMATION(0x400) */
            let h = OpenProcess(0x0100 | 0x0400, 0, *pid);
            if h != 0 && h != -1 {
                if EmptyWorkingSet(h) != 0 {
                    n += 1;
                }
                CloseHandle(h);
            }
        }
    }
    let after: u64 = processes()
        .iter()
        .filter(|p| pids.contains(&p.pid))
        .map(|p| p.working_set)
        .sum();
    (n, before, after)
}

/// فهرست زندهٔ پروسه‌ها با زمان CPU و مصرف حافظه (واحد زمان: ۱۰۰ns).
pub fn processes() -> Vec<ProcInfo> {
    let mut out: Vec<ProcInfo> = Vec::new();
    unsafe {
        /* TH32CS_SNAPPROCESS = 0x2 */
        let snap = CreateToolhelp32Snapshot(0x0000_0002, 0);
        if snap == -1 || snap == 0 {
            return out;
        }
        let mut pe: ProcessEntry32W = std::mem::zeroed();
        pe.dw_size = std::mem::size_of::<ProcessEntry32W>() as u32;
        if Process32FirstW(snap, &mut pe) != 0 {
            loop {
                let end = pe.sz_exe_file.iter().position(|c| *c == 0).unwrap_or(pe.sz_exe_file.len());
                let name = String::from_utf16_lossy(&pe.sz_exe_file[..end]);
                let pid = pe.th32_process_id;
                let mut ws: u64 = 0;
                let mut ut: u64 = 0;
                let mut kt: u64 = 0;
                /* PROCESS_QUERY_LIMITED_INFORMATION = 0x1000 */
                let h = OpenProcess(0x1000, 0, pid);
                if h != 0 && h != -1 {
                    let mut c = FileTimeRaw::default();
                    let mut e = FileTimeRaw::default();
                    let mut k = FileTimeRaw::default();
                    let mut u = FileTimeRaw::default();
                    if GetProcessTimes(h, &mut c, &mut e, &mut k, &mut u) != 0 {
                        ut = u.val();
                        kt = k.val();
                    }
                    let mut mc: ProcessMemoryCounters = std::mem::zeroed();
                    mc.cb = std::mem::size_of::<ProcessMemoryCounters>() as u32;
                    if K32GetProcessMemoryInfo(h, &mut mc, mc.cb) != 0 {
                        ws = mc.working_set_size as u64;
                    }
                    CloseHandle(h);
                }
                if !name.is_empty() {
                    out.push(ProcInfo {
                        pid,
                        ppid: pe.th32_parent_process_id,
                        name,
                        threads: pe.cnt_threads,
                        working_set: ws,
                        user_time: ut,
                        kernel_time: kt,
                    });
                }
                if Process32NextW(snap, &mut pe) == 0 {
                    break;
                }
            }
        }
        CloseHandle(snap);
    }
    out
}
