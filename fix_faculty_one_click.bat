@echo off
echo Creating Faculty Table...
cd backend
echo Running migration script...
node force_create_faculty.js
echo.
echo If you see 'SUCCESS' above, the table is created.
echo You can now create faculty profiles on the dashboard.
echo.
pause
