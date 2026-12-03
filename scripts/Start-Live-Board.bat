@echo off
setlocal DisableDelayedExpansion
set "APP_DIR=%~dp0"
if exist "%APP_DIR%live-board\server.mjs" goto check_node
set "APP_DIR=%~dp0..\"
if not exist "%APP_DIR%live-board\server.mjs" goto incomplete

:check_node
where node.exe >nul 2>&1
if errorlevel 1 goto missing_node
node.exe -e "if (Number(process.versions.node.split('.')[0]) < 22) process.exit(1)" >nul 2>&1
if errorlevel 1 goto missing_node
pushd "%APP_DIR%" || goto incomplete
node.exe "live-board\server.mjs" --open %*
set "APP_EXIT=%ERRORLEVEL%"
popd
if not "%APP_EXIT%"=="0" pause
exit /b %APP_EXIT%

:missing_node
echo Install Node.js 22 or later and make sure node.exe is on PATH.
pause
exit /b 1

:incomplete
echo Extract the entire Resolver package before opening the live board.
pause
exit /b 1
