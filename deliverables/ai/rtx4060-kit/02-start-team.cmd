@echo off
setlocal
if not exist "%~dp0ai-tester\data\team-releases\active" (
  echo Run 01-install.cmd to register the AI team model first.
  pause
  exit /b 1
)
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0ai-tester\start.ps1" -Mode cuda -Team
set "result=%errorlevel%"
if not "%result%"=="0" pause
exit /b %result%
