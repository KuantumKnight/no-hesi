@echo off
cd /d "%~dp0"
if not exist "node_modules\vite\package.json" (
  call npm ci
  if errorlevel 1 goto failed
)
call npm run drive -- --integrated
if not errorlevel 1 exit /b 0
:failed
echo Launch failed. Check Node.js and Google Chrome are installed.
pause
