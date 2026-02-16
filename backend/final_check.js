const mysql = require('mysql2/promise');
require('dotenv').config();

async function check() {
    const pool = mysql.createPool({
        host: process.env.DB_HOST || 'localhost',
        user: process.env.DB_USER || 'root',
        password: process.env.DB_PASSWORD || '1234',
        database: process.env.DB_NAME || 'attendance_system'
    });

    const studentId = '24CSR244';
    const courseId = 'CS304';

    console.log(`\n--- [CHECK] Student: ${studentId} ---`);
    const [students] = await pool.execute('SELECT * FROM students WHERE student_id = ?', [studentId]);
    if (students.length === 0) {
        console.log('Student NOT found in students table!');
    } else {
        console.log('Student Info:', JSON.stringify(students[0]));
    }

    console.log(`\n--- [CHECK] Enrollment for ${studentId} & ${courseId} ---`);
    const [enrollDirect] = await pool.execute('SELECT * FROM student_enrollment WHERE student_id = ? AND course_id = ?', [studentId, courseId]);
    console.log('Direct Match:', JSON.stringify(enrollDirect));

    const [enrollLike] = await pool.execute('SELECT * FROM student_enrollment WHERE student_id LIKE ? AND course_id LIKE ?', [`%${studentId}%`, `%${courseId}%`]);
    console.log('LIKE Match:', JSON.stringify(enrollLike));

    if (enrollLike.length > 0) {
        const e = enrollLike[0];
        console.log(`Student ID Hex: [${Buffer.from(e.student_id).toString('hex')}]`);
        console.log(`Course ID Hex: [${Buffer.from(e.course_id).toString('hex')}]`);
    }

    console.log(`\n--- [CHECK] All enrollments for ${studentId} ---`);
    const [allEnroll] = await pool.execute('SELECT * FROM student_enrollment WHERE student_id = ?', [studentId]);
    console.log(JSON.stringify(allEnroll));

    await pool.end();
}

check().catch(console.error);
