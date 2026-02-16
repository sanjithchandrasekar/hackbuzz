
const mysql = require('mysql2/promise');
require('dotenv').config();

async function run() {
    const pool = mysql.createPool({
        host: process.env.DB_HOST || 'localhost',
        user: process.env.DB_USER || 'root',
        password: process.env.DB_PASSWORD || 'root',
        database: process.env.DB_NAME || 'attendance_system', // Note: seed script used attendance_system
        waitForConnections: true,
        connectionLimit: 10,
        queueLimit: 0
    });

    try {
        console.log('Checking a sample Year III student...');
        // Try both attendance_db and attendance_system if needed, but usually .env handles it
        const [rows] = await pool.execute("SELECT * FROM students WHERE student_id LIKE '23CSR%' LIMIT 1");

        if (rows.length > 0) {
            const s = rows[0];
            console.log('Student:', s.student_id);
            console.log('Year:', s.year, `(Type: ${typeof s.year})`);
            console.log('Section:', s.section, `(Type: ${typeof s.section})`);
        } else {
            console.log('No 23CSR students found.');
        }

    } catch (e) {
        console.error(e);
    } finally {
        pool.end();
    }
}

run();
