@echo off
setlocal
powershell.exe -NoProfile -STA -ExecutionPolicy Bypass -File "%~dp0ai-tester\install-team.ps1"
set "result=%errorlevel%"
if not "%result%"=="0" echo Installation stopped. See 00-START.html.
pause
exit /b %result%
