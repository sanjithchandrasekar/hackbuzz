const { Pool } = require('pg');
const path = require('path');
const dotenv = require('dotenv');

dotenv.config({ path: path.join(__dirname, '../backend/.env') });

const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: { rejectUnauthorized: false }
});

async function checkDuplicates() {
    try {
        console.log('--- Checking for Duplicate Enrollments ---');
        const res = await pool.query(
            `SELECT student_id, course_id, COUNT(*) as count 
             FROM student_enrollment 
             GROUP BY student_id, course_id 
             HAVING COUNT(*) > 1`
        );

        if (res.rows.length > 0) {
            console.log('Found duplicates:');
            console.table(res.rows);
        } else {
            console.log('No duplicates found based on student_id and course_id.');
        }

        console.log('\n--- Checking Student Dashboard Fetching Logic ---');
        // Let's see if there are any student_enrollment records with different case course_id
        const res2 = await pool.query(
            `SELECT student_id, course_id, semester, total_sessions, attended_sessions 
             FROM student_enrollment 
             WHERE student_id IN (SELECT student_id FROM student_enrollment GROUP BY student_id, LOWER(course_id) HAVING COUNT(*) > 1)
             ORDER BY student_id, course_id`
        );
        if (res2.rows.length > 0) {
            console.log('Potential mixed-case or multi-semester duplicates:');
            console.table(res2.rows.slice(0, 10));
        }

    } catch (error) {
        console.error('Error:', error.message);
    } finally {
        await pool.end();
    }
}

checkDuplicates();
