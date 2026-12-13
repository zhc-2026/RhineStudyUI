@echo off
chcp 65001 >nul
setlocal
cd /d "%~dp0"
title RhineStudy 启动器

echo.
echo ======================================
echo   RhineStudy 莱茵学习终端启动器
echo ======================================
echo.

where node >nul 2>nul
if errorlevel 1 goto no_node

for /f "delims=" %%v in ('node --version') do set NODE_VERSION=%%v
echo 已检测到 Node.js %NODE_VERSION%

node -e "const v=process.versions.node.split('.').map(Number);process.exit(v[0]>20||(v[0]===20&&v[1]>=19)?0:1)"
if errorlevel 1 goto old_node
echo.

if exist "node_modules" goto setup

echo 首次运行，正在安装依赖，需要联网...
echo.
if exist "package-lock.json" (
    call npm ci
) else (
    call npm install
)
if errorlevel 1 (
    echo.
    echo npm ci 失败，改用 npm install 再试一次...
    call npm install
)
if not exist "node_modules" goto install_failed
echo.
echo 依赖安装完成。
echo.

:setup
echo 正在检查在线音乐组件...
node scripts\setup-music.mjs
echo.

:start
echo 正在启动 RhineStudy...
echo 浏览器会自动打开，通常为 http://127.0.0.1:5173/
echo 关闭这个窗口即可停止服务。
echo.
call npm run dev -- --open
goto end

:no_node
echo 未检测到 Node.js。
echo.
echo 请先安装 Node.js 20.19 或更高版本：
echo   https://nodejs.org/
echo 安装完成后重新双击本文件。
echo.
pause
exit /b 1

:old_node
echo.
echo Node.js 版本过低：%NODE_VERSION%
echo Vite 7 需要 20.19 或更高版本，请更新后重新双击本文件。
echo.
pause
exit /b 1

:install_failed
echo.
echo 依赖安装失败，请检查网络后重试。
echo 国内网络可以先执行：
echo   npm config set registry https://registry.npmmirror.com
echo 然后再双击本文件。
echo.
pause
exit /b 1

:end
echo.
echo 服务已停止。
pause
