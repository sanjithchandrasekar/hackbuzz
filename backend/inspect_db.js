
const mysql = require('mysql2/promise');
require('dotenv').config();

async function run() {
    console.log('--- DB INSPECTION START ---');
    try {
        const pool = mysql.createPool({
            host: process.env.DB_HOST || 'localhost',
            user: process.env.DB_USER || 'root',
            password: process.env.DB_PASSWORD || '',
            database: process.env.DB_NAME || 'attendance_system'
        });

        const fs = require('fs');
        const [rows] = await pool.execute('SELECT student_id, first_name, last_name, year, section FROM students WHERE year LIKE "%2%" OR year LIKE "%II%" OR year="Second" LIMIT 5');

        let output = '--- YEAR II STUDENTS ---\n' + JSON.stringify(rows, null, 2) + '\n';

        const [allYears] = await pool.execute('SELECT DISTINCT year FROM students');
        output += '--- ALL YEARS ---\n' + JSON.stringify(allYears, null, 2);

        fs.writeFileSync(__dirname + '/db_output.txt', output);
        console.log('Results written to db_output.txt');

        await pool.end();
    } catch (e) { console.error('DB Error:', e); }
    console.log('--- DB INSPECTION END ---');
}
run();
