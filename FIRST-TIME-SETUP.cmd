@echo off
cd /d "%~dp0"
where node >nul 2>nul || (echo Install Node.js LTS first: https://nodejs.org/ & pause & exit /b 1)
call npm install
echo Next: read SETUP.md, create the Twitch app, then run npm run setup:twitch
pause
