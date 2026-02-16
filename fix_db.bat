@echo off
echo Running Database Migration...
cd backend
echo Checking for missing columns...
node src/migrate_students.js
echo Done.
pause
