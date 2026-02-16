@echo off
echo Stopping existing Node.js processes...
taskkill /F /IM node.exe >nul 2>&1

echo Starting Backend Server...
start "Attendance Backend" cmd /k "cd backend && npm start"

echo Starting Web Dashboard...
start "Attendance Dashboard" cmd /k "cd web-dashboard && npm start"

echo Servers are starting in new windows.
echo Backend running on port 3001
echo Frontend running on port 3000
