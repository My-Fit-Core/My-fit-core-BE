param([string]$Photo = "")
$ErrorActionPreference = "Stop"
Push-Location $PSScriptRoot
try {
    $python = Join-Path $PSScriptRoot ".venv/Scripts/python.exe"
    if (!(Test-Path -LiteralPath $python)) {
        py -3.11 -m venv .venv
        if ($LASTEXITCODE -ne 0) { throw "Install Python 3.11 (64-bit) and retry." }
    }
    & $python -c "import sys; assert (3,11) <= sys.version_info[:2] <= (3,13), 'Use Python 3.11 to 3.13 for this GPU environment.'"
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
    & $python -m pip install torch==2.8.0 torchvision==0.23.0 --index-url https://download.pytorch.org/whl/cu126
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
    & $python -m pip install -r requirements-gpu.txt
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
    if ($Photo) { & $python check_gpu.py $Photo } else { & $python check_gpu.py }
    exit $LASTEXITCODE
} finally { Pop-Location }
