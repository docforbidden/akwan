; ============================================================================
; akwan-installer.nsi — مثبّت أكوان AKWAN (NSIS 3.11)
; يثبّت الحزمة الكاملة القابلة للتشغيل (التطبيق + بوابة + خدمة الغرف + قاعدة بيانات تجريبية)
; وينشئ اختصاراً على سطح المكتب بأيقونة أكوان الرسمية + اختصارات قائمة ابدأ + إزالة تثبيت.
; الترجمة: NSISDIR=<مسار nsis المستخرج> makensis -V2 akwan-installer.nsi
; ============================================================================

Unicode true
!include "MUI2.nsh"

!define APPNAME      "AKWAN"
!define APPVER       "1.0.0"
!define COMPANY      "AKWAN Team"
!define UNINSTKEY    "Software\Microsoft\Windows\CurrentVersion\Uninstall\AKWAN"

Name "AKWAN - أكوان"
OutFile "AKWAN-Setup.exe"
InstallDir "$LOCALAPPDATA\Programs\AKWAN"
InstallDirRegKey HKCU "Software\AKWAN" "InstallDir"
RequestExecutionLevel user
SetCompressor /SOLID lzma
BrandingText "فريق أكوان — AKWAN Team"

!define MUI_ICON "icon\akwan.ico"
!define MUI_UNICON "icon\akwan.ico"
!define MUI_ABORTWARNING

!define MUI_FINISHPAGE_RUN "$INSTDIR\start-akwan.cmd"
!define MUI_FINISHPAGE_RUN_TEXT "تشغيل أكوان الآن | Run AKWAN now"

!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "English"
!insertmacro MUI_LANGUAGE "Arabic"

; ── نصوص ثنائية اللغة ──
LangString DescWelcome  ${LANG_ENGLISH} "AKWAN installer will install the complete local runtime (app + gateway + realtime service + demo database) on your computer."
LangString DescWelcome  ${LANG_ARABIC}  "سيثبّت هذا المثبّت الحزمة الكاملة لأكوان على حاسوبك: التطبيق + البوابة + خدمة الغرف الفورية + قاعدة بيانات تجريبية، مع اختصار على سطح المكتب بأيقونة أكوان."
LangString DescDirs     ${LANG_ENGLISH} "Destination folder (recommended: keep the default under your user folder)."
LangString DescDirs     ${LANG_ARABIC}  "اختر مجلد التثبيت (يُنصح بالإبقاء على الافتراضي داخل مجلد المستخدم حتى تعمل ميزة الحفظ بدون صلاحيات مدير)."
LangString DescFiles    ${LANG_ENGLISH} "Copying AKWAN files (this takes a few minutes)..."
LangString DescFiles    ${LANG_ARABIC}  "جارٍ نسخ ملفات أكوان (قد يستغرق بضع دقائق)..."
LangString DescShort    ${LANG_ENGLISH} "Creating desktop and Start-menu shortcuts..."
LangString DescShort    ${LANG_ARABIC}  "جارٍ إنشاء الاختصارات: سطح المكتب وقائمة ابدأ..."

; ── قسم التثبيت ──
Section "Install" SEC_INST
  SetOutPath "$INSTDIR"
  DetailPrint "$(DescFiles)"
  File /r "payload\*"

  SetOutPath "$INSTDIR\brand"
  DetailPrint "$(DescShort)"

  ; اختصار سطح المكتب بأيقونة أكوان الرسمية
  CreateShortCut "$DESKTOP\AKWAN.lnk" "$INSTDIR\runtime\node.exe" '"$INSTDIR\launcher.js"' "$INSTDIR\brand\akwan.ico" 0 SW_SHOWNORMAL "" "AKWAN - أكوان"

  ; اختصارات قائمة ابدأ
  CreateDirectory "$SMPROGRAMS\AKWAN"
  CreateShortCut "$SMPROGRAMS\AKWAN\AKWAN.lnk" "$INSTDIR\runtime\node.exe" '"$INSTDIR\launcher.js"' "$INSTDIR\brand\akwan.ico" 0 SW_SHOWNORMAL "" "AKWAN - أكوان"
  CreateShortCut "$SMPROGRAMS\AKWAN\AKWAN Stop.bat" "$INSTDIR\stop-akwan.bat"
  CreateShortCut "$SMPROGRAMS\AKWAN\AKWAN README.lnk" "$INSTDIR\README-local.txt"
  CreateShortCut "$SMPROGRAMS\AKWAN\Uninstall AKWAN.lnk" "$INSTDIR\uninstall.exe"

  ; إزالة التثبيت + سجل ويندوز (يظهر في التطبيقات المثبتة)
  WriteUninstaller "$INSTDIR\uninstall.exe"
  WriteRegStr HKCU "Software\AKWAN" "InstallDir" "$INSTDIR"
  WriteRegStr HKCU "${UNINSTKEY}" "DisplayName"     "AKWAN - أكوان"
  WriteRegStr HKCU "${UNINSTKEY}" "DisplayVersion"  "${APPVER}"
  WriteRegStr HKCU "${UNINSTKEY}" "Publisher"       "${COMPANY}"
  WriteRegStr HKCU "${UNINSTKEY}" "DisplayIcon"     "$INSTDIR\brand\akwan.ico"
  WriteRegStr HKCU "${UNINSTKEY}" "UninstallString" '"$INSTDIR\uninstall.exe"'
  WriteRegDWORD HKCU "${UNINSTKEY}" "NoModify" 1
  WriteRegDWORD HKCU "${UNINSTKEY}" "NoRepair" 1
  WriteRegStr HKCU "${UNINSTKEY}" "InstallLocation" "$INSTDIR"
SectionEnd

; ── قسم إزالة التثبيت ──
Section "Uninstall"
  ; إيقاف أي خدمات عاملة أولاً
  nsExec::ExecToLog 'taskkill /f /im node.exe'
  nsExec::ExecToLog 'taskkill /f /im caddy.exe'
  Sleep 600
  Delete "$DESKTOP\AKWAN.lnk"
  RMDir /r "$SMPROGRAMS\AKWAN"
  RMDir /r "$INSTDIR"
  DeleteRegKey HKCU "${UNINSTKEY}"
  DeleteRegKey HKCU "Software\AKWAN"
SectionEnd
