const mysql = require('mysql2/promise');

async function forceSync() {
    const pool = mysql.createPool({
        host: 'localhost',
        user: 'root',
        password: '1234',
        database: 'attendance_system'
    });

    try {
        console.log("Starting Force Sync for Year II CSE Section E...");

        // 1. Auto-enroll missing students
        await pool.execute(
            `INSERT IGNORE INTO student_enrollment (student_id, course_id, total_sessions, attended_sessions, attendance_percentage)
             SELECT DISTINCT s.student_id, se_inner.course_id, 0, 0, 0
             FROM students s
             JOIN students s2 ON s.year = s2.year AND s.department = s2.department AND s.section = s2.section
             JOIN student_enrollment se_inner ON s2.student_id = se_inner.student_id
             WHERE s.year = 'II' AND s.department = 'CSE' AND s.section = 'E'`
        );

        // 2. Get Max sessions for DBMS (CS301)
        const [maxRows] = await pool.execute(
            `SELECT MAX(se.total_sessions) as maxVal 
             FROM student_enrollment se
             JOIN students s ON se.student_id = s.student_id
             WHERE se.course_id = 'CS301' AND s.year = 'II' AND s.department = 'CSE' AND s.section = 'E'`
        );

        const maxSessions = maxRows[0].maxVal || 0;
        console.log(`Max sessions for CS301 in Section E: ${maxSessions}`);

        if (maxSessions > 0) {
            const [result] = await pool.execute(
                `UPDATE student_enrollment se
                 JOIN students s ON se.student_id = s.student_id
                 SET se.total_sessions = ?,
                     se.attendance_percentage = (se.attended_sessions / NULLIF(?, 0)) * 100
                 WHERE se.course_id = 'CS301' 
                   AND s.year = 'II' AND s.department = 'CSE' AND s.section = 'E'`,
                [maxSessions, maxSessions]
            );
            console.log(`Updated ${result.affectedRows} students.`);
        }

    } catch (e) {
        console.error(e);
    } finally {
        await pool.end();
        console.log("Done.");
    }
}

forceSync();
