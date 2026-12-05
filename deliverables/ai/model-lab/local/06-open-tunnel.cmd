@echo off
setlocal
where cloudflared >nul 2>&1
if errorlevel 1 (
  echo Install cloudflared: winget install -e --id Cloudflare.cloudflared
  pause
  exit /b 1
)
powershell -NoProfile -Command "$ErrorActionPreference='Stop'; $s=Invoke-RestMethod 'http://127.0.0.1:18766/api/lab?action=status'; if ($s.backend -ne 'local' -or !$s.online -or !$s.versions) {exit 1}"
if errorlevel 1 (
  echo Start 05-start-local.cmd and wait for the GPU worker.
  pause
  exit /b 1
)
cloudflared tunnel --url http://127.0.0.1:18766
pause
