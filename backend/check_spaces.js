const mysql = require('mysql2/promise');

async function checkStudentIdSpaces() {
    const conn = await mysql.createConnection({
        host: 'localhost',
        user: 'root',
        password: '1234',
        database: 'attendance_system'
    });

    try {
        const studentId = '24CSR244';
        const [rows] = await conn.execute(
            "SELECT student_id, LENGTH(student_id) as len FROM students WHERE student_id LIKE '24CSR244%'"
        );
        console.log("Students:", rows);

        const [seRows] = await conn.execute(
            "SELECT student_id, LENGTH(student_id) as len FROM student_enrollment WHERE student_id LIKE '24CSR244%'"
        );
        console.log("Enrollments:", seRows);

    } catch (e) { console.error(e); }
    finally { await conn.end(); }
}
checkStudentIdSpaces();
