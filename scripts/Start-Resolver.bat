@echo off
setlocal DisableDelayedExpansion
set "APP_DIR=%~dp0"
if not exist "%APP_DIR%launcher.jar" goto incomplete
set "RESOLVER_JAVA=%APP_DIR%runtime\bin\java.exe"
if exist "%RESOLVER_JAVA%" goto launch
if not defined JAVA_HOME goto find_java
set "RESOLVER_JAVA=%JAVA_HOME%\bin\java.exe"
if exist "%RESOLVER_JAVA%" goto launch

:find_java
where java.exe >nul 2>&1
if errorlevel 1 goto missing_java
set "RESOLVER_JAVA=java.exe"

:launch
"%RESOLVER_JAVA%" -Dfile.encoding=UTF-8 -jar "%APP_DIR%launcher.jar" %*
set "RESOLVER_EXIT=%ERRORLEVEL%"
if not "%RESOLVER_EXIT%"=="0" pause
exit /b %RESOLVER_EXIT%

:incomplete
echo Extract the entire Resolver ZIP before starting the app.
pause
exit /b 1

:missing_java
echo Java 17 or later is required. Use the Windows x64 ZIP with the bundled runtime.
pause
exit /b 1
