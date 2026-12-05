@echo off
rem ======================================================================
rem  SAKI launcher - double-click to start SAKI.
rem
rem  Starts the backend (python src\api_server.py) and the dashboard
rem  (npm run dev) in their own windows, waits until both answer, then
rem  opens http://localhost:5173 in your browser.
rem  Already running? It reuses them instead of starting a second copy.
rem  To stop SAKI: close the "SAKI Backend" and "SAKI Frontend" windows.
rem
rem  Option:  start_saki.bat --no-browser   (start without opening the browser)
rem ======================================================================
setlocal
title SAKI Launcher
cd /d "%~dp0"

set "BACKEND_URL=http://127.0.0.1:8000/health"
set "FRONTEND_URL=http://localhost:5173"

echo.
echo   ========================================
echo      SAKI  -  your AI companion
echo   ========================================
echo.

rem ---- 1. Check the basics ---------------------------------------------
where python >nul 2>nul
if errorlevel 1 (
    echo   [X] Python was not found. Install Python 3.10 and tick "Add to PATH".
    goto :fail
)
where npm >nul 2>nul
if errorlevel 1 (
    echo   [X] Node.js was not found. Install it from https://nodejs.org
    goto :fail
)
if not exist ".env" (
    echo   [X] The .env file is missing.
    echo       Copy .env.example to .env and put your API keys in it.
    goto :fail
)
echo   [OK] Python, Node.js and .env found

rem ---- 2. First run: install the dashboard's packages ------------------
if not exist "frontend\node_modules" (
    echo   [..] First run: installing dashboard packages, this takes a minute...
    call npm --prefix frontend install
    if errorlevel 1 (
        echo   [X] npm install failed - see the messages above.
        goto :fail
    )
)

rem ---- 3. Start the backend (unless it's already running) ------------
call :is_up "%BACKEND_URL%"
if errorlevel 1 (
    echo   [..] Starting the backend...
    start "SAKI Backend" cmd /k "title SAKI Backend && python src\api_server.py"
) else (
    echo   [OK] Backend already running
)

rem ---- 4. Start the dashboard (unless it's already running) ----------
call :is_up "%FRONTEND_URL%"
if errorlevel 1 (
    echo   [..] Starting the dashboard...
    start "SAKI Frontend" cmd /k "title SAKI Frontend && npm --prefix frontend run dev"
) else (
    echo   [OK] Dashboard already running
)

rem ---- 5. Wait until both answer (up to 90 seconds) ------------------
echo   [..] Waiting for SAKI to wake up...
powershell -NoProfile -Command ^
  "$end = (Get-Date).AddSeconds(90);" ^
  "while ((Get-Date) -lt $end) {" ^
  "  try { Invoke-WebRequest '%BACKEND_URL%' -UseBasicParsing -TimeoutSec 2 | Out-Null;" ^
  "        Invoke-WebRequest '%FRONTEND_URL%' -UseBasicParsing -TimeoutSec 2 | Out-Null; exit 0 }" ^
  "  catch { Start-Sleep -Seconds 1 } }; exit 1"
if errorlevel 1 (
    echo   [X] SAKI did not start within 90 seconds.
    echo       Look at the "SAKI Backend" and "SAKI Frontend" windows for the error,
    echo       or see docs\TROUBLESHOOTING.md
    goto :fail
)
echo   [OK] Backend and dashboard are up

rem ---- 6. Open the dashboard -----------------------------------------
if /i "%~1"=="--no-browser" (
    echo   [OK] Ready at %FRONTEND_URL%
) else (
    echo   [OK] Opening %FRONTEND_URL%
    start "" "%FRONTEND_URL%"
)
rem ---- 7. Phone address (only if phone access was set up) --------------
rem (setup_phone_access.bat, see docs\PHONE_ACCESS.md)
where tailscale >nul 2>nul
if not errorlevel 1 (
    for /f "usebackq delims=" %%u in (`powershell -NoProfile -Command "try { $s = tailscale status --json | ConvertFrom-Json; $d = $s.Self.DNSName.TrimEnd('.'); $st = tailscale serve status; if ($d -and ($st -match '5173')) { 'https://' + $d; if ($st -match ':8080') { 'http://' + (tailscale ip -4) + ':8080' } } } catch {}"`) do echo   [OK] On your phone: %%u
)
echo.
echo   To stop SAKI, close the "SAKI Backend" and "SAKI Frontend" windows.
echo.
rem short pause so you can read this (ping works everywhere, timeout does not)
ping -n 6 127.0.0.1 >nul
exit /b 0

rem ---- helpers --------------------------------------------------------
:is_up
rem Exit code 0 if the URL answers, 1 if not.
powershell -NoProfile -Command "try { Invoke-WebRequest '%~1' -UseBasicParsing -TimeoutSec 2 | Out-Null; exit 0 } catch { exit 1 }"
exit /b %errorlevel%

:fail
echo.
pause
exit /b 1
