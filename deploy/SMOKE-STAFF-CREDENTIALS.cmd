@echo off
REM Staff Credentials smoke (local API + local DB only)
cd /d "%~dp0.."
node "%~dp0scripts\smoke-staff-credentials.js" %*
exit /b %ERRORLEVEL%
