@echo off
setlocal
cd /d "%~dp0"
if not exist "ai-tester\.venv\Scripts\python.exe" (
  echo Extract the update into the existing 4060 kit folder beside 03-start-vercel.cmd.
  pause
  exit /b 1
)
set "PYTHONUTF8=1"
"ai-tester\.venv\Scripts\python.exe" -u "local-lab\local\run_local.py" "%CD%"
pause
