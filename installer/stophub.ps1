# نصب‌کنندهٔ NiHUB پیش از جای‌گزینیِ فایل‌ها این را اجرا می‌کند:
# ۱) اگر هاب در حال اجراست، اول با «gadget_hub.exe --quit» (mgr.quit درون‌پردازه‌ای)
#    تمیز می‌بنددش — چون کیلِ سخت پروفایلِ WebView2 را نیمه‌کاره می‌گذاشت و
#    بوتِ بعدی روی ۲ گجت قفل می‌کرد.
# ۲) فقط اگر تا ۱۰ ثانیه بسته نشد، Stop-Process -Force.
# ۳) صبر می‌کند تا قفلِ فایلِ exe (فرزندانِ در حال مرگِ msedgewebview2) باز شود،
#    وگرنه کپیِ فایل بی‌صدا شکست می‌خورد و نسخهٔ قدیمی سرِ جایش می‌ماند.
param([string]$Exe)
$ErrorActionPreference = 'SilentlyContinue'
function Hub { @(Get-Process -Name 'gadget_hub' -ErrorAction SilentlyContinue) }

if ((Hub).Count -gt 0) {
  if (Test-Path -LiteralPath $Exe) {
    try { Start-Process -FilePath $Exe -ArgumentList '--quit' -WindowStyle Hidden | Out-Null } catch {}
  }
  for ($i = 0; $i -lt 20 -and (Hub).Count -gt 0; $i++) { Start-Sleep -Milliseconds 500 }
  if ((Hub).Count -gt 0) {
    try { Stop-Process -Name 'gadget_hub' -Force -ErrorAction SilentlyContinue } catch {}
    for ($i = 0; $i -lt 30 -and (Hub).Count -gt 0; $i++) { Start-Sleep -Milliseconds 300 }
  }
}

if (Test-Path -LiteralPath $Exe) {
  for ($i = 0; $i -lt 40; $i++) {
    try {
      $fs = [System.IO.File]::Open($Exe, 'Open', 'ReadWrite', 'None')
      $fs.Close()
      break
    } catch { Start-Sleep -Milliseconds 300 }
  }
}
exit 0
