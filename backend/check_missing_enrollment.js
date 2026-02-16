const mysql = require('mysql2/promise');

async function checkEnrollment() {
    const pool = mysql.createPool({
        host: 'localhost',
        user: 'root',
        password: '1234',
        database: 'attendance_system'
    });

    try {
        const courseId = 'CS301';
        const year = 'II';
        const dept = 'CSE';
        const section = 'E';

        console.log(`Checking students in ${year} ${dept} ${section} for course ${courseId}...`);

        const [students] = await pool.execute(
            `SELECT student_id, first_name FROM students 
             WHERE year = ? AND department = ? AND section = ?`,
            [year, dept, section]
        );

        console.log(`Total students in section: ${students.length}`);

        const [enrolled] = await pool.execute(
            `SELECT se.student_id FROM student_enrollment se 
             JOIN students s ON se.student_id = s.student_id
             WHERE se.course_id = ? AND s.year = ? AND s.department = ? AND s.section = ?`,
            [courseId, year, dept, section]
        );

        console.log(`Total students enrolled in ${courseId}: ${enrolled.length}`);

        const enrolledIds = new Set(enrolled.map(e => e.student_id));
        const missing = students.filter(s => !enrolledIds.has(s.student_id));

        console.log(`Students missing enrollment: ${missing.length}`);
        if (missing.length > 0) {
            console.log("First 10 missing:", missing.slice(0, 10));
        }

    } catch (e) {
        console.error(e);
    } finally {
        await pool.end();
    }
}

checkEnrollment();
