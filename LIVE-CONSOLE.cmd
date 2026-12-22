@echo off
cd /d "%~dp0"
title THE MAMMOTH // LIVE CONSOLE
color 0B
mode con: cols=104 lines=34 >nul 2>nul
cls
echo.
echo   ==============================================================================
echo                         THE MAMMOTH // LIVE CONSOLE
echo                      ITSSIVAAS TWITCH OVERLAY SYSTEM
echo   ==============================================================================
echo.
echo   STATUS   Starting overlay services...
echo   CONTROL  http://127.0.0.1:8099/
echo   GAMEPLAY http://127.0.0.1:8099/gameplay.html
echo.
if not exist node_modules (
  echo   SETUP    Installing required packages...
  call npm install
)
echo   SIGNAL   Console is live. Keep this window open while streaming.
echo   ------------------------------------------------------------------------------
echo.
call npm start
echo.
echo   Overlay server stopped. Press any key to close this console.
pause >nul
