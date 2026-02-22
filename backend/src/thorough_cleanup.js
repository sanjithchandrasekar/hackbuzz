const { Pool } = require('pg');
const path = require('path');
const dotenv = require('dotenv');

dotenv.config({ path: path.join(__dirname, '../.env') });

const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: { rejectUnauthorized: false }
});

async function thoroughCleanup() {
    try {
        console.log('--- Thorough Cleanup: Deleting Redundant Enrollments ---');

        // Find all duplicates by (student_id, course_id) - ignoring semester for now as it's causing bloat
        const { rows: groups } = await pool.query(
            `SELECT student_id, course_id, COUNT(*) as count 
             FROM student_enrollment 
             WHERE status = 'active'
             GROUP BY student_id, course_id 
             HAVING COUNT(*) > 1`
        );

        console.log(`Found ${groups.length} students with duplicate active enrollments.`);

        let deletedCount = 0;
        for (const group of groups) {
            const { student_id, course_id } = group;

            // Get all enrollment IDs for this pair
            const { rows: records } = await pool.query(
                `SELECT enrollment_id FROM student_enrollment 
                 WHERE student_id = $1 AND course_id = $2 AND status = 'active'
                 ORDER BY enrollment_id ASC`,
                [student_id, course_id]
            );

            if (records.length <= 1) continue;

            const extraIds = records.slice(1).map(r => r.enrollment_id);
            const res = await pool.query(
                `DELETE FROM student_enrollment WHERE enrollment_id = ANY($1)`,
                [extraIds]
            );
            deletedCount += res.rowCount;
        }

        console.log(`Successfully deleted ${deletedCount} redundant enrollment records.`);

        // Also normalize all course_id to uppercase to prevent future branching
        const normRes = await pool.query(`UPDATE student_enrollment SET course_id = UPPER(course_id)`);
        console.log(`Normalized ${normRes.rowCount} course IDs to uppercase.`);

    } catch (e) {
        console.error('Core Error:', e);
    } finally {
        await pool.end();
    }
}

thoroughCleanup();
