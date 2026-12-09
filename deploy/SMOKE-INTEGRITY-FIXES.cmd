@echo off
REM Integrity fixes smoke (auth / attendance / Sydney TZ / soft-delete) — local API + local DB only
cd /d "%~dp0.."
node "%~dp0scripts\smoke-integrity-fixes.js" %*
exit /b %ERRORLEVEL%
