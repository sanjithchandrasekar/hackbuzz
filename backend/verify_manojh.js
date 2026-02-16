
const mysql = require('mysql2/promise');
require('dotenv').config();

async function run() {
    try {
        const connection = await mysql.createConnection({
            host: process.env.DB_HOST || 'localhost',
            user: process.env.DB_USER || 'root',
            password: process.env.DB_PASSWORD || '',
            database: process.env.DB_NAME || 'attendance_system'
        });

        const [rows] = await connection.execute("SELECT * FROM students WHERE student_id = '23CSR125'");
        if (rows.length > 0) {
            console.log('FOUND:', rows[0]);
        } else {
            console.log('NOT FOUND');
        }

        const [count] = await connection.execute("SELECT COUNT(*) as c FROM students WHERE section = 'B' AND year = 'III'");
        console.log(`Total CSE III-B: ${count[0].c}`);

        await connection.end();
    } catch (e) { console.log(e); }
}
run();
