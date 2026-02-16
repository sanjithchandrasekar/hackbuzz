@echo off
echo ========================================
echo   STUDENT ORGANIZATION STATUS
echo ========================================
echo.

cd backend
node -e "const {Pool}=require('pg');require('dotenv').config();const p=new Pool({connectionString:process.env.DATABASE_URL,ssl:{rejectUnauthorized:false}});p.query('SELECT year,section,COUNT(*) as count FROM students GROUP BY year,section ORDER BY year,section').then(r=>{console.log('Year | Sec | Count');console.log('-----|-----|------');r.rows.forEach(x=>console.log(' '+x.year.padEnd(3)+' | '+x.section+' | '+x.count));p.end();});"

echo.
echo See STUDENT_ORGANIZATION.md for detailed report
echo.
pause
