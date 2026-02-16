const mysql = require('mysql2/promise');

async function forceRepair() {
    const pool = mysql.createPool({
        host: 'localhost',
        user: 'root',
        password: '1234',
        database: 'attendance_system'
    });

    try {
        console.log("Starting Global Repair for Year II CSE Section E...");

        // Target Class
        const year = 'II';
        const dept = 'CSE';
        const section = 'E';

        // 1. Get all courses enrolled by anyone in this section
        const [courseRows] = await pool.execute(
            `SELECT DISTINCT se.course_id 
             FROM student_enrollment se
             JOIN students s ON se.student_id = s.student_id
             WHERE UPPER(s.year) = UPPER(?) AND UPPER(s.department) = UPPER(?) AND UPPER(s.section) = UPPER(?)`,
            [year, dept, section]
        );

        console.log(`Found ${courseRows.length} courses with activity in this section.`);

        for (const c of courseRows) {
            const cid = c.course_id;
            console.log(`Repairing Course: ${cid}`);

            // Ensure EVERY student in this section is enrolled in this course
            await pool.execute(
                `INSERT IGNORE INTO student_enrollment (student_id, course_id, total_sessions, attended_sessions, attendance_percentage)
                 SELECT student_id, ?, 0, 0, 0
                 FROM students
                 WHERE UPPER(year) = UPPER(?) AND UPPER(department) = UPPER(?) AND UPPER(section) = UPPER(?)`,
                [cid, year, dept, section]
            );

            // Find MAX sessions
            const [maxRows] = await pool.execute(
                `SELECT MAX(se.total_sessions) as maxV 
                 FROM student_enrollment se
                 JOIN students s ON se.student_id = s.student_id
                 WHERE UPPER(se.course_id) = UPPER(?) AND UPPER(s.year) = UPPER(?) AND UPPER(s.section) = UPPER(?)`,
                [cid, year, section]
            );

            const maxVal = maxRows[0].maxV || 0;
            console.log(` -> Max sessions for ${cid}: ${maxVal}`);

            // If a session was supposedly started but max is 0, let's assume it should be at least 1?
            // User says "started a session but total didn't increase".
            // If they are on FSD and see 0/0, it means it didn't even go to 1.

            // Sync everyone to maxVal
            const [upd] = await pool.execute(
                `UPDATE student_enrollment se
                 JOIN students s ON se.student_id = s.student_id
                 SET se.total_sessions = ?,
                     se.attendance_percentage = (se.attended_sessions / NULLIF(?, 0)) * 100
                 WHERE UPPER(se.course_id) = UPPER(?) 
                   AND UPPER(s.year) = UPPER(?) 
                   AND UPPER(s.department) = UPPER(?) 
                   AND UPPER(s.section) = UPPER(?)`,
                [maxVal, maxVal, cid, year, dept, section]
            );
            console.log(` -> Synced ${upd.affectedRows} students to ${maxVal}.`);
        }

    } catch (e) {
        console.error("Repair Error:", e);
    } finally {
        await pool.end();
    }
}

forceRepair();
