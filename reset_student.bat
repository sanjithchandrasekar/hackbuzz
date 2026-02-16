@echo off
cd backend
echo Resetting Student %1...
node reset_student.js %1
echo Done.
exit /b 0
