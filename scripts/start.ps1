<#
  Vocalix - start backend + frontend and open the browser.
      powershell -ExecutionPolicy Bypass -File scripts\start.ps1
#>
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot

$backendPython = Join-Path $root 'backend\.venv\Scripts\python.exe'
if (-not (Test-Path $backendPython)) {
    throw 'Backend venv missing. Run scripts\setup.ps1 first.'
}
if (-not (Test-Path (Join-Path $root 'frontend\node_modules'))) {
    throw 'Frontend dependencies missing. Run scripts\setup.ps1 first.'
}

Write-Host 'Starting Vocalix backend (127.0.0.1:8000)...' -ForegroundColor Cyan
Start-Process -FilePath $backendPython `
    -ArgumentList @('-m', 'uvicorn', 'app.main:app', '--host', '127.0.0.1', '--port', '8000') `
    -WorkingDirectory (Join-Path $root 'backend') `
    -WindowStyle Minimized

Write-Host 'Starting Vocalix frontend (localhost:5173)...' -ForegroundColor Cyan
Start-Process -FilePath 'npm.cmd' -ArgumentList @('run', 'dev') `
    -WorkingDirectory (Join-Path $root 'frontend') `
    -WindowStyle Minimized

$ready = $false
for ($i = 0; $i -lt 30; $i++) {
    Start-Sleep -Seconds 1
    try {
        $health = Invoke-RestMethod 'http://127.0.0.1:8000/api/health' -TimeoutSec 2
        if ($health.status -eq 'ok') { $ready = $true; break }
    } catch { }
}
if (-not $ready) {
    Write-Host 'Backend startup timed out. Check whether port 8000 is in use.' -ForegroundColor Red
    exit 1
}

$voiceStatus = if ($health.provider.available) { "ready ($($health.model))" } else { $health.provider.reason }
Write-Host ("Voice service: {0}" -f $voiceStatus) -ForegroundColor Yellow
Start-Process 'http://localhost:5173'
Write-Host 'Vocalix is open. Close the two minimized windows to stop it.' -ForegroundColor Green
