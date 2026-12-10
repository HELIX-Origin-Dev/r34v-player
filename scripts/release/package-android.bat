@echo off
setlocal
for %%I in ("%~dp0..\..") do set "REPO_ROOT=%%~fI"
if "%~1"=="" (
  node "%REPO_ROOT%\scripts\release\_runner.mjs" --os=android --variant=debug
) else (
  node "%REPO_ROOT%\scripts\release\_runner.mjs" --os=android --variant="%~1"
)
exit /b %errorlevel%
