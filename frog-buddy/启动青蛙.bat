@echo off
title Frog Study Buddy
cd /d "%~dp0"

rem Prefer the preinstalled Electron in the workspace, then fall back to local node_modules.
set "FROG_ELEC=..\.electron-probe\node_modules\electron\dist\electron.exe"
if not exist "%FROG_ELEC%" set "FROG_ELEC=node_modules\electron\dist\electron.exe"

if not exist "%FROG_ELEC%" (
  echo Electron executable not found.
  echo Please run: npm install
  echo in "%~dp0" or check ..\.electron-probe\node_modules\electron\dist\electron.exe
  pause
  exit /b 1
)

start "" "%FROG_ELEC%" "%~dp0."
exit /b 0
