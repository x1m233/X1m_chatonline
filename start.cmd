@echo off
chcp 65001 >nul
setlocal
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo 未检测到 Node.js，请先安装 Node.js 22.5 或更高版本：https://nodejs.org/
  pause
  exit /b 1
)

if not exist "node_modules" (
  echo [1/3] 正在安装依赖...
  call npm install
  if errorlevel 1 goto :error
)

if not exist "dist\index.html" (
  echo [2/3] 正在构建前端...
  call npm run build
  if errorlevel 1 goto :error
)

echo [3/3] 正在启动 X1M Chat...
echo 默认访问地址：http://localhost:3001
echo 按 Ctrl+C 可安全停止服务。
call npm start
exit /b %errorlevel%

:error
echo.
echo 启动失败，请查看上方错误信息。
pause
exit /b 1
