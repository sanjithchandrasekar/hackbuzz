const mysql = require('mysql2/promise');

async function checkStudent() {
    console.log("Connecting...");
    const pool = mysql.createPool({
        host: 'localhost',
        user: 'root',
        password: '1234',
        database: 'attendance_system',
        waitForConnections: true,
        connectionLimit: 10,
        queueLimit: 0
    });

    try {
        const studentId = '24CSR243';
        console.log(`--- Checking Student ${studentId} ---`);

        // 1. Check Student Details
        const [rows] = await pool.execute('SELECT * FROM students WHERE student_id = ?', [studentId]);
        if (rows.length === 0) {
            console.log('Student not found in students table!');
        } else {
            console.log('Student Details:', rows[0]);
        }

        // 2. Check Enrollment for DBMS
        const [enrollment] = await pool.execute(
            `SELECT se.* 
             FROM student_enrollment se 
             WHERE se.student_id = ? AND se.course_id LIKE '%CS301%'`,
            [studentId]
        );
        console.log('Enrollment Records for DBMS (CS301):', enrollment);

        // 3. Compare with a "working" student in same section
        if (rows.length > 0) {
            const { year, department, section } = rows[0];
            const [peers] = await pool.execute(
                `SELECT se.student_id, se.total_sessions 
                 FROM student_enrollment se
                 JOIN students s ON se.student_id = s.student_id
                 WHERE s.year = ? AND s.department = ? AND s.section = ? AND se.course_id LIKE '%CS301%'
                 ORDER BY se.total_sessions DESC LIMIT 5`,
                [year, department, section]
            );
            console.log(`Top peer sessions for ${year}-${department}-${section} in CS301:`, peers);
        }

    } catch (e) {
        console.error(e);
    } finally {
        await pool.end();
        console.log("Done.");
    }
}

checkStudent();
