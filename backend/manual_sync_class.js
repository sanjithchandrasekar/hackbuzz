const mysql = require('mysql2/promise');

async function fixClass() {
    console.log("Connecting to DB...");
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
        const targetYear = 'II';
        const targetDept = 'CSE';
        const targetSection = 'E';

        console.log(`--- Syncing Total Sessions for ${targetYear} ${targetDept} - ${targetSection} ---`);

        // 1. Get Max sessions for each course in this specific class
        const [groups] = await pool.execute(
            `SELECT se.course_id, MAX(se.total_sessions) as max_sessions
             FROM student_enrollment se
             JOIN students s ON se.student_id = s.student_id
             WHERE s.year = ? AND s.department = ? AND s.section = ?
             GROUP BY se.course_id`,
            [targetYear, targetDept, targetSection]
        );

        let totalUpdates = 0;

        for (const g of groups) {
            const { course_id, max_sessions } = g;
            if (max_sessions === 0) continue;

            console.log(`Course ${course_id}: Syncing everyone to ${max_sessions} sessions...`);

            const [result] = await pool.execute(
                `UPDATE student_enrollment se
                 JOIN students s ON se.student_id = s.student_id
                 SET se.total_sessions = ?,
                     se.attendance_percentage = (se.attended_sessions / NULLIF(?, 0)) * 100
                 WHERE se.course_id = ? 
                   AND s.year = ? 
                   AND s.department = ? 
                   AND s.section = ?`,
                [max_sessions, max_sessions, course_id, targetYear, targetDept, targetSection]
            );

            console.log(` -> Updated ${result.affectedRows} students.`);
            totalUpdates += result.affectedRows;
        }

        console.log(`Done. Total enrollment records synced: ${totalUpdates}`);

    } catch (e) {
        console.error("Error:", e);
    } finally {
        await pool.end();
    }
}

fixClass();
