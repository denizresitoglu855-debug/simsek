@echo off
where node >nul 2>nul || (echo Simsek kodunu calistirmak icin Node.js gerekli: https://nodejs.org & exit /b 1)
node "%~dp0simsek.mjs" %*
