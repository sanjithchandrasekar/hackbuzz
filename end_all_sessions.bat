@echo off
title End All Sessions - Attendance System
color 0C

echo ============================================
echo   ATTENDANCE SYSTEM - END ALL SESSIONS
echo ============================================
echo.

:: ─── Step 1: End all active DB sessions via the Node.js script ───────────────
echo [1/3] Ending all active database sessions...
cd /d "%~dp0"
node backend\src\end_all_sessions.js
if %ERRORLEVEL% NEQ 0 (
    echo [WARNING] end_all_sessions.js reported an error. Check the output above.
) else (
    echo [OK] Database sessions ended successfully.
)
echo.

:: ─── Step 2: Kill running Node.js server processes ───────────────────────────
echo [2/3] Stopping all Node.js server processes (backend + dashboard)...
taskkill /F /IM node.exe >nul 2>&1
if %ERRORLEVEL% EQU 0 (
    echo [OK] All Node.js processes stopped.
) else (
    echo [INFO] No Node.js processes were running.
)
echo.

:: ─── Step 3: Free ports 3000 and 3001 (safety cleanup) ───────────────────────
echo [3/3] Releasing ports 3000 (frontend) and 3001 (backend)...

for %%P in (3000 3001) do (
    for /f "tokens=5" %%A in ('netstat -ano ^| findstr ":%%P " ^| findstr "LISTENING" 2^>nul') do (
        taskkill /F /PID %%A >nul 2>&1
        echo [OK] Freed port %%P (PID %%A).
    )
)
echo.

:: ─── Done ─────────────────────────────────────────────────────────────────────
echo ============================================
echo   All sessions and servers have been stopped.
echo   Run start_servers.bat to restart.
echo ============================================
echo.
pause
