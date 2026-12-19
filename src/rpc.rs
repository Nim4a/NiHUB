// Loopback RPC + asset server.
//
// Why a real HTTP server: legacy gadget code makes *synchronous* calls
// (WScript.Shell.Run, FileSystemObject.OpenTextFile, ...) and the browser has no
// other way to block on the host. A localhost endpoint is the smallest thing that
// works, it is token-gated, and it also gives us a place to serve gadget assets
// and icons from. Nothing on this server is reachable outside 127.0.0.1.

use crate::store::Store;
use crate::win;
use std::io::{Read, Write};
use std::net::{TcpListener, TcpStream};
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::Arc;
use tao::event_loop::EventLoopProxy;

pub const MANAGER_HTML: &str = include_str!("../assets/manager.html");

#[derive(Clone)]
pub struct Ctx {
    pub token: String,
    pub port: u16,
    pub store: Arc<Store>,
    pub proxy: EventLoopProxy<crate::UserEvent>,
    /// id -> (dir, role) for windows that are currently open
    pub open: Arc<std::sync::Mutex<std::collections::HashMap<String, String>>>,
}

static THREAD_NO: AtomicUsize = AtomicUsize::new(0);

pub fn start(store: Arc<Store>, proxy: EventLoopProxy<crate::UserEvent>, open: Arc<std::sync::Mutex<std::collections::HashMap<String, String>>>) -> std::io::Result<Ctx> {
    let listener = TcpListener::bind("127.0.0.1:0")?;
    let port = listener.local_addr()?.port();
    let token = format!(
        "{}{}{}",
        std::process::id(),
        port,
        std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map(|d| d.subsec_nanos())
            .unwrap_or(0)
    );
    // ابزارهای بیرونی/تست: پورت و توکن این نمونه را روی دیسک می‌گذاریم
    let _ = std::fs::write(
        crate::store::appdata_dir().join("rpc.txt"),
        format!("{}\n{}", port, token),
    );
    let ctx = Ctx {
        token,
        port,
        store,
        proxy,
        open,
    };
    let c = ctx.clone();
    std::thread::spawn(move || {
        for stream in listener.incoming() {
            if let Ok(s) = stream {
                let c = c.clone();
                let n = THREAD_NO.fetch_add(1, Ordering::Relaxed);
                let _ = std::thread::Builder::new().name(format!("gh-rpc-{}", n)).spawn(move || {
                    let _ = serve(c, s);
                });
            }
        }
    });
    Ok(ctx)
}

fn serve(ctx: Ctx, mut s: TcpStream) -> std::io::Result<()> {
    let _ = s.set_read_timeout(Some(std::time::Duration::from_secs(20)));
    let _ = s.set_write_timeout(Some(std::time::Duration::from_secs(20)));

    // ---- read request head ----
    let mut buf: Vec<u8> = Vec::with_capacity(8192);
    let mut tmp = [0u8; 4096];
    let head_end;
    loop {
        let n = match s.read(&mut tmp) {
            Ok(0) => return Ok(()),
            Ok(n) => n,
            Err(_) => return Ok(()),
        };
        buf.extend_from_slice(&tmp[..n]);
        if let Some(i) = find(&buf, b"\r\n\r\n") {
            head_end = i + 4;
            break;
        }
        if buf.len() > 1 << 20 {
            return Ok(());
        }
    }
    let head = String::from_utf8_lossy(&buf[..head_end]).to_string();
    let mut lines = head.split("\r\n");
    let req_line = lines.next().unwrap_or("").to_string();
    let mut parts = req_line.split_whitespace();
    let method = parts.next().unwrap_or("GET").to_ascii_uppercase();
    let target = parts.next().unwrap_or("/").to_string();

    let mut content_len = 0usize;
    let mut referer = String::new();
    for l in lines {
        let l = l.trim();
        if l.is_empty() {
            continue;
        }
        if let Some(v) = l.to_ascii_lowercase().strip_prefix("content-length:") {
            content_len = v.trim().parse().unwrap_or(0);
        }
        if let Some(v) = l.to_ascii_lowercase().strip_prefix("referer:") {
            referer = v.trim().to_string();
        }
    }
    let mut body: Vec<u8> = buf[head_end..].to_vec();
    while body.len() < content_len {
        match s.read(&mut tmp) {
            Ok(0) => break,
            Ok(n) => body.extend_from_slice(&tmp[..n]),
            Err(_) => break,
        }
    }

    let (path, query) = split_target(&target);
    let q = parse_query(&query);
    let token = q.get("t").cloned().unwrap_or_default();
    /* لاگِ هر درخواست = ~۲۴۰KB/min و یک باز/بستهٔ فایل به‌ازای هر RPC. پول‌های
       پرس‌وجو (settings.get و همتایانش) سکوت می‌شوند؛ هر RPC دیگری، خطا، و هر
       رویدادِ بوت (لاگ‌شده از خودِ main.rs) ثبت می‌شود. */
    if path == "/rpc" {
        let b: String = String::from_utf8_lossy(&body).chars().take(180).collect();
        if !b.contains("\"settings.get\"") && !b.contains("machine.perf") && !b.contains("audio.volume.get")
            && !b.contains("machine.net") && !b.contains("machine.gpu") && !b.contains("machine.os")
            && !b.contains("machine.procs") && !b.contains("dbg.boot")
        {
            rlog(&format!("{} {} (q={})", method, path, query));
            rlog(&format!("  rpc-body={}", b));
        }
    } else if method != "GET" || /* درخواست‌های غیرعادی */ path.contains("403") || path.contains("404") {
        rlog(&format!("{} {} (q={})", method, path, query));
    }

    if method == "OPTIONS" {
        return respond(&mut s, 204, "text/plain", b"", true);
    }

    if path == "/rpc" {
        if token != ctx.token {
            return respond(&mut s, 403, "application/json", b"{\"e\":\"forbidden\"}", true);
        }
        let req: serde_json::Value = serde_json::from_slice(&body).unwrap_or(serde_json::Value::Null);
        let reply = match std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| dispatch(&ctx, &req))) {
            Ok(v) => v,
            Err(_) => {
                rlog("PANIC in dispatch");
                serde_json::json!({ "e": "internal error" })
            }
        };
        let out = serde_json::to_vec(&serde_json::json!({ "v": reply })).unwrap_or_else(|_| b"{\"v\":null}".to_vec());
        return respond(&mut s, 200, "application/json", &out, true);
    }

    if path == "/m/manager.html" || path == "/manager" {
        if token != ctx.token {
            return respond(&mut s, 403, "text/plain", b"forbidden", true);
        }
        return respond(&mut s, 200, "text/html; charset=utf-8", MANAGER_HTML.as_bytes(), true);
    }

    // UI fonts — shipped inside the binary so the manager looks the same on a
    // machine that never had Vazirmatn installed.
    if let Some(f) = path.strip_prefix("/m/font/") {
        if token != ctx.token {
            return respond(&mut s, 403, "text/plain", b"forbidden", true);
        }
        let bytes: &[u8] = match f {
            "regular.ttf" => include_bytes!("../assets/fonts/regular.ttf"),
            "medium.ttf" => include_bytes!("../assets/fonts/medium.ttf"),
            "bold.ttf" => include_bytes!("../assets/fonts/bold.ttf"),
            _ => return respond(&mut s, 404, "text/plain", b"not found", true),
        };
        return respond(&mut s, 200, "font/ttf", bytes, true);
    }

    if path == "/ico" || path == "/file" {
        if token != ctx.token {
            return respond(&mut s, 403, "text/plain", b"forbidden", true);
        }
        let p = percent_decode(q.get("p").map(|s| s.as_str()).unwrap_or(""));
        match std::fs::read(&p) {
            Ok(bytes) => {
                let ct = mime(&p);
                return respond(&mut s, 200, ct, &bytes, true);
            }
            Err(_) => return respond(&mut s, 404, "text/plain", b"not found", true),
        }
    }

    // Gadget pages: /g/<id>/<file> — served from the folder registered for that
    // id. This is the entry point for a legacy gadget window (the referer rule
    // below cannot serve the first navigation, because there is no referer yet).
    if let Some(rest) = path.strip_prefix("/g/") {
        // Token-in-path: /g/<token>/<id>/<file>. Relative assets (css, images,
        // js) resolve against this URL and therefore carry the token for free —
        // unlike the old `?t=` form, whose query string every subresource
        // request dropped, so gadget.css / images all came back 403.
        let (first, tail) = match rest.split_once('/') {
            Some((a, b)) => (a.to_string(), b.to_string()),
            None => (rest.to_string(), String::new()),
        };
        let tok_in_path = first == ctx.token;
        let rest = if tok_in_path { tail } else { rest.to_string() };
        let (gid, rel) = match rest.split_once('/') {
            Some((a, b)) => (a.to_string(), b.to_string()),
            None => (rest.to_string(), String::new()),
        };
        // The old forms stay valid: `?t=` on the page URL itself, or a referer
        // pointing at the same gadget on this server.
        if !tok_in_path && token != ctx.token {
            let same_gadget = referer_host_gadget(&referer).map(|(g, _)| g == gid).unwrap_or(false);
            if !same_gadget {
                rlog(&format!("403 /g/ gid={} ref={:?}", gid, referer));
                return respond(&mut s, 403, "text/plain", b"forbidden", true);
            }
        }
        let mut dir = ctx.open.lock().ok().and_then(|m| m.get(&gid).cloned());
        /* اگر پنجرهٔ فرعی (فلای‌اوت/تنظیمات) ساختش شکست بخورد، میزبان ممکن
           است ورودیِ این نقشه را پاک کرده باشد و آن‌وقت همهٔ تصویرها/سی‌اس‌اس
           گجتِ اصلی ۴۰۴ می‌شوند (دقیقاً همان تجربهٔ «Auto Shutdown خراب شد»).
           پس اگر ورودی نبود، پوشه را از خودِ استور پیدا کن. */
        if dir.is_none() {
            let p = ctx
                .store
                .snapshot()
                .installed
                .iter()
                .find(|e| e.id == gid)
                .map(|e| e.path.clone());
            if let Some(p) = p {
                let (d, _) = crate::scan::resolve_html(&p);
                dir = Some(d.to_string_lossy().to_string());
            }
        }
        if let Some(dir) = dir {
            let relp = percent_decode(if rel.is_empty() { "gadget.html" } else { &rel });
            if !relp.contains("..") {
                let full = std::path::Path::new(&dir).join(relp.replace('/', "\\"));
                if let Ok(bytes) = std::fs::read(&full) {
                    let ct = mime(&full.to_string_lossy());
                    return respond(&mut s, 200, ct, &bytes, true);
                }
                // نام پیش‌فرض ممکن است در این گجت وجود نداشته باشد (مثلاً مانیفست
                // `kalender.html` را اعلام کرده) → فایل اصلی مانیفست را سرو کن.
                let (_, main) = crate::scan::resolve_html(&dir);
                /* فالبکِ HTML فقط برای درخواست‌های HTML است؛ وگرنه تصویرِ ناموجود
                   (مثل images/clockR.png در AutoShutdown) به‌جای ۴۰۴ کد ۲۰۰ با
                   بدنهٔ HTML می‌گرفت و مرورگر به‌جای «تصویرِ گم‌شده» HTML را
                   می‌کشید داخل <img>. */
                let html_req = match std::path::Path::new(&relp)
                    .extension()
                    .and_then(|e| e.to_str())
                {
                    None => true,
                    Some(e) => {
                        let e = e.to_ascii_lowercase();
                        e == "html" || e == "htm"
                    }
                };
                if html_req && main != relp {
                    let alt = std::path::Path::new(&dir).join(main.replace('/', "\\"));
                    if let Ok(bytes) = std::fs::read(&alt) {
                        rlog(&format!("serve:html_fallback {} -> {}", relp, main));
                        let ct = mime(&alt.to_string_lossy());
                        return respond(&mut s, 200, ct, &bytes, true);
                    }
                }
            }
        }
        return respond(&mut s, 404, "text/plain", b"not found", true);
    }

    // Anything else: resolve inside the gadget folder of the referring webview.
    if let Some((gid, _rest)) = referer_host_gadget(&referer) {
        if let Ok(dir) = lookup_gadget_dir(dir_of(&ctx, &referer, &gid)) {
            let relp = percent_decode(path.trim_start_matches('/'));
            if !relp.contains("..") {
                let full = std::path::Path::new(&dir).join(relp.replace('/', "\\"));
                if let Ok(bytes) = std::fs::read(&full) {
                    let ct = mime(&full.to_string_lossy());
                    return respond(&mut s, 200, ct, &bytes, true);
                }
            }
        }
    }
    respond(&mut s, 404, "text/plain", b"not found", true)
}

/// id extracted from a `http://127.0.0.1:port/g/<id>/...` referer, if present.
fn referer_host_gadget(referer: &str) -> Option<(String, String)> {
    let after = referer.split("://").nth(1)?.split('/').skip(0).collect::<Vec<_>>();
    let mut it = after.iter();
    let _host = it.next()?;
    let seg1 = it.next().copied().unwrap_or("");
    if seg1 == "g" {
        let id = it.next().copied().unwrap_or("");
        let rest = it.map(|s| *s).collect::<Vec<_>>().join("/");
        if !id.is_empty() {
            return Some((id.to_string(), rest));
        }
    }
    None
}

fn dir_of(ctx: &Ctx, _referer: &str, id: &str) -> String {
    if let Ok(m) = ctx.open.lock() {
        if let Some(d) = m.get(id) {
            return d.clone();
        }
    }
    String::new()
}

fn lookup_gadget_dir(d: String) -> Result<String, ()> {
    if d.is_empty() { Err(()) } else { Ok(d) }
}

fn find(hay: &[u8], needle: &[u8]) -> Option<usize> {
    hay.windows(needle.len()).position(|w| w == needle)
}

fn split_target(t: &str) -> (String, String) {
    match t.find('?') {
        Some(i) => (percent_decode(&t[..i]), t[i + 1..].to_string()),
        None => (percent_decode(t), String::new()),
    }
}

fn parse_query(q: &str) -> std::collections::HashMap<String, String> {
    let mut m = std::collections::HashMap::new();
    for pair in q.split('&') {
        if pair.is_empty() {
            continue;
        }
        match pair.find('=') {
            Some(i) => {
                m.insert(pair[..i].to_string(), percent_decode(&pair[i + 1..]));
            }
            None => {
                m.insert(pair.to_string(), String::new());
            }
        }
    }
    m
}

pub fn percent_decode(s: &str) -> String {
    let b: Vec<u8> = s.as_bytes().to_vec();
    let mut out: Vec<u8> = Vec::with_capacity(b.len());
    let mut i = 0;
    while i < b.len() {
        if b[i] == b'%' && i + 2 < b.len() {
            let hi = (b[i + 1] as char).to_digit(16);
            let lo = (b[i + 2] as char).to_digit(16);
            if let (Some(h), Some(l)) = (hi, lo) {
                out.push((h * 16 + l) as u8);
                i += 3;
                continue;
            }
        }
        if b[i] == b'+' {
            out.push(b' ');
        } else {
            out.push(b[i]);
        }
        i += 1;
    }
    String::from_utf8_lossy(&out).to_string()
}

pub fn percent_encode(s: &str) -> String {
    let mut out = String::with_capacity(s.len() * 3);
    for b in s.as_bytes() {
        let c = *b as char;
        if c.is_ascii_alphanumeric() || "-_.~/".contains(c) {
            out.push(c);
        } else {
            out.push_str(&format!("%{:02X}", b));
        }
    }
    out
}

fn mime(p: &str) -> &'static str {
    let e = p.rsplit('.').next().unwrap_or("").to_ascii_lowercase();
    match e.as_str() {
        "html" | "htm" => "text/html; charset=utf-8",
        "js" | "mjs" => "application/javascript; charset=utf-8",
        "css" => "text/css; charset=utf-8",
        "json" => "application/json",
        "xml" => "text/xml; charset=utf-8",
        "png" => "image/png",
        "jpg" | "jpeg" => "image/jpeg",
        "gif" => "image/gif",
        "webp" => "image/webp",
        "svg" => "image/svg+xml",
        "ico" => "image/x-icon",
        "bmp" => "image/bmp",
        "woff" => "font/woff",
        "woff2" => "font/woff2",
        "ttf" => "font/ttf",
        "otf" => "font/otf",
        "mp3" => "audio/mpeg",
        "wav" => "audio/wav",
        "mp4" => "video/mp4",
        "txt" | "log" | "ini" | "cfg" => "text/plain; charset=utf-8",
        _ => "application/octet-stream",
    }
}

/// از پروسهٔ دیگری (نصب‌کننده) از هابِ در حال اجرا می‌خواهد تمیز بسته شود.
/// آدرس و توکن از `%APPDATA%\GadgetHub\rpc.txt` خوانده می‌شود (خط اول پورت، خط دوم توکن).
pub fn request_quit() -> bool {
    use std::io::Write;
    let txt = match std::fs::read_to_string(crate::store::appdata_dir().join("rpc.txt")) {
        Ok(t) => t,
        Err(_) => return false,
    };
    let mut it = txt.split_whitespace();
    let (port, token) = match (it.next(), it.next()) {
        (Some(p), Some(t)) => (p.to_string(), t.to_string()),
        _ => return false,
    };
    let addr: std::net::SocketAddr = match format!("127.0.0.1:{}", port).parse() {
        Ok(a) => a,
        Err(_) => return false,
    };
    let mut s = match std::net::TcpStream::connect_timeout(&addr, std::time::Duration::from_millis(1500)) {
        Ok(s) => s,
        Err(_) => return false,
    };
    let body = r#"{"fn":"mgr.quit","id":"","args":[]}"#;
    let req = format!(
        "POST /rpc?t={} HTTP/1.1\r\nHost: 127.0.0.1\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
        token,
        body.len(),
        body
    );
    s.write_all(req.as_bytes()).is_ok()
}

/// دیباگ: درخواستها را در `Z:\hermes\logs\gadget-hub-req.log` ثبت میکند.
///
/// دو محدودیت مهم: (۱) رشتههای پرتکرارِ نظرسنجی (machine.perf هر ثانیه
/// چند بار) فایل را در چند روز به صدها مگابایت میرساندند، پس لاگ نمیشوند؛
/// (۲) هیچوقت روی C: نوشته نمیشود (قاعدهٔ این ماشین) و فایل بالای ۸MB
/// خودش چرخش میکند.
pub fn rlog(line: &str) {
    use std::io::Write;
    use std::sync::Mutex;
    if line.contains("machine.perf") {
        return;
    }
    static W: std::sync::OnceLock<Mutex<Option<std::fs::File>>> = std::sync::OnceLock::new();
    let cell = W.get_or_init(|| Mutex::new(None));
    let mut g = match cell.lock() {
        Ok(v) => v,
        Err(_) => return,
    };
    if g.is_none() {
        let dir = std::path::PathBuf::from("Z:\\hermes\\logs");
        let p = if std::fs::create_dir_all(&dir).is_ok() {
            dir.join("gadget-hub-req.log")
        } else {
            crate::store::appdata_dir().join("req.log")
        };
        if let Ok(m) = std::fs::metadata(&p) {
            if m.len() > 8 * 1024 * 1024 {
                let _ = std::fs::remove_file(&p);
            }
        }
        *g = std::fs::OpenOptions::new().create(true).append(true).open(p).ok();
    }
    if let Some(f) = g.as_mut() {
        let _ = writeln!(f, "{} {}", now_ms(), line);
        /* دوره‌ای (هر ~۵۰۰ خط) فلش کن؛ هر خط یعنی یک syscallِ دیسک */
        static N: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(0);
        if N.fetch_add(1, std::sync::atomic::Ordering::Relaxed) % 64 == 0 {
            let _ = f.flush();
        }
    }
}

fn now_ms() -> u128 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis())
        .unwrap_or(0)
}

/// `System.Shell.drive(letter)` payload, shaped like the sidebar's WMI object.
fn drive_json(d: &win::DriveInfo) -> serde_json::Value {
    serde_json::json!({
        "driveType": d.kind,
        "volumeLabel": d.label,
        "freeSpace": d.free_mb,
        "totalSize": d.total_mb,
        "isReady": d.total_mb > 0,
        "format": d.fs,
        "name": d.letter,
        "path": d.letter
    })
}

fn respond(s: &mut TcpStream, status: u16, ct: &str, body: &[u8], cors: bool) -> std::io::Result<()> {
    // Legacy gadgets ship UTF-16 html/css/js (with a BOM) while we advertise
    // utf-8 in Content-Type — Chromium honours the header over the BOM, so any
    // non-ASCII text (Persian labels, «°») came out as mojibake. Transcode here
    // once, for every text response.
    if let Some(v) = to_utf8(ct, body) {
        return respond_raw(s, status, ct, &v, cors);
    }
    respond_raw(s, status, ct, body, cors)
}

/// UTF-16 (LE/BE, BOM-prefixed) text bodies → UTF-8. `None` when nothing to do.
fn to_utf8(ct: &str, body: &[u8]) -> Option<Vec<u8>> {
    let texty = ct.starts_with("text/")
        || ct.starts_with("application/javascript")
        || ct.starts_with("image/svg");
    if !texty || body.len() < 2 {
        return None;
    }
    let u: Vec<u16> = if body[0] == 0xFF && body[1] == 0xFE {
        body[2..].chunks_exact(2).map(|c| u16::from_le_bytes([c[0], c[1]])).collect()
    } else if body[0] == 0xFE && body[1] == 0xFF {
        body[2..].chunks_exact(2).map(|c| u16::from_be_bytes([c[0], c[1]])).collect()
    } else {
        return None;
    };
    Some(String::from_utf16_lossy(&u).into_bytes())
}

fn respond_raw(s: &mut TcpStream, status: u16, ct: &str, body: &[u8], cors: bool) -> std::io::Result<()> {
    let reason = match status {
        200 => "OK",
        204 => "No Content",
        403 => "Forbidden",
        404 => "Not Found",
        500 => "Internal Server Error",
        _ => "OK",
    };
    let mut h = format!(
        "HTTP/1.1 {} {}\r\nContent-Type: {}\r\nContent-Length: {}\r\nConnection: close\r\nCache-Control: no-store\r\n",
        status, reason, ct, body.len()
    );
    if cors {
        h.push_str("Access-Control-Allow-Origin: *\r\nAccess-Control-Allow-Headers: *\r\nAccess-Control-Allow-Methods: POST, GET, OPTIONS\r\n");
    }
    h.push_str("\r\n");
    s.write_all(h.as_bytes())?;
    if status != 204 {
        s.write_all(body)?;
    }
    s.flush()
}

/* ------------------------------------------------------------------ */
/* dispatch: everything the shim can call                              */
/* ------------------------------------------------------------------ */

fn a_str(v: &serde_json::Value, i: usize) -> String {
    v.get(i).map(|x| match x {
        serde_json::Value::String(s) => s.clone(),
        serde_json::Value::Null => String::new(),
        other => other.to_string(),
    }).unwrap_or_default()
}
fn a_int(v: &serde_json::Value, i: usize) -> i64 {
    v.get(i).map(|x| match x {
        serde_json::Value::Number(n) => n.as_i64().unwrap_or(0),
        serde_json::Value::String(s) => s.trim().parse().unwrap_or(0),
        serde_json::Value::Bool(b) => if *b { 1 } else { 0 },
        _ => 0,
    }).unwrap_or(0)
}

pub fn dispatch(ctx: &Ctx, req: &serde_json::Value) -> serde_json::Value {
    use serde_json::{json, Value};
    let func = req.get("fn").and_then(|v| v.as_str()).unwrap_or("").to_string();
    let id = req.get("id").and_then(|v| v.as_str()).unwrap_or("").to_string();
    let args = req.get("args").cloned().unwrap_or(Value::Array(vec![]));

    match func.as_str() {
        /* ---------- settings ---------- */
        "settings.get" => ctx.store.get_setting(&id, &a_str(&args, 0)).unwrap_or(Value::Null),
        "settings.set" => {
            let k = a_str(&args, 0);
            let v = args.get(1).cloned().unwrap_or(Value::Null);
            ctx.store.set_setting(&id, &k, v);
            Value::Bool(true)
        }
        "settings.all" => ctx.store.all_settings(&id),
        "settings.forget" => {
            ctx.store.update(|d| { d.gsettings.remove(&id); });
            Value::Bool(true)
        }

        /* ---------- files ---------- */
        "file.read" => {
            let p = a_str(&args, 0);
            let mut bytes = std::fs::read(&p).unwrap_or_default();
            if bytes.starts_with(&[0xEF, 0xBB, 0xBF]) { bytes.drain(0..3); }
            if bytes.len() > 4 && bytes.starts_with(&[0xFF, 0xFE]) {
                let u16s: Vec<u16> = bytes[2..].chunks_exact(2).map(|c| u16::from_le_bytes([c[0], c[1]])).collect();
                return Value::String(String::from_utf16_lossy(&u16s));
            }
            if bytes.len() > 4 && bytes.starts_with(&[0xFE, 0xFF]) {
                let u16s: Vec<u16> = bytes[2..].chunks_exact(2).map(|c| u16::from_be_bytes([c[0], c[1]])).collect();
                return Value::String(String::from_utf16_lossy(&u16s));
            }
            Value::String(String::from_utf8_lossy(&bytes).to_string())
        }
        "file.write" => {
            let p = a_str(&args, 0);
            let s = a_str(&args, 1);
            if let Some(par) = std::path::Path::new(&p).parent() {
                let _ = std::fs::create_dir_all(par);
            }
            Value::Bool(std::fs::write(&p, s.as_bytes()).is_ok())
        }
        "file.exists" => Value::Bool(std::path::Path::new(&a_str(&args, 0)).is_file()),
        "file.size" => Value::Number(std::fs::metadata(a_str(&args, 0)).map(|m| m.len()).unwrap_or(0).into()),
        "file.delete" => Value::Bool(std::fs::remove_file(a_str(&args, 0)).is_ok()),
        "file.copy" => {
            let (a, b) = (a_str(&args, 0), a_str(&args, 1));
            let ow = a_int(&args, 2) != 0;
            let dst = if std::path::Path::new(&b).is_dir() {
                std::path::Path::new(&b).join(std::path::Path::new(&a).file_name().unwrap_or_default())
            } else { std::path::PathBuf::from(&b) };
            if !ow && dst.exists() { return Value::Bool(false); }
            Value::Bool(std::fs::copy(&a, &dst).is_ok())
        }
        "file.move" => Value::Bool(std::fs::rename(a_str(&args, 0), a_str(&args, 1)).is_ok()),
        "file.absolute" => {
            let p = a_str(&args, 0);
            Value::String(std::fs::canonicalize(&p).map(|q| q.to_string_lossy().to_string()).unwrap_or(p))
        }
        "dir.list" => {
            let p = a_str(&args, 0);
            let what = a_str(&args, 1);
            let mut files: Vec<String> = Vec::new();
            let mut dirs: Vec<String> = Vec::new();
            if let Ok(rd) = std::fs::read_dir(&p) {
                for e in rd.flatten() {
                    let path = e.path().to_string_lossy().to_string();
                    if e.path().is_dir() { dirs.push(path); } else { files.push(path); }
                }
            }
            files.sort();
            dirs.sort();
            let pick = if what == "files" { files } else if what == "folders" { dirs } else { [files, dirs].concat() };
            json!(pick)
        }
        "dir.exists" => Value::Bool(std::path::Path::new(&a_str(&args, 0)).is_dir()),
        "dir.create" => Value::Bool(std::fs::create_dir_all(a_str(&args, 0)).is_ok()),
        "dir.delete" => Value::Bool(std::fs::remove_dir_all(a_str(&args, 0)).is_ok()),
        "dir.copy" | "dir.move" => Value::Bool(false),
        "specialFolder" => Value::String(win::special_folder(a_int(&args, 0) as i32)),
        "specialFolderName" => Value::String(win::special_folder_name(&a_str(&args, 0))),

        /* ---------- shell ---------- */
        /* ---------- clipboard (for the native clipboard gadget) ---------- */
        "clip.get" => Value::String(win::clip_get_text()),
        "clip.set" => Value::Bool(win::clip_set_text(&a_str(&args, 0))),
        "clip.seq" => json!(win::clip_seq()),
        "clip.img" => match win::clip_image() {
            Some((k, b, w, h)) => json!({ "kind": k, "data": b, "w": w, "h": h }),
            None => Value::Null,
        },
        "clip.savepng" => Value::Bool(win::clip_save_png(&a_str(&args, 0), &a_str(&args, 1))),
        "clip.setimg" => Value::Bool(win::clip_set_image(&a_str(&args, 0))),
        "clip.rmimg" => Value::Bool(win::clip_rm_image(&a_str(&args, 0))),
        "clip.stats" => { let (n, b) = win::clip_stats(); json!({ "n": n, "bytes": b }) }

        "shell.open" => { win::shell_open(&a_str(&args, 0), a_int(&args, 1) != 0); Value::Bool(true) }
        "shell.run" => {
            let r = win::shell_run(&a_str(&args, 0), a_int(&args, 2) != 0);
            json!({ "pid": r.1, "code": r.0 })
        }
        "shell.exec" => {
            let cmd = a_str(&args, 0);
            let out = win::shell_capture(&cmd);
            json!({ "out": out.0, "err": out.1, "code": out.2, "pid": 0 })
        }
        "shell.popup" => { win::message_box(&a_str(&args, 0), &a_str(&args, 2), a_int(&args, 3) as u32); json!(1) }
        "shell.chooseFile" => Value::String(win::open_file_dialog(&a_str(&args, 0), &a_str(&args, 1), a_int(&args, 2) != 0).unwrap_or_default()),
        "shell.saveFile" => Value::String(win::save_file_dialog(&a_str(&args, 0), &a_str(&args, 1), &a_str(&args, 2)).unwrap_or_default()),
        "env.get" => Value::String(std::env::var(a_str(&args, 0)).unwrap_or_default()),
        "env.expand" => Value::String(win::expand_env(&a_str(&args, 0))),
        "reg.read" => match win::reg_read(&a_str(&args, 0)) { Some(s) => Value::String(s), None => Value::Null },
        "reg.write" => { win::reg_write(&a_str(&args, 0), &a_str(&args, 1)); Value::Bool(true) }
        "reg.delete" => { win::reg_delete(&a_str(&args, 0)); Value::Bool(true) }

        /* ---------- drives (System.Shell.drive) ---------- */
        "shell.drive" => drive_json(&win::drive_info(&a_str(&args, 0))),
        "shell.drives" => Value::Array(win::logical_drives().iter().map(drive_json).collect()),

        /* ---------- machine ---------- */
        "net.computer" => Value::String(std::env::var("COMPUTERNAME").unwrap_or_else(|_| "PC".into())),
        "net.user" => Value::String(std::env::var("USERNAME").unwrap_or_else(|_| "user".into())),
        "net.domain" => Value::String(std::env::var("USERDOMAIN").unwrap_or_else(|_| ".".into())),
        /* ── اکشن‌های برق با کدِ خروجِ واقعی ──────────────────────────────
           گجت AutoShutdown قبلاً `WScript.Shell.Run` می‌زد و کدِ خروج را
           نمی‌دید؛ اگر ویندوز ه هایبرنیت را خاموش کرده باشد، `shutdown -h`
           بی‌صدا شکست می‌خورد و کاربر فکر می‌کرد دکمه کار نمی‌کند. حالا
           نتیجه (ok/code/err) به صفحه برمی‌گردد تا پیام بدهد. */
        "power.can" => Value::Bool(win::hibernate_available()),
        "power.run" => {
            let kind = a_str(&args, 0).to_lowercase();
            let cmd = match kind.as_str() {
                "shutdown" => "shutdown /s /f /t 0",
                "restart" => "shutdown /r /f /t 0",
                "logoff" => "shutdown /l /f",
                "hibernate" => "shutdown /h /f",
                "sleep" => "rundll32.exe powrprof.dll,SetSuspendState 0,1,0",
                "lock" => "rundll32.exe user32.dll,LockWorkStation",
                _ => "",
            };
            if cmd.is_empty() {
                json!({"ok": false, "code": -1, "err": "unknown action"})
            } else if kind == "hibernate" && !win::hibernate_available() {
                json!({"ok": false, "code": -2, "err": "hibernate is not enabled on this PC"})
            } else {
                let st = std::process::Command::new("cmd").args(["/C", cmd]).status();
                match st {
                    Ok(s) => json!({"ok": s.success(), "code": s.code().unwrap_or(-1)}),
                    Err(e) => json!({"ok": false, "code": -3, "err": e.to_string()}),
                }
            }
        }
        /* نمایشگر را خاموش کن (با هر ورودی روشن می‌شود). */
        "display.off" => {
            win::display_off();
            Value::Bool(true)
        }
        "machine.os" => Value::String(win::os_version()),
        /* یک اسنپ‌شات از همهٔ Win32_* هایی که فلای‌اوت‌های سایدبار می‌پرسند.
           بدون این، هر فیلدی که شیم پاسخ نمی‌داد در فلای‌اوت به‌صورت
           رشتهٔ «undefined» چاپ می‌شد. */
        "machine.sysinfo" => {
            let s = win::sysinfo();
            json!({
                "osName": s.os_name, "osVersion": s.os_version, "osBuild": s.os_build,
                "osArch": s.os_arch, "osSerial": s.os_serial, "osInstall": s.os_install,
                "osBoot": s.os_boot, "csd": s.csd,
                "cpuName": s.cpu_name, "cpuVendor": s.cpu_vendor, "cpuId": s.cpu_id,
                "cpuCaption": s.cpu_caption,
                "cpuCores": s.cpu_cores, "cpuLogical": s.cpu_logical, "cpuMhz": s.cpu_mhz,
                "cpuExt": s.cpu_ext, "cpuL2": s.cpu_l2, "cpuL3": s.cpu_l3,
                "cpuVoltage": s.cpu_voltage,
                "boardVendor": s.board_vendor, "boardProduct": s.board_product,
                "boardVersion": s.board_version, "boardSerial": s.board_serial,
                "biosVendor": s.bios_vendor, "biosSerial": s.bios_serial, "biosVersion": s.bios_version, "biosDate": s.bios_date,
                "sysVendor": s.sys_vendor, "sysProduct": s.sys_product,
                "sysVersion": s.sys_version, "sysType": s.sys_type,
                "host": s.host, "user": s.user, "processes": s.processes
            })
        }
        "machine.mem" => Value::Number(win::total_memory().into()),
        /* فهرست پروسه‌ها برای شبیه‌ساز WMI در شیم (TopFive10 و مشابه‌ها):
           Win32_Process را از همین داده می‌سازیم. */
        "machine.procs" => {
            let list: Vec<Value> = win::processes()
                .into_iter()
                .map(|p| {
                    json!({
                        "id": p.pid,
                        "name": p.name,
                        "threads": p.threads,
                        "workingSet": p.working_set,
                        "userTime": p.user_time,
                        "kernelTime": p.kernel_time
                    })
                })
                .collect();
            Value::Array(list)
        }
        "machine.cpu" => Value::String(win::cpu_name()),
        /* ---------- master volume (volume gadget) ---------- */
        "audio.volume.get" => match crate::audio::get() {
            Ok((v, m)) => json!({ "v": v, "mute": m }),
            Err(e) => json!({ "v": null, "err": e }),
        },
        "audio.probe" => Value::String(crate::audio::probe()),
        "audio.device" => match crate::audio::device_name() {
            Some(n) => Value::String(n),
            None => Value::Null,
        },
        "audio.volume.set" => {
            let v = args.get(0).and_then(|x| x.as_u64()).unwrap_or(0) as u32;
            match crate::audio::set(v) {
                Ok(()) => Value::Bool(true),
                Err(e) => Value::String(e),
            }
        },
        "audio.mute.get" => match crate::audio::get_mute() {
            Ok(m) => Value::Bool(m),
            Err(e) => Value::String(e),
        },
        "audio.mute.set" => {
            let m = args.get(0).and_then(|x| x.as_bool()).unwrap_or(false);
            match crate::audio::set_mute(m) {
                Ok(()) => Value::Bool(true),
                Err(e) => Value::String(e),
            }
        },
        "audio.mute.toggle" => match crate::audio::get_mute() {
            Ok(m) => match crate::audio::set_mute(!m) {
                Ok(()) => Value::Bool(true),
                Err(e) => Value::String(e),
            },
            Err(e) => Value::String(e),
        },
        /* live CPU/RAM snapshot for the shim's System.Machine */
        "machine.perf" => {
            let p = win::perf();
            let n = p.cores.len();
            /* cumulative per-volume I/O counters, the same numbers
               Win32_PerfRawData_PerfDisk_LogicalDisk exposes; the skins diff
               them themselves, so hand over raw totals, not rates. */
            let disks: serde_json::Map<String, Value> = win::disk_perf_all()
                .into_iter()
                .map(|(l, d)| {
                    (
                        l,
                        json!({
                            "read": d.read_bytes,
                            "write": d.write_bytes,
                            "busy": d.busy_100ns,
                            "query": d.query_100ns,
                            "reads": d.reads,
                            "writes": d.writes
                        }),
                    )
                })
                .collect();
            let cores: Vec<Value> = p
                .cores
                .iter()
                .map(|c| {
                    json!({
                        "name": c.name,
                        "speed": c.mhz,
                        "mhz": c.mhz,
                        "usage": c.usage,
                        "usagePercentage": c.usage
                    })
                })
                .collect();
            json!({
                "cores": cores,
                "disks": disks,
                "count": n,
                "totalMB": p.total_mb,
                "freeMB": p.free_mb,
                "usedMB": p.total_mb.saturating_sub(p.free_mb),
                "pageTotalMB": p.page_total_mb,
                "pageFreeMB": p.page_free_mb,
                "pageUsedMB": p.page_total_mb.saturating_sub(p.page_free_mb),
                "host": p.host,
                "user": p.user,
                "name": p.name,
                "mhz": p.mhz
            })
        }
        /* نرخ شبکه (بایت/ثانیه) برای گجت‌های مانیتور */
        "machine.net" => {
            let (rx, tx, name) = win::net_rate();
            json!({ "rx": rx, "tx": tx, "name": name })
        }
        /* آمار GPU از nvidia-smi (کش‌دار؛ خالی = کارت پشتیبانی نمی‌کند) */
        "machine.gpu" => {
            let g = win::gpu_stats();
            let pdh_util = win::gpu_util();
            if g.is_empty() {
                Value::Null
            } else {
                let mut m = serde_json::Map::new();
                let mut had_util = false;
                for (k, v) in g {
                    if k == "util" {
                        let ok = v.parse::<f64>().is_ok();
                        if ok { had_util = true; }
                    }
                    if let Ok(n) = v.parse::<f64>() {
                        m.insert(k, json!(n));
                    } else {
                        m.insert(k, json!(v));
                    }
                }
                if !had_util {
                    m.insert("util".to_string(), json!(pdh_util.max(0.0)));
                }
                Value::Object(m)
            }
        }
        "sound" => { win::beep(); Value::Bool(true) }
        "log" => {

            for a in args.as_array().cloned().unwrap_or_default() {
                eprintln!("[gadget:{}] {}", id, a);
            }
            Value::Null
        }

        /* ---------- manager API (our own page) ---------- */
        "mgr.state" => {
            let prefs = ctx.store.snapshot();
            let legacy: Vec<Value> = crate::scan::scan_legacy().iter().map(|g| json!({
                "id": g.id, "name": g.name, "version": g.version, "author": g.author,
                "description": g.description, "dir": g.dir.to_string_lossy(),
                "html": g.html, "w": g.w, "h": g.h,
                "icon": g.icon.as_ref().map(|p| format!("http://127.0.0.1:{}/ico?t={}&p={}", ctx.port, ctx.token, percent_encode(&p.to_string_lossy()))),
                "installed": prefs.installed.iter().any(|e| e.id == g.id),
            })).collect();
            let installed: Vec<Value> = prefs.installed.iter().map(|e| {
                let exists = std::path::Path::new(&e.path).exists();
                json!({ "id": e.id, "name": e.name, "path": e.path, "kind": e.kind,
                        "enabled": e.enabled, "x": e.x, "y": e.y, "w": e.w, "h": e.h,
                        "pct": e.pct, "exists": exists })
            }).collect();
            json!({
                "prefs": { "autostart": prefs.autostart, "scale": prefs.scale, "on_top": prefs.on_top, "show_tray": prefs.show_tray,
                           "bg_color": prefs.bg_color, "bg_alpha": prefs.bg_alpha },
                "installed": installed, "legacy": legacy,
                "open": ctx.open.lock().map(|m| m.keys().cloned().collect::<Vec<_>>()).unwrap_or_default(),
                "port": ctx.port,
                "settings_keys": prefs.gsettings.iter().map(|(k, v)| json!({ "id": k, "keys": v.keys().cloned().collect::<Vec<_>>() })).collect::<Vec<_>>(),
            })
        }
        "mgr.add" => {
            let e = args.get(0).cloned().unwrap_or(Value::Null);
            let id = e.get("id").and_then(|v| v.as_str()).unwrap_or("").to_string();
            let path = e.get("path").and_then(|v| v.as_str()).unwrap_or("").to_string();
            let name = e.get("name").and_then(|v| v.as_str()).unwrap_or(&id).to_string();
            let kind = e.get("kind").and_then(|v| v.as_str()).unwrap_or("web").to_string();
            let w = e.get("w").and_then(|v| v.as_i64()).unwrap_or(0) as i32;
            let h = e.get("h").and_then(|v| v.as_i64()).unwrap_or(0) as i32;
            ctx.store.update(|d| {
                d.installed.retain(|x| x.id != id);
                d.installed.push(crate::store::Entry { id: id.clone(), path: path.clone(), name: name.clone(), kind: kind.clone(), enabled: false, x: -1, y: -1, w, h, zoom: 1.0, pct: 100, manual: false, bw: 0, bh: 0 });
            });
            Value::Bool(true)
        }
        "mgr.remove" => {
            let id = a_str(&args, 0);
            ctx.store.update(|d| { d.installed.retain(|x| x.id != id); d.gsettings.remove(&id); });
            let _ = ctx.proxy.send_event(crate::UserEvent::Stop(id));
            Value::Bool(true)
        }
        "mgr.set" => {
            let k = a_str(&args, 0);
            let v = args.get(1).cloned().unwrap_or(Value::Null);
            ctx.store.update(|d| match k.as_str() {
                "autostart" => d.autostart = v.as_bool().unwrap_or(false),
                "scale" => d.scale = v.as_f64().unwrap_or(1.0).clamp(0.5, 3.0),
                "on_top" => d.on_top = v.as_bool().unwrap_or(true),
                "show_tray" => d.show_tray = v.as_bool().unwrap_or(true),
                "bg_color" => {
                    /* «خودکار» = رشتهٔ خالی: میزبان هیچ سطحی روی گجت نمی‌کشد. */
                    let c = v.as_str().unwrap_or("").trim().to_string();
                    if c.is_empty() || c == "auto" || c == "none" {
                        d.bg_color = String::new();
                    } else if c.starts_with('#') && (c.len() == 7 || c.len() == 4) {
                        d.bg_color = c;
                    }
                }
                /* 0 مجاز است: رنگِ پشت گجت کاملاً شفاف شود. */
                "bg_alpha" => d.bg_alpha = v.as_f64().unwrap_or(255.0).clamp(0.0, 255.0) as u8,
                _ => {}
            });
            if k == "autostart" {
                let on = ctx.store.snapshot().autostart;
                let exe = std::env::current_exe().map(|p| p.to_string_lossy().to_string()).unwrap_or_default();
                win::set_autostart("GadgetHub", &exe, on);
            }
            if k == "on_top" {
                let _ = ctx.proxy.send_event(crate::UserEvent::ApplyPrefs);
            }
            if k == "bg_color" || k == "bg_alpha" {
                let pf = ctx.store.snapshot();
                let _ = ctx.proxy.send_event(crate::UserEvent::Style {
                    color: pf.bg_color,
                    alpha: pf.bg_alpha,
                });
            }
            Value::Bool(true)
        }
        /* اندازهٔ درصدی گجت از پنجرهٔ مدیریت (۱۱۰ تا ۱۵۰٪).
           همان عدد هم پنجره را بزرگ می‌کند و هم زوم محتوا را، تا نسبت
           جعبهٔ اسکین حفظ شود و محتوا بریده نشود. */
        "mgr.size" => {
            let id = a_str(&args, 0);
            let pct = a_int(&args, 1).clamp(50, 150) as i32;
            ctx.store.update(|d| {
                if let Some(e) = d.installed.iter_mut().find(|e| e.id == id) {
                    e.pct = pct;
                }
            });
            let _ = ctx.proxy.send_event(crate::UserEvent::Size(id, pct));
            Value::Bool(true)
        }
        /* اندازهٔ پنجرهٔ گجت از پنل تنظیمات خودش: پیکسل CSS صریح. */
        /* id از خودِ درخواست می‌آید (send از صفحه، id پنجره را می‌گذارد) و
           args فقط [w,h] است. قبلاً args[0] به‌جای id خوانده می‌شد و پنجره
           به اندازهٔ ۳۲۵×۹۰ می‌رفت. */
        "win.size" => {
            let (w, h) = (a_int(&args, 0) as i32, a_int(&args, 1) as i32);
            let _ = ctx.proxy.send_event(crate::UserEvent::SizePx(id.clone(), w, h));
            Value::Bool(true)
        }
        /* اندازه به پیکسلِ CSS: میزبان خودش ضریبِ نمایشگر را می‌زند.
           «win.size» فیزیکی می‌گیرد و صفحه باید dpr را بداند؛ با زومِ درصدی
           (pct) مقدارِ dpr شاملِ زوم هم می‌شود و پنجره به‌اندازهٔ زوم بزرگ/کوچک
           می‌شد (داک نصفه). این یکی مستقل از زوم است. */
        "win.fit" => {
            let (w, h) = (a_int(&args, 0) as i32, a_int(&args, 1) as i32);
            let _ = ctx.proxy.send_event(crate::UserEvent::SizeFit(id.clone(), w, h));
            Value::Bool(true)
        }
        "win.css" => {
            let (w, h) = (a_int(&args, 0) as i32, a_int(&args, 1) as i32);
            let _ = ctx.proxy.send_event(crate::UserEvent::SizeCssPx(id.clone(), w, h));
            Value::Bool(true)
        }
        /* مبنای اندازهٔ یک گجت را خودِ صفحه اعلام می‌کند (پیکسل CSS).
           لازم است چون مبنای ذخیره‌شده ممکن است از گزارش‌های ردشدهٔ قبلی
           خراب باشد (داک: ۹۰۲×۱۲۲ به‌جای ۷۲۸×۹۸) و آن‌وقت هر تغییرِ درصد،
           پنجره را با نسبتِ غلط می‌سازد. */
        "mgr.base" => {
            let (w, h) = (a_int(&args, 0) as i32, a_int(&args, 1) as i32);
            /* Same floor guard as apply_pct: a collapsed-viewport report
               (<=60x<=40) must never overwrite a gadget's real base. */
            if w > 40 && h > 30 && !(w <= 60 && h <= 40) {
                ctx.store.update(|d| {
                    if let Some(e) = d.installed.iter_mut().find(|e| e.id == id) {
                        e.w = w; e.h = h; e.bw = w; e.bh = h;
                    }
                });
                ctx.store.save();
            }
            Value::Bool(true)
        }
        "mgr.move" => {
            let id = a_str(&args, 0);
            let (x, y) = (a_int(&args, 1) as i32, a_int(&args, 2) as i32);
            let (w, h) = (a_int(&args, 3) as i32, a_int(&args, 4) as i32);
            ctx.store.update(|d| {
                if let Some(e) = d.installed.iter_mut().find(|e| e.id == id) {
                    e.x = x; e.y = y;
                    if w > 0 { e.w = w; }
                    if h > 0 { e.h = h; }
                }
            });
            Value::Bool(true)
        }
        "mgr.launch" => {
            let id = a_str(&args, 0);
            /* اجرای دستیِ یک گجت باید آن را «فعال» هم بکند؛ وگرنه اگر یک‌بار
               با خطا/بستن enabled=false شده باشد، launch پنجره نمی‌سازد. */
            ctx.store.update(|d| {
                if let Some(e) = d.installed.iter_mut().find(|e| e.id == id) {
                    e.enabled = true;
                }
            });
            ctx.store.save();
            let _ = ctx.proxy.send_event(crate::UserEvent::Launch(id));
            Value::Bool(true)
        }
        "mgr.stop" => {
            let id = a_str(&args, 0);
            /* مثل ✕ کارت: بسته‌شدن یعنی «روشن نمان» — با ری‌استارت نباید برگردد
               (مختصات در استور می‌ماند؛ اجرای دوباره همان‌جا بازش می‌کند). */
            ctx.store.update(|d| {
                if let Some(e) = d.installed.iter_mut().find(|e| e.id == id) {
                    e.enabled = false;
                }
            });
            ctx.store.save();
            let _ = ctx.proxy.send_event(crate::UserEvent::Stop(id));
            Value::Bool(true)
        }
        "mgr.open_folder" => {
            win::shell_open(&a_str(&args, 0), true);
            Value::Bool(true)
        }
        "mgr.pick_folder" => Value::String(win::pick_folder().unwrap_or_default()),
        "mgr.pick_file" => Value::String(win::open_file_dialog("Select a widget", "Programs|*.exe|All|*.*", false).unwrap_or_default()),
        "mgr.reveal" => {
            win::shell_open(&a_str(&args, 0), false);
            Value::Bool(true)
        }
        "mgr.manager" => {
            let _ = ctx.proxy.send_event(crate::UserEvent::ShowManager);
            Value::Bool(true)
        }
        "mgr.quit" => {
            let _ = ctx.proxy.send_event(crate::UserEvent::Quit);
            Value::Bool(true)
        }
        "mgr.settings_of" => ctx.store.all_settings(&a_str(&args, 0)),

        /* ---------- embedding (single-icon model) ---------- */
        // صفحهٔ مدیر جایگاههای گجتهای باز را گزارش میکند تا همانجا جاسازی شوند.
        "embed.slots" => {
            let mut v: Vec<crate::embed::Slot> = Vec::new();
            for it in args.get(0).and_then(|x| x.as_array()).cloned().unwrap_or_default() {
                let id = it.get("id").and_then(|x| x.as_str()).unwrap_or("").to_string();
                if id.is_empty() { continue; }
                v.push(crate::embed::Slot {
                    id,
                    x: it.get("x").and_then(|x| x.as_f64()).unwrap_or(0.0),
                    y: it.get("y").and_then(|x| x.as_f64()).unwrap_or(0.0),
                    w: it.get("w").and_then(|x| x.as_f64()).unwrap_or(240.0),
                    h: it.get("h").and_then(|x| x.as_f64()).unwrap_or(160.0),
                });
            }
            let _ = ctx.proxy.send_event(crate::UserEvent::Slots(v));
            Value::Bool(true)
        }
        _ => Value::Null,
    }
}