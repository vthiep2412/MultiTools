@echo off
setlocal
cd /d "%~dp0"

where bunx >nul 2>nul
if %errorlevel%==0 (
  echo Starting live-server with bunx...
  call bunx live-server --port=8080 --open=/test/index.html .
  goto :eof
)

where npx >nul 2>nul
if %errorlevel%==0 (
  echo bunx not found. Falling back to npx...
  call npx --yes live-server --port=8080 --open=/test/index.html .
  goto :eof
)

echo Error: Neither bunx nor npx was found in PATH.
pause
exit /b 1
