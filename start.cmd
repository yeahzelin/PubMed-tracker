@echo off
cd /d "%~dp0"

if not exist "dist\pubmed-workbench.html" (
  echo [ERROR] dist\pubmed-workbench.html not found. Run build.py first.
  pause
  exit /b 1
)

REM Prefer WorkBuddy-managed Node, fall back to node in PATH
set "NODE_EXE=node"
if exist "%USERPROFILE%\.workbuddy\binaries\node\versions\22.22.2\node.exe" (
  set "NODE_EXE=%USERPROFILE%\.workbuddy\binaries\node\versions\22.22.2\node.exe"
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
echo Starting local server on port %PORT%, your browser will open automatically...
"%NODE_EXE%" serve.js
if errorlevel 1 (
  echo.
  echo Failed to start: ensure Node.js is installed (https://nodejs.org), or use:
  echo   python -m http.server 8766
  echo then open http://localhost:8766/ in your browser
  pause
)
