const { Pool } = require('pg');
const path = require('path');
const dotenv = require('dotenv');

dotenv.config({ path: path.join(__dirname, '../.env') });

const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: { rejectUnauthorized: false }
});

async function checkGroups() {
    try {
        const { rows } = await pool.query(
            `SELECT student_id, course_id, COUNT(*) 
             FROM student_enrollment 
             GROUP BY student_id, course_id 
             HAVING COUNT(*) > 1`
        );
        console.log(`Groups with count > 1: ${rows.length}`);
        if (rows.length > 0) {
            console.log('Sample group:', rows[0]);
        }
    } catch (e) { console.error(e); } finally { await pool.end(); }
}

checkGroups();
