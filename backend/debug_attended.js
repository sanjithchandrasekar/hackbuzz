const mysql = require('mysql2/promise');

async function debugStudentAttended() {
    const conn = await mysql.createConnection({
        host: 'localhost',
        user: 'root',
        password: '1234',
        database: 'attendance_system'
    });

    try {
        const studentId = '24CSR244';
        const courseId = 'CS304';

        console.log(`Checking Student ${studentId} for Course ${courseId}`);

        const [enrollment] = await conn.execute(
            "SELECT * FROM student_enrollment WHERE student_id = ? AND course_id = ?",
            [studentId, courseId]
        );
        console.log("Direct Match Enrollment:", enrollment);

        const [fuzzyEnrollment] = await conn.execute(
            "SELECT * FROM student_enrollment WHERE student_id = ? AND TRIM(UPPER(course_id)) = TRIM(UPPER(?))",
            [studentId, courseId]
        );
        console.log("Fuzzy Match Enrollment:", fuzzyEnrollment);

        const [allForStudent] = await conn.execute(
            "SELECT * FROM student_enrollment WHERE student_id = ?",
            [studentId]
        );
        console.log("All student enrollments:", allForStudent);

    } catch (e) { console.error(e); }
    finally { await conn.end(); }
}
debugStudentAttended();
