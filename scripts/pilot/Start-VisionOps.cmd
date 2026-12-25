@echo off
setlocal
"%~dp0runtime\node.exe" "%~dp0local-server.mjs" %*
if errorlevel 1 pause
