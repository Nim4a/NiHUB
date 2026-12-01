// Discovery + manifest parsing for legacy Windows Sidebar / 8GadgetPack gadgets.

use std::path::{Path, PathBuf};

#[derive(Clone, Debug)]
pub struct Gadget {
    pub id: String,
    pub dir: PathBuf,
    pub name: String,
    pub version: String,
    pub author: String,
    pub description: String,
    pub icon: Option<PathBuf>,
    pub html: String,
    pub w: i32,
    pub h: i32,
}

/// Every place a .gadget package may live on this machine.
pub fn gadget_roots() -> Vec<PathBuf> {
    let mut v: Vec<PathBuf> = Vec::new();
    if let Ok(local) = std::env::var("LOCALAPPDATA") {
        v.push(PathBuf::from(&local).join(r"Microsoft\Windows Sidebar\Gadgets"));
    }
    if let Ok(appdata) = std::env::var("APPDATA") {
        v.push(PathBuf::from(&appdata).join(r"Microsoft\Windows Sidebar\Gadgets"));
    }
    for p in [
        r"C:\Program Files (x86)\8GadgetPack\Gadgets",
        r"C:\Program Files\8GadgetPack\Gadgets",
        r"C:\Program Files (x86)\Windows Sidebar\Gadgets",
        r"C:\Program Files\Windows Sidebar\Gadgets",
    ] {
        v.push(PathBuf::from(p));
    }
    if let Ok(extra) = std::env::var("GADGETHUB_GADGETS") {
        for part in extra.split(';').filter(|s| !s.trim().is_empty()) {
            v.push(PathBuf::from(part.trim()));
        }
    }
    // our own packages, kept next to the hub
    v.push(PathBuf::from(r"Z:\hermes\projects\gadget-hub\gadgets"));
    v
}

fn slug(s: &str) -> String {
    let mut out = String::new();
    for c in s.chars() {
        if c.is_ascii_alphanumeric() {
            out.push(c.to_ascii_lowercase());
        } else if c == ' ' || c == '-' || c == '_' || c == '.' {
            if !out.ends_with('-') {
                out.push('-');
            }
        }
    }
    out.trim_matches('-').to_string()
}

fn strip_ns(tag: &str) -> &str {
    match tag.rfind(':') {
        Some(i) => &tag[i + 1..],
        None => tag,
    }
}

/// Minimal, dependency-free XML reader: returns (name, attrs, inner_text) per element.
struct Node {
    name: String,
    attrs: Vec<(String, String)>,
    children: Vec<Node>,
    text: String,
}

/// اولین جایگاه `pat` در `ch` از اندیس `from` — کاراکتر-محور، امن برای UTF-8.
fn find_ch(ch: &[char], pat: &[char], from: usize) -> Option<usize> {
    if pat.is_empty() || from >= ch.len() {
        return None;
    }
    let mut i = from;
    while i + pat.len() <= ch.len() {
        if &ch[i..i + pat.len()] == pat {
            return Some(i);
        }
        i += 1;
    }
    None
}

/// مسیر ذخیرهشدهٔ گجت ممکن است خودِ فایل HTML باشد (مثل `...\Agenda.gadget\kalender.html`)
/// یا پوشهٔ گجت. این تابع هر دو را به (پوشه، نام فایل اصلی از مانیفست) تبدیل میکند.
/// بدون آن، `parse_manifest` روی یک فایل، None میدهد و نام پیشفرض `gadget.html` ساخته
/// میشود که در آن پوشه وجود ندارد → WebView2 صفحهٔ 404 نشان میدهد.
pub fn resolve_html(path: &str) -> (PathBuf, String) {
    let mut dir = PathBuf::from(path);
    let mut file = String::new();
    if dir.is_file() {
        if let Some(f) = dir.file_name() {
            file = f.to_string_lossy().to_string();
        }
        if let Some(par) = dir.parent() {
            dir = par.to_path_buf();
        }
    }
    if file.is_empty() {
        if let Some(g) = parse_manifest(&dir) {
            if !g.html.is_empty() {
                file = g.html;
            }
        }
    }
    if file.is_empty() {
        file = "gadget.html".to_string();
    }
    (dir, file)
}

fn parse_xml(s: &str) -> Node {
    let root = Node { name: "#document".into(), attrs: vec![], children: vec![], text: String::new() };
    let mut stack = vec![root];
    let bytes: Vec<char> = s.chars().collect();
    let mut i = 0usize;

    let mut text = String::new();
    while i < bytes.len() {
        if bytes[i] == '<' {
            if !text.trim().is_empty() {
                stack.last_mut().unwrap().text.push_str(text.trim());
            }
            text.clear();
            // comment / cdata / doctype
            if i + 3 < bytes.len() && bytes[i + 1] == '!' {
                if bytes[i..].starts_with(&['<', '!', '-', '-']) {
                    i = find_ch(&bytes, &['-', '-', '>'], i).map(|k| k + 3).unwrap_or(bytes.len());
                } else {
                    i = find_ch(&bytes, &['>'], i).map(|k| k + 1).unwrap_or(bytes.len());
                }
                continue;
            }
            let close = match find_ch(&bytes, &['>'], i) {
                Some(k) => k,
                None => break,
            };
            let raw: String = bytes[i + 1..close].iter().collect();
            let raw = raw.trim().to_string();
            if let Some(name) = raw.strip_prefix('/') {
                let name = strip_ns(name.trim()).to_string();
                if stack.len() > 1 {
                    let node = stack.pop().unwrap();
                    stack.last_mut().unwrap().children.push(node);
                }
                let _ = name;
            } else {
                let self_close = raw.ends_with('/');
                let body = raw.trim_end_matches('/').trim();
                let (name, rest) = match body.find(char::is_whitespace) {
                    Some(k) => (&body[..k], &body[k..]),
                    None => (body, ""),
                };
                let mut node = Node { name: strip_ns(name).to_ascii_lowercase(), attrs: vec![], children: vec![], text: String::new() };
                // attributes
                let rb: Vec<char> = rest.chars().collect();
                let mut j = 0usize;
                while j < rb.len() {
                    while j < rb.len() && rb[j].is_whitespace() { j += 1; }
                    let ks = j;
                    while j < rb.len() && rb[j] != '=' && !rb[j].is_whitespace() { j += 1; }
                    let key: String = rb[ks..j].iter().collect();
                    while j < rb.len() && rb[j].is_whitespace() { j += 1; }
                    let mut val = String::new();
                    if j < rb.len() && rb[j] == '=' {
                        j += 1;
                        while j < rb.len() && rb[j].is_whitespace() { j += 1; }
                        if j < rb.len() && (rb[j] == '"' || rb[j] == '\'') {
                            let q = rb[j];
                            j += 1;
                            let vs = j;
                            while j < rb.len() && rb[j] != q { j += 1; }
                            val = rb[vs..j].iter().collect();
                            j += 1;
                        }
                    }
                    if !key.is_empty() {
                        node.attrs.push((key.to_ascii_lowercase(), val));
                    }
                }
                if self_close {
                    stack.last_mut().unwrap().children.push(node);
                } else {
                    stack.push(node);
                }
            }
            i = close + 1;
        } else {
            text.push(bytes[i]);
            i += 1;
        }
    }
    while stack.len() > 1 {
        let node = stack.pop().unwrap();
        stack.last_mut().unwrap().children.push(node);
    }
    stack.pop().unwrap()
}

fn find<'a>(n: &'a Node, name: &str) -> Option<&'a Node> {
    n.children.iter().find(|c| c.name == name)
}
fn find_all<'a>(n: &'a Node, name: &str) -> Vec<&'a Node> {
    n.children.iter().filter(|c| c.name == name).collect()
}
fn text_of(n: &Node, name: &str) -> String {
    find(n, name).map(|c| c.text.trim().to_string()).unwrap_or_default()
}
fn attr<'a>(n: &'a Node, k: &str) -> Option<&'a str> {
    n.attrs.iter().find(|(a, _)| a == k).map(|(_, v)| v.as_str())
}

/// Walk down looking for the first descendant with this name.
fn deep<'a>(n: &'a Node, name: &str) -> Option<&'a Node> {
    if n.name == name {
        return Some(n);
    }
    for c in &n.children {
        if let Some(f) = deep(c, name) {
            return Some(f);
        }
    }
    None
}

pub fn parse_manifest(dir: &Path) -> Option<Gadget> {
    let manifest = ["gadget.xml", "Gadget.xml", "widget.xml"]
        .iter()
        .map(|f| dir.join(f))
        .find(|p| p.exists())?;
    let raw = std::fs::read(&manifest).ok()?;
    let text = String::from_utf8_lossy(&raw).to_string();
    let root = parse_xml(&text.trim_start_matches('\u{feff}'));

    // <base ... src="gadget.html"/> inside <hosts><host name="sidebar">
    let mut html = String::new();
    let mut w = 0i32;
    let mut h = 0i32;
    for b in deep_all(&root, "base") {
        if html.is_empty() {
            if let Some(src) = attr(b, "src") {
                html = src.to_string();
            }
        }
        if w == 0 { w = attr(b, "width").and_then(|v| v.parse().ok()).unwrap_or(0); }
        if h == 0 { h = attr(b, "height").and_then(|v| v.parse().ok()).unwrap_or(0); }
    }
    if let Some(c) = deep(&root, "content") {
        if html.is_empty() { html = attr(c, "src").unwrap_or("").to_string(); }
        if html.is_empty() { html = attr(c, "file").unwrap_or("").to_string(); }
        if w == 0 { w = attr(c, "width").and_then(|v| v.parse().ok()).unwrap_or(0); }
        if h == 0 { h = attr(c, "height").and_then(|v| v.parse().ok()).unwrap_or(0); }
    }
    if html.is_empty() {
        for cand in ["gadget.html", "Gadget.html", "index.html", "main.html"] {
            if dir.join(cand).exists() {
                html = cand.to_string();
                break;
            }
        }
    }
    if html.is_empty() {
        return None;
    }
    let name = {
        let n = text_of(&root, "name");
        if n.is_empty() {
            dir.file_name().map(|s| s.to_string_lossy().to_string()).unwrap_or_else(|| "Gadget".into())
        } else {
            n
        }
    };
    let name = name.trim_end_matches(".gadget").to_string();
    let icon = {
        let mut found = None;
        for ic in deep_all(&root, "icon") {
            if let Some(src) = attr(ic, "src") {
                let p = dir.join(src);
                if p.exists() {
                    found = Some(p);
                    break;
                }
            }
        }
        if found.is_none() {
            for cand in ["icon.png", "images/icon.png", "icon.ico", "images/logo.png"] {
                let p = dir.join(cand);
                if p.exists() {
                    found = Some(p);
                    break;
                }
            }
        }
        found
    };
    Some(Gadget {
        id: slug(&name),
        dir: dir.to_path_buf(),
        name,
        version: {
            let v = text_of(&root, "version");
            if v.is_empty() { "1.0".into() } else { v }
        },
        author: text_of(&root, "author"),
        description: text_of(&root, "description"),
        icon,
        html,
        w: if w > 0 { w } else { 200 },
        h: if h > 0 { h } else { 200 },
    })
}

fn deep_all<'a>(n: &'a Node, name: &str) -> Vec<&'a Node> {
    let mut out = Vec::new();
    if n.name == name {
        out.push(n);
    }
    for c in &n.children {
        out.extend(deep_all(c, name));
    }
    out
}

/// Every legacy gadget we can see, first hit per id wins (user dir before machine).
pub fn scan_legacy() -> Vec<Gadget> {
    let mut out: Vec<Gadget> = Vec::new();
    let mut seen: Vec<String> = Vec::new();
    for root in gadget_roots() {
        let rd = match std::fs::read_dir(&root) {
            Ok(r) => r,
            Err(_) => continue,
        };
        for e in rd.flatten() {
            let p = e.path();
            if !p.is_dir() {
                continue;
            }
            let fname = p.file_name().unwrap_or_default().to_string_lossy().to_string();
            if !(fname.to_ascii_lowercase().ends_with(".gadget") || p.join("gadget.xml").exists()) {
                continue;
            }
            // nested layouts: <Something Gives>/<Name>.gadget
            if let Some(g) = parse_manifest(&p) {
                if !seen.contains(&g.id) {
                    seen.push(g.id.clone());
                    out.push(g);
                }
                continue;
            }
            if let Ok(inner) = std::fs::read_dir(&p) {
                for ie in inner.flatten() {
                    let ip = ie.path();
                    if ip.is_dir() {
                        if let Some(g) = parse_manifest(&ip) {
                            if !seen.contains(&g.id) {
                                seen.push(g.id.clone());
                                out.push(g);
                            }
                        }
                    }
                }
            }
        }
    }
    out.sort_by(|a, b| a.name.to_lowercase().cmp(&b.name.to_lowercase()));
    out
}