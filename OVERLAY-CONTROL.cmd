@echo off
setlocal EnableExtensions
cd /d "%~dp0"
title THE MAMMOTH // OVERLAY CONTROL
color 0B

:menu
cls
echo.
echo   ================================================================
echo                    THE MAMMOTH // OVERLAY CONTROL
echo   ================================================================
echo.
call :status
echo.
echo     [1] START OVERLAY
echo     [2] STOP OVERLAY
echo     [3] RESTART OVERLAY
echo     [4] OPEN LIVE CONTROL DASHBOARD
echo     [5] OPEN GAMEPLAY SOURCE
echo     [6] OPEN LIVE CONSOLE
echo     [7] EXIT
echo.
set /p choice=  SELECT ^> 
if "%choice%"=="1" goto start
if "%choice%"=="2" goto stop
if "%choice%"=="3" goto restart
if "%choice%"=="4" goto dashboard
if "%choice%"=="5" goto gameplay
if "%choice%"=="6" goto console
if "%choice%"=="7" exit /b 0
goto menu

:status
powershell -NoProfile -Command "if(Get-NetTCPConnection -LocalPort 8099 -State Listen -ErrorAction SilentlyContinue){Write-Host '  STATUS  ONLINE  // PORT 8099' -ForegroundColor Cyan}else{Write-Host '  STATUS  OFFLINE // PORT 8099' -ForegroundColor DarkGray}"
exit /b

:start
call :isrunning
if "%running%"=="1" (
  echo.
  echo   Overlay is already online.
  timeout /t 2 /nobreak >nul
  goto menu
)
start "THE MAMMOTH // LIVE CONSOLE" "%ComSpec%" /k call "%~dp0LIVE-CONSOLE.cmd"
timeout /t 3 /nobreak >nul
start "" "http://127.0.0.1:8099/"
goto menu

:stop
powershell -NoProfile -Command "$p=Get-NetTCPConnection -LocalPort 8099 -State Listen -ErrorAction SilentlyContinue ^| Select-Object -ExpandProperty OwningProcess -Unique; if($p){$p ^| ForEach-Object {Stop-Process -Id $_ -Force}; Write-Host '  Overlay stopped.' -ForegroundColor Magenta}else{Write-Host '  Overlay was not running.' -ForegroundColor DarkGray}"
timeout /t 2 /nobreak >nul
goto menu

:restart
call :stopquiet
timeout /t 1 /nobreak >nul
start "THE MAMMOTH // LIVE CONSOLE" "%ComSpec%" /k call "%~dp0LIVE-CONSOLE.cmd"
timeout /t 3 /nobreak >nul
start "" "http://127.0.0.1:8099/"
goto menu

:dashboard
start "" "http://127.0.0.1:8099/"
goto menu

:gameplay
start "" "http://127.0.0.1:8099/gameplay.html"
goto menu

:console
call :isrunning
if "%running%"=="0" (
  start "THE MAMMOTH // LIVE CONSOLE" "%ComSpec%" /k call "%~dp0LIVE-CONSOLE.cmd"
) else (
  echo.
  echo   The live server console is already running in its own window.
  echo   Use RESTART if that window was closed while the server remained active.
  timeout /t 3 /nobreak >nul
)
goto menu

:isrunning
set running=0
for /f %%P in ('powershell -NoProfile -Command "if(Get-NetTCPConnection -LocalPort 8099 -State Listen -ErrorAction SilentlyContinue){1}else{0}"') do set running=%%P
exit /b

:stopquiet
powershell -NoProfile -Command "$p=Get-NetTCPConnection -LocalPort 8099 -State Listen -ErrorAction SilentlyContinue ^| Select-Object -ExpandProperty OwningProcess -Unique; if($p){$p ^| ForEach-Object {Stop-Process -Id $_ -Force}}"
exit /b
