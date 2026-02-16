@echo off
cd backend
echo Installing correct pdf-parse version...
call npm install pdf-parse@1.1.1
echo Running import script...
node import_students_pdf.js
cd ..
pause
