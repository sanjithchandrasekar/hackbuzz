const { Pool } = require('pg');
const path = require('path');
const dotenv = require('dotenv');

dotenv.config({ path: path.join(__dirname, '../.env') });

const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: { rejectUnauthorized: false }
});

async function checkCourseNameDuplicates() {
    try {
        console.log('--- Checking for Same Student, Same Course Name, Different Course IDs ---');
        const res = await pool.query(
            `SELECT se.student_id, c.course_name, COUNT(*) as count, ARRAY_AGG(se.course_id) as ids
             FROM student_enrollment se
             JOIN courses c ON se.course_id = c.course_id
             WHERE se.status = 'active'
             GROUP BY se.student_id, c.course_name
             HAVING COUNT(*) > 1
             LIMIT 10`
        );

        if (res.rows.length > 0) {
            console.log('Found students enrolled in multiple IDs for same course name:');
            console.table(res.rows);
        } else {
            console.log('No such duplicates found.');
        }

    } catch (error) {
        console.error('Error:', error);
    } finally {
        await pool.end();
    }
}

checkCourseNameDuplicates();
