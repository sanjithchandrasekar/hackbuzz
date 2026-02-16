const mysql = require('mysql2/promise');

async function check() {
    const conn = await mysql.createConnection({
        host: 'localhost',
        user: 'root',
        password: '1234',
        database: 'attendance_system'
    });

    try {
        const [students] = await conn.execute("SELECT * FROM students LIMIT 5");
        console.log("Students sample:", JSON.stringify(students, null, 2));

        const [courses] = await conn.execute("SELECT * FROM courses");
        console.log("Courses:", JSON.stringify(courses, null, 2));

        const [fsd] = await conn.execute("SELECT * FROM student_enrollment WHERE course_id = 'CS304' LIMIT 5");
        console.log("FSD Enrollment sample:", JSON.stringify(fsd, null, 2));

    } catch (e) {
        console.error(e);
    } finally {
        await conn.end();
    }
}
check();
