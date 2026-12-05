@echo off
rem ======================================================================
rem  SAKI phone access - run this ONCE after installing Tailscale.
rem
rem  It tells Tailscale to forward https://<this-pc>.<tailnet>.ts.net to
rem  SAKI on this PC (only YOUR Tailscale devices can open that address):
rem    /     -> the dashboard (port 5173)
rem    /ws   -> SAKI's "phone door" (port 8100, paired devices only)
rem  Tailscale remembers this, also after a restart.
rem  To undo it:  tailscale serve reset
rem
rem  Full guide: docs\PHONE_ACCESS.md
rem ======================================================================
setlocal
title SAKI phone access setup
cd /d "%~dp0"

echo.
echo   SAKI phone access setup
echo   =======================
echo.

where tailscale >nul 2>nul
if errorlevel 1 (
    echo   [X] Tailscale is not installed.
    echo       Install it from https://tailscale.com/download/windows and sign in,
    echo       then run this file again.
    goto :done
)

tailscale status >nul 2>nul
if errorlevel 1 (
    echo   [X] Tailscale is installed but not signed in / connected.
    echo       Open Tailscale from the system tray and sign in, then run this again.
    goto :done
)
echo   [OK] Tailscale is running

echo   [..] Setting up https forwarding. If Tailscale prints a link to enable
echo        HTTPS or Serve, open it, click Enable, and come back here.
tailscale serve --bg http://127.0.0.1:5173
if errorlevel 1 goto :failed
tailscale serve --bg --set-path /ws http://127.0.0.1:8100
if errorlevel 1 goto :failed
rem Same dashboard by IP address (http://100.x.y.z:8080), for phones whose
rem DNS can't find the ts.net name. The dashboard passes /ws on to port 8100.
tailscale serve --bg --tcp=8080 tcp://127.0.0.1:5173
if errorlevel 1 goto :failed

echo.
echo   [OK] Done. Current setup:
tailscale serve status
echo.
for /f "usebackq delims=" %%i in (`tailscale ip -4`) do echo   [OK] If the https address doesn't open on the phone, use http://%%i:8080
echo.
echo   Next: start SAKI (start_saki.bat), open the https address above on your
echo   phone (with the Tailscale app on), and pair it from SAKI's Devices panel.
goto :done

:failed
echo.
echo   [X] Tailscale couldn't set up forwarding - see the message above,
echo       and docs\PHONE_ACCESS.md (Troubleshooting).

:done
echo.
pause
