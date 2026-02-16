
const mysql = require('mysql2/promise');
const fs = require('fs');
require('dotenv').config();

async function run() {
    const pool = mysql.createPool({
        host: process.env.DB_HOST || 'localhost',
        user: process.env.DB_USER || 'root',
        password: process.env.DB_PASSWORD || '1234',
        database: process.env.DB_NAME || 'attendance_system',
        waitForConnections: true,
        connectionLimit: 10,
        queueLimit: 0
    });

    try {
        const [rows] = await pool.execute("SELECT * FROM students LIMIT 50"); // Dump first 50
        fs.writeFileSync('student_dump.json', JSON.stringify(rows, null, 2));
        console.log('Dumped students to student_dump.json');
    } catch (e) {
        fs.writeFileSync('student_dump_error.txt', e.message);
        console.error(e);
    } finally {
        pool.end();
    }
}

run();
