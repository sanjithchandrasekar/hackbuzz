require('dotenv').config();
const mysql = require('mysql2/promise');

async function checkSessionsAndEnrollment() {
    const connection = await mysql.createConnection({
        host: process.env.DB_HOST || 'localhost',
        user: 'root',
        password: '1234',
        database: 'attendance_system'
    });

    try {
        console.log('--- Tables ---');
        const [tables] = await connection.execute("SHOW TABLES");
        console.log(tables);

        console.log('--- Courses ---');
        const [courses] = await connection.execute("SELECT * FROM courses");
        console.log(courses);

        console.log('--- student_enrollment indexes/constraints ---');
        const [indexes] = await connection.execute("SHOW INDEX FROM student_enrollment");
        console.log(indexes);

    } catch (err) {
        console.error('Error:', err);
    } finally {
        await connection.end();
    }
}

checkSessionsAndEnrollment();
