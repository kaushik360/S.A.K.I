# SAKI desktop launcher (used by the "SAKI" desktop shortcut through launch.vbs, which
# runs it without a console window).
#
# 1. Starts the backend (python src\api_server.py) and the dashboard dev server
#    (npm --prefix frontend run dev) hidden, unless they're already running.
#    Their output goes to data\logs\backend.log and data\logs\frontend.log.
# 2. Starts SAKI on the desktop (Electron) and waits until you Quit her.
# 3. Then stops the backend and dev server again, but only the ones it started.
#
# Problems are shown in a message box (there is no console to print to).

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root
Add-Type -AssemblyName System.Windows.Forms

function Show-Error([string]$text) {
    [System.Windows.Forms.MessageBox]::Show($text, 'SAKI', 'OK', 'Error') | Out-Null
}
function Test-Up([string]$url) {
    try { Invoke-WebRequest $url -UseBasicParsing -TimeoutSec 2 | Out-Null; return $true } catch { return $false }
}

$backendUrl = 'http://127.0.0.1:8000/health'
# 127.0.0.1, not localhost: Vite listens on IPv4 only and PowerShell tries IPv6 first.
$frontendUrl = 'http://127.0.0.1:5173'

if (-not (Get-Command python -ErrorAction SilentlyContinue)) { Show-Error 'Python was not found (install Python 3.10 and add it to PATH).'; exit 1 }
if (-not (Get-Command npm -ErrorAction SilentlyContinue)) { Show-Error 'Node.js was not found (https://nodejs.org).'; exit 1 }
if (-not (Test-Path '.env')) { Show-Error 'The .env file is missing: copy .env.example to .env and put your API keys in it.'; exit 1 }
if (-not (Test-Path 'desktop\node_modules')) { Show-Error 'Run "npm --prefix desktop install" once first.'; exit 1 }
if (-not (Test-Path 'frontend\node_modules')) { Show-Error 'Run "npm --prefix frontend install" once first.'; exit 1 }

$logs = Join-Path $root 'data\logs'
New-Item -ItemType Directory -Force $logs | Out-Null
$started = @()
# The backend prints emoji; redirected to a file, Python would crash on Windows' default encoding.
$env:PYTHONIOENCODING = 'utf-8'

if (-not (Test-Up $backendUrl)) {
    $started += Start-Process python -ArgumentList '-u', 'src\api_server.py' -WindowStyle Hidden -PassThru `
        -RedirectStandardOutput "$logs\backend.log" -RedirectStandardError "$logs\backend.err.log"
}
if (-not (Test-Up $frontendUrl)) {
    $started += Start-Process cmd -ArgumentList '/c', 'npm --prefix frontend run dev' -WindowStyle Hidden -PassThru `
        -RedirectStandardOutput "$logs\frontend.log" -RedirectStandardError "$logs\frontend.err.log"
}

# Wait for both (up to 90 s). Electron waits for the dashboard itself, but SAKI
# can't think without the backend.
$end = (Get-Date).AddSeconds(90)
while (-not ((Test-Up $backendUrl) -and (Test-Up $frontendUrl))) {
    if ((Get-Date) -gt $end) {
        Show-Error "SAKI didn't start within 90 seconds.`n`nSee data\logs\backend.err.log and data\logs\frontend.log."
        foreach ($p in $started) { & taskkill /T /F /PID $p.Id 2>$null | Out-Null }
        exit 1
    }
    Start-Sleep -Milliseconds 700
}

# SAKI on the desktop. If she's already open, Electron just shows her and exits at once.
$electron = Join-Path $root 'desktop\node_modules\electron\dist\electron.exe'
Start-Process $electron -ArgumentList "`"$root\desktop`"" -Wait

# If she was already open (or the old window was still closing), that Electron
# exited at once: keep the backend running until the SAKI that IS open quits,
# instead of taking her brain away right now.
function Test-SakiOpen {
    $mine = Get-CimInstance Win32_Process -Filter "Name = 'electron.exe'" -ErrorAction SilentlyContinue |
        Where-Object { $_.CommandLine -and $_.CommandLine -like "*$root\desktop*" -and $_.CommandLine -notlike '*--type=*' }
    return [bool]$mine
}
while (Test-SakiOpen) { Start-Sleep -Seconds 2 }

# She was quit: stop what this launcher started (whole process trees: cmd -> npm -> node).
foreach ($p in $started) { & taskkill /T /F /PID $p.Id 2>$null | Out-Null }
