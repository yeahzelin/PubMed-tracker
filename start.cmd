@echo off
cd /d "%~dp0"

if not exist "dist\pubmed-workbench.html" (
  echo [ERROR] dist\pubmed-workbench.html not found. Run build.py first.
  pause
  exit /b 1
)

REM Fixed server port (single instance only)
set "PORT=8766"

REM Detect whether a server is already listening on the fixed port
set "RUNNING_PID="
for /f "tokens=5" %%i in ('netstat -ano ^| findstr /R ":%PORT% " ^| findstr "LISTENING"') do set "RUNNING_PID=%%i"

if not defined RUNNING_PID goto START_SERVER

echo A server is already running on port %PORT% (PID %RUNNING_PID%).
set /p "CHOICE=Stop the existing server and restart? (Y/N): "
if /i "%CHOICE%"=="Y" goto STOP_AND_RESTART
echo Keeping the existing server. Nothing to do.
exit /b 0

:STOP_AND_RESTART
echo Stopping existing server (PID %RUNNING_PID%)...
taskkill /PID %RUNNING_PID% /F >nul 2>&1
timeout /t 1 >nul 2>&1

:START_SERVER
echo Starting local server in the background on port %PORT%...
cscript //nologo "%~dp0launch-server.vbs" >nul 2>&1
timeout /t 2 >nul 2>&1

REM Re-check that the server actually came up
set "NEW_PID="
for /f "tokens=5" %%i in ('netstat -ano ^| findstr /R ":%PORT% " ^| findstr "LISTENING"') do set "NEW_PID=%%i"
if not defined NEW_PID (
  echo.
  echo Failed to start the server. Check server.log for details, or use:
  echo   python -m http.server 8766
  echo then open http://localhost:8766/ in your browser
  pause
  exit /b 1
)

echo Server is running in the background on http://localhost:%PORT%/
echo Logs are written to server.log
echo You can close this window; the server keeps running.
exit /b 0
