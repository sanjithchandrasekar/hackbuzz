const { Pool } = require('pg');
const path = require('path');
const dotenv = require('dotenv');

dotenv.config({ path: path.join(__dirname, '../.env') });

const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: { rejectUnauthorized: false }
});

async function fastCleanup() {
    try {
        console.log('--- Fast Cleanup: Merging & Deleting Duplicates ---');

        // 1. Normalize course_id to UPPERCASE
        await pool.query('UPDATE student_enrollment SET course_id = UPPER(course_id)');
        console.log('✓ Course IDs normalized to uppercase.');

        // 2. Identify records to KEEP (the oldest one for each student/course/semester)
        // 3. Delete everything ELSE
        const deleteRes = await pool.query(`
            DELETE FROM student_enrollment 
            WHERE enrollment_id NOT IN (
                SELECT MIN(enrollment_id)
                FROM student_enrollment
                GROUP BY student_id, course_id, semester
            )
        `);
        console.log(`✓ Deleted ${deleteRes.rowCount} redundant records in one go.`);

        // 4. Verification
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

fastCleanup();
