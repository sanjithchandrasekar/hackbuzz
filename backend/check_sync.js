const mysql = require('mysql2/promise');
const fs = require('fs');

async function checkResult() {
    const pool = mysql.createPool({
        host: 'localhost',
        user: 'root',
        password: '1234',
        database: 'attendance_system'
    });

    try {
        const [rows] = await pool.execute(
            `SELECT s.student_id, s.first_name, se.course_id, se.total_sessions 
             FROM students s 
             JOIN student_enrollment se ON s.student_id = se.student_id 
             WHERE s.year = 'II' AND s.department = 'CSE' AND s.section = 'E'
             LIMIT 20`
        );
        fs.writeFileSync('sync_check.txt', JSON.stringify(rows, null, 2));
    } catch (e) {
        fs.writeFileSync('sync_check.txt', e.message);
    } finally {
        await pool.end();
    }
}
checkResult();
