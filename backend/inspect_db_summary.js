
const mysql = require('mysql2/promise');
require('dotenv').config();

async function run() {
    try {
        const pool = mysql.createPool({
            host: process.env.DB_HOST || 'localhost',
            user: process.env.DB_USER || 'root',
            password: process.env.DB_PASSWORD || '',
            database: process.env.DB_NAME || 'attendance_system'
        });

        console.log('--- STUDENT DATABASE SUMMARY ---');

        // Total
        const [total] = await pool.execute('SELECT COUNT(*) as count FROM students');
        console.log(`TOTAL STUDENTS: ${total[0].count}`);

        if (total[0].count > 0) {
            // By Year
            console.log('\n--- BY YEAR ---');
            const [years] = await pool.execute('SELECT year, COUNT(*) as count FROM students GROUP BY year ORDER BY year');
            console.table(years);

            // By Section
            console.log('\n--- BY SECTION ---');
            const [sections] = await pool.execute('SELECT section, COUNT(*) as count FROM students GROUP BY section ORDER BY section');
            console.table(sections);

            // By Dept
            console.log('\n--- BY DEPARTMENT ---');
            const [depts] = await pool.execute('SELECT department, COUNT(*) as count FROM students GROUP BY department ORDER BY department');
            console.table(depts);

            // Sample Data (5 random)
            console.log('\n--- SAMPLE DATA (Random 5) ---');
            const [samples] = await pool.execute('SELECT student_id, first_name, last_name, department, year, section FROM students ORDER BY RAND() LIMIT 5');
            console.table(samples);
        } else {
            console.log('Database is empty.');
        }

        await pool.end();
    } catch (e) {
        console.error('Error:', e.message);
    }
}
run();
