
const mysql = require('mysql2/promise');
require('dotenv').config();

async function run() {
    console.log('--- Checking Year II Students ---');
    try {
        const pool = mysql.createPool({
            host: process.env.DB_HOST || 'localhost',
            user: process.env.DB_USER || 'root',
            password: process.env.DB_PASSWORD || '',
            database: process.env.DB_NAME || 'attendance_system'
        });

        // Try variations of "2nd Year"
        const [rows] = await pool.execute(`
            SELECT student_id, first_name, last_name, year, section 
            FROM students 
            WHERE year IN ('2', 'II', 'Second', '2nd')
            LIMIT 10
        `);

        console.table(rows);

        if (rows.length === 0) {
            console.log('No Year II students found with standard queries. Listing ALL unique years:');
            const [years] = await pool.execute('SELECT DISTINCT year FROM students');
            console.table(years);
        }

        await pool.end();
    } catch (e) {
        console.error('Error:', e);
    }
}
run();
