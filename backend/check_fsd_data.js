const mysql = require('mysql2/promise');

async function checkRealData() {
    const conn = await mysql.createConnection({
        host: 'localhost',
        user: 'root',
        password: '1234',
        database: 'attendance_system'
    });

    try {
        console.log("--- REAL DATA CHECK: Year II - CSE - Section E ---");

        // Let's look at one specific student from the user's screenshot: 24CSL364
        const studentId = '24CSL364';

        const [student] = await conn.execute(
            "SELECT student_id, first_name, year, department, section FROM students WHERE student_id = ?",
            [studentId]
        );
        console.log("Student Info:", JSON.stringify(student, null, 2));

        const [enrollment] = await conn.execute(
            "SELECT * FROM student_enrollment WHERE student_id = ?",
            [studentId]
        );
        console.log("Enrollment Data:", JSON.stringify(enrollment, null, 2));

        // Check Courses list to see FSD course ID
        const [courses] = await conn.execute(
            "SELECT * FROM courses WHERE course_name LIKE '%FSD%' OR course_id = 'CS304'"
        );
        console.log("FSD Course Info:", JSON.stringify(courses, null, 2));

        // Let's check if there are ANY active sessions for FSD
        const [sessions] = await conn.execute(
            "SELECT * FROM class_sessions WHERE course_id = 'CS304' ORDER BY session_date DESC, start_time DESC LIMIT 5"
        );
        console.log("Recent Sessions for CS304:", JSON.stringify(sessions, null, 2));

    } catch (e) {
        console.error(e);
    } finally {
        await conn.end();
    }
}
checkRealData();
