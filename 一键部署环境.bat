@echo off
chcp 65001 >nul
cd /d "%~dp0"

echo Image To Slice - 一键部署环境
echo -----------------------------------
echo.

where node >nul 2>nul
if errorlevel 1 (
  echo 未检测到 Node.js。
  echo 本插件需要先安装 Node.js 20.19 或更高版本。
  echo 下载地址：https://nodejs.org/
  echo.
  echo 我会帮你打开 Node.js 下载页面。
  echo 安装完成后，请重新打开终端，输入下面两条命令验证：
  echo.
  echo node -v
  echo npm -v
  echo.
  echo 如果能看到 v20.19.x、v22.x.x 这类版本号，就说明安装好了。
  echo 然后重新双击本文件。
  echo.
  start "" "https://nodejs.org/"
  pause
  exit /b 1
)

where npm >nul 2>nul
if errorlevel 1 (
  echo 未检测到 npm。
  echo npm 通常会随 Node.js 一起安装。
  echo 请重新安装 Node.js 20.19 或更高版本，然后重新双击本文件。
  echo 下载地址：https://nodejs.org/
  echo.
  echo 安装完成后，请重新打开终端，输入下面两条命令验证：
  echo.
  echo node -v
  echo npm -v
  echo.
  echo 如果两条命令都能看到版本号，就说明安装好了。
  echo.
  start "" "https://nodejs.org/"
  pause
  exit /b 1
)

node scripts\deploy.js %*
set EXIT_CODE=%ERRORLEVEL%
echo.
pause
exit /b %EXIT_CODE%
