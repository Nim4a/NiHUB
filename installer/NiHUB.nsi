; NiHUB — نصب‌کنندهٔ ویندوز (NSIS)
; ساخت: bash installer/build.sh
; خروجی: installer/out/NiHUB-Setup-<version>.exe

Unicode true
SetCompressor /SOLID lzma

!include "MUI2.nsh"
!include "FileFunc.nsh"
!include "LogicLib.nsh"
!include "WinVer.nsh"
!include "x64.nsh"

!define APP_NAME    "NiHUB"
!define APP_PUB     "Nim4a"
!define APP_URL     "https://github.com/Nim4a/NiHUB"
!define APP_EXE     "gadget_hub.exe"
!define WEBVIEW_URL "https://go.microsoft.com/fwlink/p/?LinkId=2124703"

!ifndef VERSION
  !define VERSION "1.1.0"
!endif
!ifndef STAGE
  !define STAGE "${__FILEDIR__}\stage"
!endif
!ifndef OUTDIR
  !define OUTDIR "${__FILEDIR__}\out"
!endif

Name "${APP_NAME} ${VERSION}"
OutFile "${OUTDIR}\NiHUB-Setup-${VERSION}.exe"
BrandingText "${APP_NAME} — میزبان گجت‌های ویندوز"

; نصب per-user: بدون UAC، پیش‌فرض بیرون از Program Files
RequestExecutionLevel user
InstallDir "$LOCALAPPDATA\Programs\${APP_NAME}"
InstallDirRegKey HKCU "Software\${APP_NAME}" "InstallDir"

VIProductVersion "1.1.0.0"
VIAddVersionKey "ProductName"     "${APP_NAME}"
VIAddVersionKey "FileDescription" "NiHUB installer"
VIAddVersionKey "CompanyName"     "${APP_PUB}"
VIAddVersionKey "FileVersion"     "${VERSION}"
VIAddVersionKey "ProductVersion"  "${VERSION}"
VIAddVersionKey "LegalCopyright"  "MIT"

!define MUI_ICON   "${STAGE}\hub.ico"
!define MUI_UNICON "${STAGE}\hub.ico"
!define MUI_ABORTWARNING
!define MUI_FINISHPAGE_RUN "$INSTDIR\${APP_EXE}"
!define MUI_FINISHPAGE_RUN_TEXT "اجرای NiHUB همین حالا"
!define MUI_FINISHPAGE_LINK "صفحهٔ پروژه در GitHub"
!define MUI_FINISHPAGE_LINK_LOCATION "${APP_URL}"

!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_LICENSE "${STAGE}\LICENSE"
!insertmacro MUI_PAGE_COMPONENTS
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH

!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES

!insertmacro MUI_LANGUAGE "English"
!insertmacro MUI_LANGUAGE "Farsi"

; ---------- کمکی: Runtime وب‌ویو۲ ----------
!define WV_KEY "SOFTWARE\WOW6432Node\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}"
!macro CheckWebView
  ReadRegStr $0 HKLM "${WV_KEY}" "pv"
  ReadRegStr $1 HKCU "SOFTWARE\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}" "pv"
  ${If} $0 == ""
  ${AndIf} $1 == ""
    ; در نصب بی‌صدا پیام نده (وگرنه نصب خودکار گیر می‌کند)
    IfSilent wv_done
    MessageBox MB_YESNO|MB_ICONEXCLAMATION \
      "Microsoft Edge WebView2 Runtime پیدا نشد.$\r$\nNiHUB بدون آن اجرا نمی‌شود.$\r$\n$\r$\nصفحهٔ دانلود باز شود؟" \
      IDNO wv_done
    ExecShell "open" "${WEBVIEW_URL}"
  ${EndIf}
  wv_done:
!macroend

Function .onInit
  ${IfNot} ${AtLeastWin10}
    MessageBox MB_OK|MB_ICONSTOP "NiHUB به ویندوز ۱۰ یا بالاتر نیاز دارد."
    Abort
  ${EndIf}
  SetShellVarContext current
FunctionEnd

; ---------- نصب ----------
Section "NiHUB (اجباری)" SEC_MAIN
  SectionIn RO
  ; بستن نسخهٔ در حال اجرا — stophub.ps1 اول تمیز (--quit → mgr.quit) می‌بندد،
  ; تازه اگر لازم شد Force، و تا بازشدن قفلِ فایلِ exe صبر می‌کند تا کپیِ زیر
  ; بی‌صدا شکست نخورد و نسخهٔ قدیمی سرِ جا نماند.
  InitPluginsDir
  File "/oname=$PLUGINSDIR\stophub.ps1" "stophub.ps1"
  nsExec::ExecToLog 'powershell -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "$PLUGINSDIR\stophub.ps1" "$INSTDIR\${APP_EXE}"'
  Pop $0

  SetOutPath "$INSTDIR"
  SetOverwrite on
  File "${STAGE}\${APP_EXE}"
  File "${STAGE}\LICENSE"
  File "${STAGE}\README.md"
  File "${STAGE}\hub.ico"
  SetOutPath "$INSTDIR\gadgets"
  File /r "${STAGE}\gadgets\*.*"

  ; رجیستری حذف نصب (HKCU → در «برنامه‌ها و ویژگی‌ها» دیده می‌شود)
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\${APP_NAME}" "DisplayName"     "${APP_NAME}"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\${APP_NAME}" "DisplayVersion"  "${VERSION}"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\${APP_NAME}" "Publisher"       "${APP_PUB}"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\${APP_NAME}" "URLInfoAbout"   "${APP_URL}"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\${APP_NAME}" "DisplayIcon"    "$INSTDIR\hub.ico"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\${APP_NAME}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\${APP_NAME}" "UninstallString" '"$INSTDIR\uninst.exe"'
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\${APP_NAME}" "QuietUninstallString" '"$INSTDIR\uninst.exe" /S'
  WriteRegStr HKCU "Software\${APP_NAME}" "InstallDir" "$INSTDIR"

  WriteUninstaller "$INSTDIR\uninst.exe"
  !insertmacro CheckWebView
SectionEnd

Section "میان‌بر منوی شروع" SEC_SM
  CreateDirectory "$SMPROGRAMS\${APP_NAME}"
  CreateShortcut "$SMPROGRAMS\${APP_NAME}\NiHUB.lnk" "$INSTDIR\${APP_EXE}" "" "$INSTDIR\hub.ico" 0
  CreateShortcut "$SMPROGRAMS\${APP_NAME}\حذف NiHUB.lnk" "$INSTDIR\uninst.exe" "" "$INSTDIR\hub.ico" 0
SectionEnd

Section "میان‌بر روی دسکتاپ" SEC_DESK
  CreateShortcut "$DESKTOP\NiHUB.lnk" "$INSTDIR\${APP_EXE}" "" "$INSTDIR\hub.ico" 0
SectionEnd

Section /o "اجرای خودکار با ویندوز" SEC_RUN
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "NiHUB" '"$INSTDIR\${APP_EXE}"'
SectionEnd

!insertmacro MUI_FUNCTION_DESCRIPTION_BEGIN
  !insertmacro MUI_DESCRIPTION_TEXT ${SEC_MAIN} "موتور NiHUB و ۱۱ گجت پیش‌فرض."
  !insertmacro MUI_DESCRIPTION_TEXT ${SEC_SM}   "میان‌بر اجرا و حذف در منوی شروع."
  !insertmacro MUI_DESCRIPTION_TEXT ${SEC_DESK} "میان‌بر روی دسکتاپ."
  !insertmacro MUI_DESCRIPTION_TEXT ${SEC_RUN}  "NiHUB هنگام ورود به ویندوز خودکار اجرا شود."
!insertmacro MUI_FUNCTION_DESCRIPTION_END

; ---------- حذف نصب ----------
Section "Uninstall"
  InitPluginsDir
  File "/oname=$PLUGINSDIR\stophub.ps1" "stophub.ps1"
  nsExec::ExecToLog 'powershell -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "$PLUGINSDIR\stophub.ps1" "$INSTDIR\${APP_EXE}"'
  Pop $0
  Sleep 400

  Delete "$INSTDIR\${APP_EXE}"
  Delete "$INSTDIR\uninst.exe"
  Delete "$INSTDIR\LICENSE"
  Delete "$INSTDIR\README.md"
  Delete "$INSTDIR\hub.ico"
  RMDir /r "$INSTDIR\gadgets"
  ; پوشهٔ دادهٔ WebView2 کنار exe (وقتی برنامه اجرا شده باشد)
  Sleep 900
  RMDir /r "$INSTDIR\${APP_EXE}.WebView2"
  Sleep 400
  RMDir /r "$INSTDIR\${APP_EXE}.WebView2"
  RMDir "$INSTDIR"

  Delete "$SMPROGRAMS\${APP_NAME}\NiHUB.lnk"
  Delete "$SMPROGRAMS\${APP_NAME}\حذف NiHUB.lnk"
  RMDir  "$SMPROGRAMS\${APP_NAME}"
  Delete "$DESKTOP\NiHUB.lnk"

  DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "NiHUB"
  DeleteRegKey HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\${APP_NAME}"
  DeleteRegKey HKCU "Software\${APP_NAME}"

  ; دادهٔ کاربر دست‌نخورده می‌ماند مگر خودش بخواهد
  ; در حذف بی‌صدا داده‌ها را نگه می‌داریم (پیام پرسیده نمی‌شود)
  IfSilent keepdata
  MessageBox MB_YESNO|MB_ICONQUESTION \
    "تنظیمات و گجت‌های شخصی شما در «$APPDATA\GadgetHub» باقی بماند؟$\r$\n$\r$\n«خیر» = پاک شود." \
    IDYES keepdata
  RMDir /r "$APPDATA\GadgetHub"
keepdata:
SectionEnd
