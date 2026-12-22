@echo off
title Interview Prep
cd /d "%~dp0"
set "PY="
py -3 -c "import sys" >nul 2>nul && set "PY=py -3"
if not defined PY python -c "import sys" >nul 2>nul && set "PY=python"
if not defined PY for /d %%D in ("%LocalAppData%\Programs\Python\Python3*") do if exist "%%D\python.exe" set PY="%%D\python.exe"
if not defined PY (
  echo Python 3 was not found. Install it from https://www.python.org/downloads and run this again.
  pause
  exit /b 1
)
%PY% server.py --open
pause
