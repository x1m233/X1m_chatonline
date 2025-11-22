@echo off

REM 检查是否存在node_modules目录，如果不存在则安装依赖
if not exist "node_modules" (
    echo 安装依赖中...
    npm install
)

REM 启动服务器在5491端口（用户之前使用的端口）
echo 启动聊天服务器...
echo 服务器将在5491端口启动...
echo 按 Ctrl+C 停止服务器
node server.js 5491
