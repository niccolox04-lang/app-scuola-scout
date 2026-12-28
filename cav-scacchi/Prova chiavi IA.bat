@echo off
chcp 65001 >nul
cd /d "%~dp0"
title Chiavi IA di CAV-Scacchi
where node >nul 2>nul || (echo Manca Node.js: installalo da nodejs.org e riprova. & pause & exit /b 1)
node --no-warnings scripts\chiavi-ia.mjs
echo.
pause
