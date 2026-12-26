@echo off
title Simsek
where node >nul 2>nul && (node "%~dp0simsek.mjs" "%~1") || (where node >nul 2>nul || echo Simsek kodunu calistirmak icin Node.js gerekli: https://nodejs.org)
echo.
pause
