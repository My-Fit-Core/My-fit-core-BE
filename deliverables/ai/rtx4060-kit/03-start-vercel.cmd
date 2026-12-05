@echo off
setlocal
cd /d "%~dp0"
if not exist "4060-connection.json" (
  echo Copy the private 4060-connection.json next to this file.
  pause
  exit /b 1
)
if not exist "ai-tester\.venv\Scripts\python.exe" (
  echo Run 01-install.cmd first.
  pause
  exit /b 1
)
set "PYTHONUTF8=1"
"ai-tester\.venv\Scripts\python.exe" -u "ai-tester\vercel_worker.py"
pause
