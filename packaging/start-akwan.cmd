@echo off
rem AKWAN - launch minimized (used by installer finish page and portable users)
start "AKWAN" /min "%~dp0runtime\node.exe" "%~dp0launcher.js"
