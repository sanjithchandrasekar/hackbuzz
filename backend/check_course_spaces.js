const mysql = require('mysql2/promise');

async function checkCourseIdSpaces() {
    const conn = await mysql.createConnection({
        host: 'localhost',
        user: 'root',
        password: '1234',
        database: 'attendance_system'
    });

    try {
        const [courses] = await conn.execute(
            "SELECT course_id, LENGTH(course_id) as len FROM courses WHERE course_id LIKE 'CS304%'"
        );
        console.log("Courses:", courses);

        const [enroll] = await conn.execute(
            "SELECT course_id, LENGTH(course_id) as len FROM student_enrollment WHERE course_id LIKE 'CS304%' LIMIT 1"
        );
        console.log("Enrollment:", enroll);

    } catch (e) { console.error(e); }
    finally { await conn.end(); }
}
checkCourseIdSpaces();
