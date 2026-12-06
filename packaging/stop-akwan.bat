@echo off
chcp 65001 >nul 2>&1
title AKWAN - Stop all services
taskkill /f /im caddy.exe >nul 2>&1
taskkill /f /im node.exe >nul 2>&1
echo.
echo  [AKWAN] All services stopped.
echo  (Gateway :81, Realtime :3003, App :3000)
echo.
pause
