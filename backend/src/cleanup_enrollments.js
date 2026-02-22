const { Pool } = require('pg');
const path = require('path');
const dotenv = require('dotenv');

dotenv.config({ path: path.join(__dirname, '../.env') });

const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: { rejectUnauthorized: false }
});

async function cleanupDuplicates() {
    try {
        console.log('--- Database Cleanup: Merging Duplicate Enrollments ---');

        // Let's see all records for a sample student if needed
        const { rows: all } = await pool.query('SELECT COUNT(*) FROM student_enrollment');
        console.log(`Total enrollment records: ${all[0].count}`);

        const { rows: groups } = await pool.query(
            `SELECT student_id, UPPER(course_id) as ucourse_id, semester, COUNT(*) as count 
             FROM student_enrollment 
             GROUP BY student_id, UPPER(course_id), semester 
             HAVING COUNT(*) > 1`
        );

        console.log(`Groups with duplicates: ${groups.length}`);

        for (const group of groups) {
            const { student_id, ucourse_id, semester, count } = group;
            console.log(`Merging ${count} records for Student ${student_id}, Course ${ucourse_id}...`);

            const { rows: records } = await pool.query(
                `SELECT enrollment_id, total_sessions, attended_sessions 
                 FROM student_enrollment 
                 WHERE student_id = $1 AND UPPER(course_id) = $2 AND semester = $3
                 ORDER BY enrollment_id ASC`,
                [student_id, ucourse_id, semester]
            );

            if (records.length < 2) continue;

            const mainId = records[0].enrollment_id;
            const extraIds = records.slice(1).map(r => r.enrollment_id);

            // Merge stats: just take the max to be safe
            const maxTotal = Math.max(...records.map(r => r.total_sessions || 0));
            const maxAttended = Math.max(...records.map(r => r.attended_sessions || 0));

            await pool.query(
                `UPDATE student_enrollment 
                 SET course_id = $1, total_sessions = $2, attended_sessions = $3, 
                     attendance_percentage = CASE WHEN $2 > 0 THEN ($3::numeric / $2) * 100 ELSE 100 END
                 WHERE enrollment_id = $4`,
                [ucourse_id, maxTotal, maxAttended, mainId]
            );

            await pool.query('DELETE FROM student_enrollment WHERE enrollment_id = ANY($1)', [extraIds]);
        }
        console.log('Cleanup finished.');
    } catch (e) {
        console.error('Core Error:', e);
    } finally {
        await pool.end();
    }
}

cleanupDuplicates();
