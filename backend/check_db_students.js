const mysql = require('mysql2/promise');
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '.env') });

async function viewStudents() {
    try {
        const pool = mysql.createPool({
            host: process.env.DB_HOST || 'localhost',
            user: process.env.DB_USER || 'root',
            password: process.env.DB_PASSWORD,
            database: process.env.DB_NAME || 'attendance_db'
        });

        console.log('\n--- 📊 DATABASE SUMMARY: STUDENTS CLASS-WISE ---');
        const [summary] = await pool.execute(`
            SELECT year, department, section, COUNT(*) as student_count 
            FROM students 
            GROUP BY year, department, section 
            ORDER BY year, department, section
        `);
        console.table(summary);

        console.log('\n--- 🔍 SAMPLE DATA: YEAR-IV CSE-A (First 5) ---');
        const [sample] = await pool.execute(`
            SELECT student_id, first_name, last_name, email 
            FROM students 
            WHERE year='IV' AND section='A' 
            LIMIT 5
        `);
        console.table(sample);

        await pool.end();
    } catch (e) {
        console.error('Error:', e);
    }
}

viewStudents();
