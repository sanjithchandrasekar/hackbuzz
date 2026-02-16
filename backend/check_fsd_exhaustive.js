const mysql = require('mysql2/promise');

async function checkEveryCourseCalledFSD() {
    const conn = await mysql.createConnection({
        host: 'localhost',
        user: 'root',
        password: '1234',
        database: 'attendance_system'
    });

    try {
        const [courses] = await conn.execute(
            "SELECT course_id, course_name FROM courses WHERE course_name LIKE '%Full Stack Development%'"
        );
        console.log("Found Courses:", courses);

        for (const c of courses) {
            const [stats] = await conn.execute(
                `SELECT student_id, total_sessions, attended_sessions 
                 FROM student_enrollment 
                 WHERE course_id = ? AND student_id = '24CSR244'`,
                [c.course_id]
            );
            console.log(`Stats for ${c.course_id} (${c.course_name}):`, stats);
        }

    } catch (e) { console.error(e); }
    finally { await conn.end(); }
}
checkEveryCourseCalledFSD();
