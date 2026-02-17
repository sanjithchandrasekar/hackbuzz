@echo off
echo Testing Backend API Endpoints...
echo.
echo 1. Root Endpoint:
curl -s https://attendance-system-n4w1onrender.com/ | jq .
echo.
echo 2. Health Check (WITH DATABASE):
curl -s https://attendance-system-n4w1onrender.com/api/health | jq .
echo.
echo 3. Courses Endpoint:
curl -s https://attendance-system-n4w1onrender.com/api/courses | jq .
echo.
pause
