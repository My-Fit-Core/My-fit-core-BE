param(
    [Parameter(Mandatory)][string]$Photo,
    [ValidatePattern('^[0-9a-f]{40}$')][string]$Revision = "4978ddce9247691d23e049a21b27c6b0fb9de409",
    [string]$Repository = "https://github.com/My-Fit-Core/My-fit-core-ai.git",
    [ValidateRange(0, 2147483647)][int]$PullRequest = 0
)
$ErrorActionPreference = "Stop"
function Invoke-Checked($Program, [string[]]$Arguments) {
    & $Program @Arguments
    if ($LASTEXITCODE -ne 0) { throw "$Program failed ($LASTEXITCODE)." }
}
$imagePath = (Resolve-Path -LiteralPath $Photo).Path
$releaseDir = Join-Path $PSScriptRoot "data/team-releases/$Revision"
$sourceDir = Join-Path $releaseDir "source"
$envDir = Join-Path $releaseDir "venv"
$teamPython = Join-Path $envDir "Scripts/python.exe"
$testerPython = Join-Path $PSScriptRoot ".venv/Scripts/python.exe"
if (!(Test-Path -LiteralPath $testerPython)) { throw "Run setup-gpu.ps1 first." }
New-Item -ItemType Directory -Path $releaseDir -Force | Out-Null
$newCheckout = !(Test-Path -LiteralPath $sourceDir)
if ($newCheckout) {
    Invoke-Checked git @("clone", "--no-checkout", "--", $Repository, $sourceDir)
}
if ($PullRequest) {
    Invoke-Checked git @("-C", $sourceDir, "fetch", "--no-tags", "origin", "refs/pull/$PullRequest/head")
    if ((& git -C $sourceDir rev-parse FETCH_HEAD) -ne $Revision) { throw 'PR head changed. Register the new revision.' }
}
if ($newCheckout) {
    Invoke-Checked git @("-C", $sourceDir, "checkout", "--detach", $Revision)
}
$head = & git -C $sourceDir rev-parse HEAD
if ($LASTEXITCODE -ne 0 -or $head -ne $Revision) { throw "Check the release checkout at $sourceDir." }
$changes = & git -C $sourceDir status --porcelain
if ($LASTEXITCODE -ne 0 -or $changes) { throw "Use a clean release checkout." }
$registerArgs = @((Join-Path $PSScriptRoot "team_model.py"), "register", $sourceDir, $teamPython, $imagePath)
if ($PullRequest) { $registerArgs += @("--pr", "$PullRequest") }
if (Test-Path -LiteralPath (Join-Path $PSScriptRoot "data/team-releases/$Revision.json")) {
    Invoke-Checked $testerPython $registerArgs
    return
}
if (!(Test-Path -LiteralPath $teamPython)) {
    Invoke-Checked py @("-3.11", "-m", "venv", $envDir)
}
Invoke-Checked $teamPython @("-m", "pip", "install", "torch==2.8.0", "torchvision==0.23.0", "--index-url", "https://download.pytorch.org/whl/cu126")
Invoke-Checked $teamPython @("-m", "pip", "install", "-r", (Join-Path $sourceDir "requirements-ml.txt"), "transformers==4.57.3")
Invoke-Checked $teamPython @((Join-Path $sourceDir "scripts/download_weights.py"))
Invoke-Checked $testerPython $registerArgs
