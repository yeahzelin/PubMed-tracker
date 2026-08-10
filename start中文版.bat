@echo off
cd /d "%~dp0"
if not exist "dist\pubmed-workbench.html" (
  echo [错误] 未找到 dist\pubmed-workbench.html，请先运行 build.py 生成。
  pause
  exit /b 1
)
set "PORT=8766"
set "RUNNING_PID="
for /f "tokens=5" %%i in ('netstat -ano ^| findstr /R ":%PORT% " ^| findstr "LISTENING"') do set "RUNNING_PID=%%i"
if not defined RUNNING_PID goto START_SERVER
echo 已有服务器运行在端口 %PORT%（PID %RUNNING_PID%）。
set /p "CHOICE=停止现有服务器并重启？(Y/N)："
if /i "%CHOICE%"=="Y" goto STOP_AND_RESTART
echo 保留现有服务器，未做改动。
exit /b 0
:STOP_AND_RESTART
echo 正在停止现有服务器（PID %RUNNING_PID%）...
taskkill /PID %RUNNING_PID% /F >nul 2>&1
timeout /t 1 >nul 2>&1
:START_SERVER
echo 正在后台启动本地服务器，端口 %PORT%...
cscript //nologo "%~dp0launch-server.vbs" >nul 2>&1
timeout /t 2 >nul 2>&1
set "NEW_PID="
for /f "tokens=5" %%i in ('netstat -ano ^| findstr /R ":%PORT% " ^| findstr "LISTENING"') do set "NEW_PID=%%i"
if not defined NEW_PID (
  echo.
  echo 启动失败，请查看 server.log，或改用：
  echo   python -m http.server 8766
  echo 然后在浏览器打开 http://localhost:8766/
  pause
  exit /b 1
)
echo 服务器已在后台运行：http://localhost:%PORT%/
echo 日志写入 server.log；可随时关闭此窗口，服务器继续运行。
exit /b 0
