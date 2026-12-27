@echo off
title MK-1: put online
rem Puts MK-1 online on alwaysdata, or updates it. Steps: deploy\README.md
cd /d "%~dp0"
"backend\venv\Scripts\python.exe" "deploy\deploy.py" %*
echo.
pause
