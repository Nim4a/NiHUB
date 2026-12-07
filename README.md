<div align="center">

# NiHUB

**میزبان مدرنِ گجت‌های دسکتاپ ویندوز — بدون سایدبار، بدون IE، با WebView2**

[![Release](https://img.shields.io/github/v/release/Nim4a/NiHUB?style=flat-square)](https://github.com/Nim4a/NiHUB/releases)
[![Platform](https://img.shields.io/badge/platform-Windows%2010%2F11-0078D6?style=flat-square)](#)
[![Built with](https://img.shields.io/badge/Rust-tao%20%2B%20wry-orange?style=flat-square)](https://github.com/Nim4a/NiHUB)

<img src="screenshots/manager.png" width="760" alt="NiHUB manager">

</div>

---

## فارسی

NiHUB یک میزبان سبک برای گجت‌های دسکتاپ است: همان گجت‌های آشنای سایدبار ویندوز، ولی روی
WebView2 و بدون نیاز به `sidebar.exe`. گجت‌ها پنجره‌های مستقل، همیشه-رو و شفاف هستند و
یک پنل مدیریت فارسی همه‌چیز را کنترل می‌کند.

### چه چیزهایی دارد

- **پنل مدیریت کامل**: افزودن/حذف/اجرا، جابه‌جایی، اندازهٔ درصدی (۷۵–۱۵۰٪)، جست‌وجو.
- **ستینگ اختصاصی هر گجت** با دکمه‌های «تأیید/انصراف» و نوار اندازهٔ یکپارچه.
- **شفافیت و رنگ پس‌زمینه** برای همهٔ گجت‌ها (شفاف روی والپیپر).
- **فلای‌اوت‌ها** (پنجره‌های کوچکِ گجت) با ارتفاع خودکار.
- **شروع خودکار با ویندوز**، آیکون تری، منوی راست‌کلیک روی هر گجت.
- **پل سازگاری با گجت‌های قدیمی**: `System.Gadget.*`، WMI (`Win32_*`)، `ActiveXObject`
  (FileSystemObject/XMLHTTP/Dictionary)، `Enumerator`، VML پایه و …
- **مجموعهٔ پیش‌فرض**: در اولین اجرا ۱۱ گجت همراهِ برنامه نصب و فعال می‌شوند.

### نصب

**راه ساده — نصب‌کننده:**

1. از [Releases](https://github.com/Nim4a/NiHUB/releases) فایل **`NiHUB-Setup-1.1.0.exe`** را بگیر و اجرا کن.
2. مسیر نصب پیش‌فرض `%LOCALAPPDATA%\Programs\NiHUB` است (بدون نیاز به دسترسی ادمین) و می‌توانی
   در همان صفحه عوضش کنی. میان‌بر منوی شروع و دسکتاپ خودش ساخته می‌شود.
3. اگر WebView2 Runtime نبود، نصب‌کننده خودش لینک دانلود را باز می‌کند.
4. حذف نصب با `uninst.exe` کنار برنامه یا از «برنامه‌ها و ویژگی‌ها». تنظیمات و گجت‌های
   شخصی‌ات در `%APPDATA%\GadgetHub` می‌مانند (خودش می‌پرسد).

**راه دستی (بدون نصب):**

1. از [Releases](https://github.com/Nim4a/NiHUB/releases) فایل `NiHUB-v1.1.0-win64.zip` را بگیر.
2. فایلِ `NiHUB-Portable-<نسخه>.exe` را دانلود کن؛ هرجا خواستی بگذار و اجرا کن. پوشهٔ `gadgets` باید کنارش بماند.
3. ویندوز ۱۰/۱۱ و **WebView2 Runtime** لازم است (روی ویندوز ۱۱ از قبل هست).

### ساخت از سورس

```bash
cargo build --release
./target/release/gadget_hub.exe
```

### گجت‌های همراه

| گجت | توضیح |
|---|---|
| داک آیکون‌ها | داک شیشه‌ای/تیره با آیکون‌های بزرگ و درگ‌اند‌دراپ — ساختهٔ همین پروژه |
| FlipClip | تاریخچهٔ کلیپ‌بورد به‌شکل برگه‌های ورقی (متن + تصویر، پین) — ساختهٔ همین پروژه |
| RetroClip | تاریخچهٔ کلیپ‌بورد با ظاهر نوارِ فیلم — ساختهٔ همین پروژه |
| Flip Clock | ساعت رقمی با انیمیشنِ ورق — ساختهٔ همین پروژه |
| NIMonitor | مانیتور CPU/RAM/دیسک/شبکه — ساختهٔ همین پروژه |
| تقویم شمسی | تاریخ شمسی، ساعت، اوقات و ظاهر قابل تنظیم — ساختهٔ همین پروژه |
| SoundDeck | میکسر صدا با اسلایدر و انتخاب دستگاه — ساختهٔ همین پروژه |
| کلیپ‌بورد (NiClip) | تاریخچهٔ کلیپ‌بورد با ۴۰ آیتم — ساختهٔ همین پروژه |
| AudioSwitch | تغییر سریع دستگاه پخش صدا — ساختهٔ همین پروژه |
| AutoShutdown | خاموش/ری‌استارت/خواب زمان‌بندی‌شده — *gadgetsrevived.com* |
| All CPU Meter / Drives Meter | مصرف CPU و درایوها — *addgadgets.com* |
| Custom Calendar / IP Info | تقویم و کارت شبکه — *addgadgets.com* |
| Top 5 | پنج پروسهٔ پرمصرف — *Orbmu2k* |
| Monitor Off | خاموش‌کردن مانیتور — *gadgetsrevived.com* |

> گجت‌های شخص ثالث با اجازهٔ نویسندگانشان و برای راحتی کاربر همراه برنامه‌اند؛
> حق نشر هر گجت متعلق به نویسندهٔ اصلی آن است (به پوشهٔ همان گجت مراجعه کن).

### تصاویر

<div align="center">
<img src="screenshots/dock.png" width="300" alt="داک آیکون‌ها">
<img src="screenshots/sounddeck.png" width="230" alt="SoundDeck">
<img src="screenshots/flipclip.png" width="130" alt="FlipClip">
<img src="screenshots/retroclip.png" width="150" alt="RetroClip">
<img src="screenshots/flipclock.png" width="180" alt="Flip Clock">
<img src="screenshots/nimonitor.png" width="180" alt="NIMonitor">
<img src="screenshots/shamsi.png" width="150" alt="تقویم شمسی">
<img src="screenshots/customcalendar.png" width="150" alt="تقویم میلادی">
<img src="screenshots/ipinfo.png" width="190" alt="IP Info">
<img src="screenshots/topfive10.png" width="130" alt="Top 5">
<img src="screenshots/displayoff.png" width="120" alt="Monitor Off">
<img src="screenshots/autoshutdown.png" width="130" alt="AutoShutdown">
</div>

> اسکرین‌شات‌ها مستقیم از خودِ صفحهٔ گجت گرفته شده‌اند (۲×، پس‌زمینه شفاف، بدونِ دسکتاپ).

---

## English

**NiHUB** is a modern host for Windows sidebar-style desktop gadgets. It renders them in
independent always-on-top WebView2 windows — no `sidebar.exe`, no IE engine — and gives you a
Persian management panel, per-gadget settings dialogs, percentage sizing, transparency, flyouts,
tray menu and autostart.

A compatibility layer re-implements the old Sidebar APIs (`System.Gadget.*`), a WMI subset
(`Win32_Processor`, `Win32_Process`, perf counters…), the common `ActiveXObject` classes
(FileSystemObject, XMLHTTP, Dictionary, …), JScript's `Enumerator` and basic VML, so most
classic `.gadget` packages run unmodified.

### Install

**Installer (recommended):** grab **`NiHUB-Setup-1.1.0.exe`** from
[Releases](https://github.com/Nim4a/NiHUB/releases) and run it. It installs per-user into
`%LOCALAPPDATA%\Programs\NiHUB` (no admin prompt, folder is changeable), creates Start Menu and
Desktop shortcuts, warns if the WebView2 runtime is missing, registers an uninstaller, and can
optionally start NiHUB with Windows. Your settings and gadgets in `%APPDATA%\GadgetHub` survive
uninstalls.

**Portable zip:** download `NiHUB-v1.1.0-win64.zip` from
[Releases](https://github.com/Nim4a/NiHUB/releases), grab `NiHUB-Setup-<version>.exe` (installer) or
`NiHUB-Portable-<version>.exe` (no install; keep the `gadgets` folder beside it)
(keep the `gadgets/` folder next to it). Requires Windows 10/11 with the WebView2 runtime.

### Build the installer

```bash
bash installer/build.sh 1.1.0   # needs NSIS (C:\Program Files (x86)\NSIS\makensis.exe)
# -> installer/out/NiHUB-Setup-1.1.0.exe
```

### Build

```bash
cargo build --release
```

### Structure

```
src/          Rust host (tao + wry): windows, RPC, shim injection, WMI bridge
assets/       manager UI (embedded into the binary)
gadgets/      bundled default gadgets + defaults.json
vendor/tao/   small local patch (re-entrancy fix in the event handler)
screenshots/  images used in this README
```

### License

The host code is MIT. Bundled third-party gadgets keep their authors' licenses and credits.

---

<div align="center"><sub>ساخته‌شده با Rust · tao · wry · WebView2</sub></div>
