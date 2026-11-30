<#
  Vocalix - one-time setup. Run from PowerShell:
      powershell -ExecutionPolicy Bypass -File scripts\setup.ps1
#>
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot

Write-Host '== Vocalix setup ==' -ForegroundColor Cyan

function Check-Command([string]$name, [string]$hint) {
    if (-not (Get-Command $name -ErrorAction SilentlyContinue)) {
        throw "Missing $name. $hint"
    }
    $version = & $name --version 2>&1 | Select-Object -First 1
    Write-Host ("  {0}: {1}" -f $name, $version)
}

Check-Command 'python' 'Install Python 3.11+ from https://www.python.org/downloads/'
Check-Command 'npm.cmd' 'Install Node.js 20+ from https://nodejs.org/'

$venvPython = Join-Path $root 'backend\.venv\Scripts\python.exe'
if (-not (Test-Path $venvPython)) {
    Write-Host 'Creating Python virtual environment...' -ForegroundColor Yellow
    & python -m venv (Join-Path $root 'backend\.venv')
}

Write-Host 'Installing backend dependencies...' -ForegroundColor Yellow
& $venvPython -m pip install --upgrade pip | Out-Null
& $venvPython -m pip install -r (Join-Path $root 'backend\requirements.txt')

Write-Host 'Installing frontend dependencies...' -ForegroundColor Yellow
Push-Location (Join-Path $root 'frontend')
try {
    & npm.cmd install
} finally {
    Pop-Location
}

Write-Host ''
Write-Host 'External dependencies:' -ForegroundColor Cyan
if (Get-Command ffmpeg -ErrorAction SilentlyContinue) {
    Write-Host '  FFmpeg: OK'
} else {
    Write-Host '  FFmpeg: missing - MP3 export disabled until FFmpeg is on PATH.' -ForegroundColor Yellow
}

$envFile = Join-Path $root 'backend\.env'
$key = $env:DASHSCOPE_API_KEY
if (-not $key -and (Test-Path $envFile)) {
    $match = Select-String -Path $envFile -Pattern '^\s*DASHSCOPE_API_KEY\s*=\s*(.+)$' | Select-Object -First 1
    if ($match) {
        $key = $match.Matches.Groups[1].Value.Trim().Trim('"', "'")
    }
}
if ($key) {
    Write-Host '  Alibaba API key: configured'
} else {
    Write-Host ("  Alibaba API key: missing - put DASHSCOPE_API_KEY=sk-... in {0}" -f $envFile) -ForegroundColor Yellow
}
Write-Host '  Note: reference audio is uploaded to Alibaba Cloud and billed per call.' -ForegroundColor Yellow

Write-Host ''
Write-Host 'Done. Next:' -ForegroundColor Green
Write-Host '  1) Put DASHSCOPE_API_KEY=sk-... in backend\.env'
Write-Host '  2) Check config: backend\.venv\Scripts\python.exe scripts\test_tts.py (no cost)'
Write-Host '  3) Start: powershell -ExecutionPolicy Bypass -File scripts\start.ps1'
