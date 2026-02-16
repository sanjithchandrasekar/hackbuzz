@echo off
echo.
echo ========================================
echo    BACKEND SERVER STATUS CHECK
echo ========================================
echo.

netstat -ano | findstr :3001 >nul
if %errorlevel% == 0 (
    echo [STATUS] Server IS RUNNING on port 3001
    echo.
    echo Process details:
    netstat -ano | findstr :3001
    echo.
    echo [TEST] Testing API endpoint...
    curl -s http://localhost:3001/api/courses | findstr "success" >nul
    if %errorlevel% == 0 (
        echo [OK] API is responding correctly
    ) else (
        echo [WARNING] Port is in use but API not responding
    )
    echo.
    echo To STOP the server, run: stop_server.bat
) else (
    echo [STATUS] Server is NOT RUNNING
    echo.
    echo To START the server, run: start_servers.bat
)
echo.
echo ========================================
pause
