; Kinetic Studio (Persian Motion Subtitles) — Windows 11 Hardened NSIS Script
; Per-user installation in %LOCALAPPDATA%\KineticStudio (NO Administrator privileges required).
; Supports silent Express install (`KineticStudio-Setup.exe /S`), auto-launch on finish,
; root uninstall.exe, Windows Settings -> Apps registration, clean child-process termination,
; and optional full deletion of downloaded AI models and isolated Python .venv runtime.

!include "LogicLib.nsh"

!macro preInit
  ; Force non-elevated per-user installation under %LOCALAPPDATA%\KineticStudio
  SetRegView 64
  WriteRegExpandStr HKCU "${INSTALL_REGISTRY_KEY}" InstallLocation "$LOCALAPPDATA\KineticStudio"
  WriteRegExpandStr HKCU "${UNINSTALL_REGISTRY_KEY}" InstallLocation "$LOCALAPPDATA\KineticStudio"
!macroend

!macro customInstall
  ; Ensure isolated runtime, user-fonts, reports, and Watch Folder directories exist under %LOCALAPPDATA%\KineticStudio
  CreateDirectory "$LOCALAPPDATA\KineticStudio"
  CreateDirectory "$LOCALAPPDATA\KineticStudio\runtime"
  CreateDirectory "$LOCALAPPDATA\KineticStudio\runtime\models"
  CreateDirectory "$LOCALAPPDATA\KineticStudio\user-fonts"
  CreateDirectory "$LOCALAPPDATA\KineticStudio\reports"
  CreateDirectory "$INSTDIR\runtime"
  CreateDirectory "$INSTDIR\runtime\models"
  CreateDirectory "$INSTDIR\input"
  CreateDirectory "$INSTDIR\output"

  ; Expose standard root uninstall.exe wrapper alongside electron-builder uninstaller
  IfFileExists "$INSTDIR\Uninstall Kinetic Studio.exe" 0 +2
    CopyFiles /SILENT "$INSTDIR\Uninstall Kinetic Studio.exe" "$INSTDIR\uninstall.exe"

  ; Register clean per-user entry in Windows Settings -> Installed Apps (HKCU)
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\KineticStudio" "DisplayName" "Kinetic Studio — Persian Motion Subtitles"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\KineticStudio" "Publisher" "Kinetic Studio"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\KineticStudio" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\KineticStudio" "UninstallString" '"$INSTDIR\uninstall.exe"'
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\KineticStudio" "QuietUninstallString" '"$INSTDIR\uninstall.exe" /S'
  WriteRegDWORD HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\KineticStudio" "NoModify" 1
  WriteRegDWORD HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\KineticStudio" "NoRepair" 1

  ; In silent express mode (/S), log completion cleanly without blocking UI dialogs
  ${If} ${Silent}
    DetailPrint "Kinetic Studio silent Express install completed in $INSTDIR"
  ${EndIf}
!macroend

!macro customUnInstall
  ; 1. Cleanly terminate Kinetic Studio and any running child workers (node/python/ffmpeg/chromium)
  ;    so zero GPU VRAM locks or open file handles remain during uninstall.
  nsExec::ExecToLog 'taskkill /IM "Kinetic Studio.exe" /T /F'
  nsExec::ExecToLog 'taskkill /IM "KineticStudio.exe" /T /F'
  nsExec::ExecToLog 'powershell -NoProfile -Command "Get-Process | Where-Object { $$_.Path -and $$_.Path.StartsWith(\"$INSTDIR\") } | Stop-Process -Force -ErrorAction SilentlyContinue"'

  ; 2. Remove shortcuts and root uninstall.exe copy
  Delete "$DESKTOP\Kinetic Studio.lnk"
  Delete "$SMPROGRAMS\Kinetic Studio\Kinetic Studio.lnk"
  Delete "$SMPROGRAMS\Kinetic Studio\Uninstall Kinetic Studio.lnk"
  RMDir "$SMPROGRAMS\Kinetic Studio"
  Delete "$INSTDIR\uninstall.exe"

  ; 3. Remove HKCU Windows Apps registration
  DeleteRegKey HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\KineticStudio"

  ; 4. Optional full cleanup of ~6GB AI models, Python .venv, and isolated runtime tools
  ${IfNot} ${Silent}
    MessageBox MB_YESNO|MB_ICONQUESTION \
      "Remove downloaded Persian AI models (~4.5 GB), isolated Python 3.11 (.venv), and runtime tools (~6 GB total)?$\r$\n$\r$\nآیا مدل‌های هوش مصنوعی دانلودشده و محیط ایزوله پایتون (~۶ گیگابایت) نیز به‌طور کامل حذف شوند؟" \
      IDNO skip_runtime_purge
      RMDir /r "$INSTDIR\runtime"
      RMDir /r "$INSTDIR\resources\app\runtime"
      RMDir /r "$INSTDIR\resources\app\asr-engine\.venv"
      RMDir /r "$INSTDIR\resources\app\asr-engine\__pycache__"
      RMDir /r "$INSTDIR\resources\app\motion-studio\node_modules"
      RMDir /r "$INSTDIR\resources\app\output\.jobs"
      RMDir /r "$LOCALAPPDATA\KineticStudio\runtime"
    skip_runtime_purge:
  ${Else}
    ; In silent uninstall mode remove temporary job caches while preserving user videos in output/
    RMDir /r "$INSTDIR\resources\app\output\.jobs"
  ${EndIf}
!macroend
