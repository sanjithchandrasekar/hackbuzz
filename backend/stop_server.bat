@echo off
echo.
echo ========================================
echo    STOPPING BACKEND SERVER
echo ========================================
echo.

echo Checking for processes on port 3001...
netstat -ano | findstr :3001 >nul
if %errorlevel% == 0 (
    echo Found server running on port 3001
    
    REM Extract PID
    for /f "tokens=5" %%a in ('netstat -ano ^| findstr :3001 ^| findstr LISTENING') do (
        echo Killing process %%a...
        taskkill /F /PID %%a
    )
    
    echo.
    echo [OK] Server stopped successfully!
) else (
    echo [INFO] No server found running on port 3001
)

echo.
echo ========================================
pause
