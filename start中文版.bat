@echo off
cd /d "%~dp0"
if not exist "dist\pubmed-workbench.html" (
  echo [错误] 未找到 dist\pubmed-workbench.html，请先运行 build.py 生成。
  pause
  exit /b 1
)
REM 优先用 WorkBuddy 管理的 Node，否则用 PATH 中的 node
set "NODE_EXE=node"
if exist "%USERPROFILE%\.workbuddy\binaries\node\versions\22.22.2\node.exe" (
  set "NODE_EXE=%USERPROFILE%\.workbuddy\binaries\node\versions\22.22.2\node.exe"
)
echo 正在启动本地服务器，浏览器将自动打开…
"%NODE_EXE%" serve.js
if errorlevel 1 (
  echo.
  echo 启动失败：请确认已安装 Node.js（https://nodejs.org），或改用：
  echo   python -m http.server 8766
  echo 然后在浏览器打开 http://localhost:8766/
  pause
)
