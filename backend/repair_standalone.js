const mysql = require('mysql2/promise');
require('dotenv').config();

async function repair() {
    console.log('[REPAIR] Starting Standalone Stats Repair...');
    const pool = mysql.createPool({
        host: process.env.DB_HOST || 'localhost',
        user: process.env.DB_USER || 'root',
        password: process.env.DB_PASSWORD || '1234', // Assuming 1234 from .env
        database: process.env.DB_NAME || 'attendance_system'
    });

    try {
        // 1. Recalculate attended_sessions for EVERY enrollment record from ACTUAL logs
        console.log('[REPAIR] Recalculating attended_sessions from logs...');
        const [res1] = await pool.execute(`
            UPDATE student_enrollment se
            SET se.attended_sessions = (
                SELECT COUNT(DISTINCT al.session_id)
                FROM attendance_logs al
                JOIN class_sessions cs ON al.session_id = cs.session_id
                WHERE al.student_id = se.student_id 
                  AND TRIM(UPPER(cs.course_id)) = TRIM(UPPER(se.course_id))
            )
        `);
        console.log(`[REPAIR] Updated ${res1.affectedRows} enrollment records with attended counts.`);

        // 2. Sync total_sessions to class max
        console.log('[REPAIR] Syncing total_sessions to class max...');
        const [groups] = await pool.execute(
            `SELECT se.course_id, s.year, s.department, s.section, MAX(se.total_sessions) as max_sessions
             FROM student_enrollment se
             JOIN students s ON se.student_id = s.student_id
             GROUP BY se.course_id, s.year, s.department, s.section`
        );

        let totalUpdated = 0;
        for (const group of groups) {
            const { course_id, year, department, section, max_sessions } = group;
            if (max_sessions > 0) {
                const [res2] = await pool.execute(
                    `UPDATE student_enrollment se
                     JOIN students s ON se.student_id = s.student_id
                     SET se.total_sessions = ?,
                         se.attendance_percentage = (se.attended_sessions / NULLIF(?, 0)) * 100
                     WHERE TRIM(UPPER(se.course_id)) = TRIM(UPPER(?)) 
                       AND TRIM(UPPER(s.year)) = TRIM(UPPER(?)) 
                       AND TRIM(UPPER(s.department)) = TRIM(UPPER(?)) 
                       AND TRIM(UPPER(s.section)) = TRIM(UPPER(?))`,
                    [max_sessions, max_sessions, course_id, year, department, section]
                );
                totalUpdated += res2.affectedRows;
            }
        }
        console.log(`[REPAIR] Total ${totalUpdated} records synced for total_sessions.`);

        // 3. Final Check for student 24CSR244
        const [check] = await pool.execute('SELECT * FROM student_enrollment WHERE student_id = ?', ['24CSR244']);
        console.log('[REPAIR] Final Sync Check (24CSR244):', JSON.stringify(check, null, 2));

    } catch (e) {
        console.error('[REPAIR] Failed:', e);
    } finally {
        await pool.end();
    }
}

repair();
