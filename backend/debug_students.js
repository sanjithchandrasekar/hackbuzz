
const mysql = require('mysql2/promise');
require('dotenv').config();

async function checkStudents() {
    const pool = mysql.createPool({
        host: process.env.DB_HOST || 'localhost',
        user: process.env.DB_USER || 'root',
        password: process.env.DB_PASSWORD || 'root',
        database: process.env.DB_NAME || 'attendance_db',
        waitForConnections: true,
        connectionLimit: 10,
        queueLimit: 0
    });

    try {
        const [rows] = await pool.execute('SELECT student_id, first_name, last_name, year, section FROM students LIMIT 10');
        console.log('Sample Students:', rows);
    } catch (e) {
        console.error(e);
    } finally {
        pool.end();
    }
}

checkStudents();
