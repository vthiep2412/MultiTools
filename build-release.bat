@echo off
setlocal
cd /d "%~dp0"

set "NO_PAUSE="
if /i "%~1"=="--no-pause" set "NO_PAUSE=1"

where bun >nul 2>nul
if not %errorlevel%==0 (
  echo Error: bun was not found in PATH.
  if not defined NO_PAUSE pause
  exit /b 1
)

call bun scripts\pack-release.mjs %*
if not %errorlevel%==0 (
  echo.
  echo Build failed.
  if not defined NO_PAUSE pause
  exit /b %errorlevel%
)

echo.
echo Build complete.
if not defined NO_PAUSE pause
