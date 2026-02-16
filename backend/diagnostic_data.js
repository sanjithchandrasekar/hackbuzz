const mysql = require('mysql2/promise');

async function diagnostic() {
    const pool = mysql.createPool({
        host: 'localhost',
        user: 'root',
        password: '1234',
        database: 'attendance_system'
    });

    try {
        console.log("--- DIAGNOSTIC: Year II CSE Section E ---");

        // 1. Check students in this section
        const [students] = await pool.execute(
            `SELECT student_id, first_name, year, department, section 
             FROM students 
             WHERE year = 'II' AND (department = 'CSE' OR department = 'cse') AND section = 'E'`
        );
        console.log(`Found ${students.length} students in II-CSE-E`);
        if (students.length > 0) {
            console.log("Example Data:", students[0]);
        }

        // 2. Check FSD Enrollment
        const courseId = 'CS304';
        const [enrollment] = await pool.execute(
            `SELECT se.* 
             FROM student_enrollment se
             JOIN students s ON se.student_id = s.student_id
             WHERE se.course_id = ? AND s.year = 'II' AND s.section = 'E' AND s.department = 'CSE'`,
            [courseId]
        );
        console.log(`FSD Enrollment Records: ${enrollment.length}`);
        if (enrollment.length > 0) {
            console.log("Example Enrollment:", enrollment[0]);
            const maxSessions = Math.max(...enrollment.map(e => e.total_sessions));
            console.log(`Max Total Sessions found: ${maxSessions}`);
        }

        // 3. Check DBMS Enrollment (for comparison)
        const dbmsId = 'CS301';
        const [dbms] = await pool.execute(
            `SELECT COUNT(*) as cnt, MAX(total_sessions) as maxVal FROM student_enrollment WHERE course_id = ?`,
            [dbmsId]
        );
        console.log(`DBMS stats: Count=${dbms[0].cnt}, MaxSessions=${dbms[0].maxVal}`);

    } catch (e) {
        console.error("Diagnostic Error:", e);
    } finally {
        await pool.end();
    }
}

diagnostic();
