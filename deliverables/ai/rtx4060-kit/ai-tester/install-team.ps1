$ErrorActionPreference = 'Stop'
Push-Location -LiteralPath $PSScriptRoot
try {
    foreach ($command in 'nvidia-smi', 'py', 'git') {
        if (-not (Get-Command $command -ErrorAction SilentlyContinue)) {
            throw "Missing prerequisite: $command. Open 00-START.html."
        }
    }
    & nvidia-smi --query-gpu=name,memory.total,driver_version --format=csv
    if ($LASTEXITCODE -ne 0) { throw 'Check the NVIDIA driver.' }
    & py -3.11 -c "import sys, struct; print(sys.version); assert struct.calcsize('P') == 8, '64-bit Python required'"
    if ($LASTEXITCODE -ne 0) { throw 'Install 64-bit Python 3.11 with the py launcher.' }

    Add-Type -AssemblyName System.Windows.Forms
    $dialog = New-Object System.Windows.Forms.OpenFileDialog
    $dialog.Title = 'Select one clear garment photo (JPG, PNG or WebP)'
    $dialog.Filter = 'Garment photo|*.jpg;*.jpeg;*.png;*.webp'
    try {
        if ($dialog.ShowDialog() -ne [System.Windows.Forms.DialogResult]::OK) { throw 'Photo selection cancelled.' }
        $photo = $dialog.FileName
    } finally { $dialog.Dispose() }

    & powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\setup-gpu.ps1 -Photo $photo
    if ($LASTEXITCODE -ne 0) { throw 'GPU setup did not finish. Read the first error above.' }
    & powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\setup-team-model.ps1 -Photo $photo
    if ($LASTEXITCODE -ne 0) { throw 'Team model registration did not finish. Read the first error above.' }
    & .\.venv\Scripts\python.exe -c "from PIL import Image,ImageOps; import sys; ImageOps.exif_transpose(Image.open(sys.argv[1])).convert('RGB').save('data/vercel-reference.jpg',quality=94)" $photo
    if ($LASTEXITCODE -ne 0) { throw 'Could not save the local reference photo.' }
    Write-Host 'Installation complete. Run 03-start-vercel.cmd for the Vercel test page.'
} catch {
    Write-Host $_.Exception.Message -ForegroundColor Red
    exit 1
} finally { Pop-Location }
