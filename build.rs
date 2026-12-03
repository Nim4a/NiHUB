use std::path::{Path, PathBuf};
use std::process::Command;

fn find_windres() -> Option<PathBuf> {
    if let Ok(p) = std::env::var("WINDRES") {
        let p = PathBuf::from(p);
        if p.exists() {
            return Some(p);
        }
    }
    for c in [
        r"Z:\hermes\tools\w64devkit\w64devkit\bin\windres.exe",
        r"C:\Program Files\mingw64\bin\windres.exe",
    ] {
        let p = PathBuf::from(c);
        if p.exists() {
            return Some(p);
        }
    }
    None
}

fn main() {
    println!("cargo:rustc-link-lib=iphlpapi");
    println!("cargo:rustc-link-lib=pdh");
    /* آیکون + VERSIONINFO داخل exe: بدون این، ویندوز برای gadget_hub.exe یک
       آیکون پیش‌فرض نشان می‌دهد و نشان NiHUB فقط در سینی دیده می‌شد. */
    println!("cargo:rerun-if-changed=assets/app.rc");
    println!("cargo:rerun-if-changed=assets/hub.ico");
    let out = PathBuf::from(std::env::var("OUT_DIR").expect("OUT_DIR"));
    let obj = out.join("app_icon.o");
    let Some(wr) = find_windres() else {
        println!("cargo:warning=windres پیدا نشد؛ آیکون داخل exe قفل نمی‌شود");
        return;
    };
    let assets = Path::new("assets");
    let ok = Command::new(&wr)
        .arg("-I").arg(assets)
        .arg("-i").arg(assets.join("app.rc"))
        .arg("-o").arg(&obj)
        .status()
        .map(|s| s.success())
        .unwrap_or(false);
    if ok {
        println!("cargo:rustc-link-arg={}", obj.display());
    } else {
        println!("cargo:warning=windres اجرا نشد؛ آیکون exe قفل نشد");
    }
}
