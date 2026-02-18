require('dotenv').config();
const { Pool } = require('pg');
const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: { rejectUnauthorized: false }
});

async function main() {
    console.log('Connecting to DB...');
    try {
        // 1. Check enrollment for specific students
        const r1 = await pool.query(
            `SELECT se.student_id, se.course_id, se.total_sessions, se.attended_sessions, se.attendance_percentage 
             FROM student_enrollment se 
             WHERE se.student_id IN ('24CSL364','24CSR240','24CSR277') 
             ORDER BY se.student_id, se.course_id`
        );
        console.log('=== ENROLLMENT DATA FOR THESE STUDENTS ===');
        r1.rows.forEach(r => console.log(`  ${r.student_id} | ${r.course_id} | total:${r.total_sessions} | attended:${r.attended_sessions} | pct:${r.attendance_percentage}`));
        if (r1.rows.length === 0) console.log('  (NO ROWS FOUND - students have no enrollment!)');

        // 2. Check ALL enrollment records (sample)
        const r5 = await pool.query(
            `SELECT student_id, course_id, total_sessions, attended_sessions FROM student_enrollment ORDER BY student_id LIMIT 15`
        );
        console.log('\n=== SAMPLE ENROLLMENT (first 15 rows) ===');
        r5.rows.forEach(r => console.log(`  ${r.student_id} | ${r.course_id} | total:${r.total_sessions} | attended:${r.attended_sessions}`));
        if (r5.rows.length === 0) console.log('  (TABLE IS COMPLETELY EMPTY!)');

        // 3. Count total enrollment records
        const r6 = await pool.query(`SELECT COUNT(*) as cnt FROM student_enrollment`);
        console.log(`\n=== TOTAL ENROLLMENT RECORDS: ${r6.rows[0].cnt} ===`);

        // 4. Check sessions
        const r7 = await pool.query(
            `SELECT session_id, course_id, class_name, section, status, otp, expires_at FROM sessions ORDER BY session_id DESC LIMIT 5`
        );
        console.log('\n=== RECENT SESSIONS ===');
        r7.rows.forEach(r => console.log(`  #${r.session_id} | ${r.course_id} | ${r.class_name}-${r.section} | status:${r.status} | OTP:${r.otp}`));
        if (r7.rows.length === 0) console.log('  (NO SESSIONS FOUND)');

        // 5. Check attendance_records
        const r8 = await pool.query(
            `SELECT student_id, session_id, course_id, status FROM attendance_records ORDER BY id DESC LIMIT 10`
        );
        console.log('\n=== RECENT ATTENDANCE RECORDS ===');
        r8.rows.forEach(r => console.log(`  ${r.student_id} | session:${r.session_id} | ${r.course_id} | ${r.status}`));
        if (r8.rows.length === 0) console.log('  (NO ATTENDANCE RECORDS)');

        // 6. Students table check
        const r9 = await pool.query(
            `SELECT student_id, year, department, section FROM students WHERE student_id IN ('24CSL364','24CSR240','24CSR277')`
        );
        console.log('\n=== STUDENT INFO ===');
        r9.rows.forEach(r => console.log(`  ${r.student_id} | year:${r.year} | dept:${r.department} | section:${r.section}`));

    } catch (e) {
        console.error('ERROR:', e.message);
    } finally {
        await pool.end();
        console.log('\nDone.');
    }
}

main();
