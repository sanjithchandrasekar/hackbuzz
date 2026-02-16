const mysql = require('mysql2/promise');
require('dotenv').config();

async function check() {
    const pool = mysql.createPool({
        host: process.env.DB_HOST || 'localhost',
        user: process.env.DB_USER || 'root',
        password: process.env.DB_PASSWORD || '',
        database: process.env.DB_NAME || 'attendance_system'
    });

    const studentId = '24CSR244';
    const courseId = 'CS304';

    console.log(`--- Checking Student: ${studentId} ---`);
    const [students] = await pool.execute('SELECT student_id, first_name, year, section FROM students WHERE student_id LIKE ?', [`%${studentId}%`]);
    console.log('Students Table:', JSON.stringify(students, null, 2));
    if (students.length > 0) {
        const s = students[0];
        console.log(`Roll Bytes: [${Buffer.from(s.student_id).toString('hex')}]`);
    }

    console.log(`--- Checking Enrollment for: ${studentId} ---`);
    const [enroll] = await pool.execute('SELECT student_id, course_id, attended_sessions, total_sessions FROM student_enrollment WHERE student_id LIKE ?', [`%${studentId}%`]);
    console.log('Enrollment Table:', JSON.stringify(enroll, null, 2));
    if (enroll.length > 0) {
        enroll.forEach(e => {
            console.log(`Roll In Enroll Bytes: [${Buffer.from(e.student_id).toString('hex')}]`);
            console.log(`Course In Enroll Bytes: [${Buffer.from(e.course_id).toString('hex')}]`);
        });
    }

    await pool.end();
}

check();
