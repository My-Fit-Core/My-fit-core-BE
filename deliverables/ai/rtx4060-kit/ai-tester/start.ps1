param(
    [ValidateSet("demo","cuda")][string]$Mode = "demo",
    [switch]$Team,
    [int]$Port = 8765
)
$ErrorActionPreference = "Stop"
Push-Location $PSScriptRoot
try {
    $python = Join-Path $PSScriptRoot ".venv/Scripts/python.exe"
    if (!(Test-Path -LiteralPath $python)) { throw "Create .venv and install requirements first. See README.md." }
    $env:TESTER_MODE = $Mode
    $env:TESTER_AUTH = if ($Team) { "tailscale" } else { "local" }
    if (!$env:TESTER_DATA) { $env:TESTER_DATA = Join-Path $PSScriptRoot ("data/" + $Mode) }
    & $python -m uvicorn app:app --host 127.0.0.1 --port $Port --workers 1 --no-proxy-headers
    exit $LASTEXITCODE
} finally { Pop-Location }
