const mysql = require('mysql2/promise');

async function checkLateralStudent() {
    const conn = await mysql.createConnection({
        host: 'localhost',
        user: 'root',
        password: '1234',
        database: 'attendance_system'
    });

    try {
        const studentId = '24CSL364';
        const courseId = 'CS304';
        const [stats] = await conn.execute(
            "SELECT * FROM student_enrollment WHERE student_id = ? AND course_id = ?",
            [studentId, courseId]
        );
        console.log(`Stats for ${studentId} on ${courseId}:`, stats);
    } catch (e) { console.error(e); }
    finally { await conn.end(); }
}
checkLateralStudent();
