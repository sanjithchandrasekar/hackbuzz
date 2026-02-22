const { Pool } = require('pg');
const path = require('path');
const dotenv = require('dotenv');

dotenv.config({ path: path.join(__dirname, '../.env') });

const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: { rejectUnauthorized: false }
});

async function ultraFastCleanup() {
    try {
        console.log('--- Ultra Fast Cleanup: Deleting Multi-Semester Duplicates ---');

        // Final normalization
        await pool.query('UPDATE student_enrollment SET course_id = UPPER(course_id)');

        // Keep only the most recent enrollment for each student/course pair
        const deleteRes = await pool.query(`
            DELETE FROM student_enrollment 
            WHERE enrollment_id NOT IN (
                SELECT MAX(enrollment_id)
                FROM student_enrollment
                GROUP BY student_id, UPPER(course_id)
            )
        `);
        console.log(`✓ Deleted ${deleteRes.rowCount} redundant records.`);

        const { rows: verify } = await pool.query(
            "SELECT student_id, course_id, COUNT(*) FROM student_enrollment GROUP BY student_id, course_id HAVING COUNT(*) > 1"
        );
        console.log(`Duplicates remaining: ${verify.length}`);

    } catch (e) {
        console.error('Cleanup Error:', e);
    } finally {
        await pool.end();
    }
}

ultraFastCleanup();
