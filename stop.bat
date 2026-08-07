@echo off
REM Fixed server port (must match start.cmd / serve.js)
set "PORT=8766"

set "RUNNING_PID="
for /f "tokens=5" %%i in ('netstat -ano ^| findstr /R ":%PORT% " ^| findstr "LISTENING"') do set "RUNNING_PID=%%i"

if not defined RUNNING_PID (
  echo No server is running on port %PORT%.
  exit /b 0
)

echo Stopping server on port %PORT% (PID %RUNNING_PID%)...
taskkill /PID %RUNNING_PID% /F >nul 2>&1
if errorlevel 1 (
  echo Failed to stop the server. Try running this script as administrator.
  exit /b 1
)
echo Server stopped.
exit /b 0
