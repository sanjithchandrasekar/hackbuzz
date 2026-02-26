const { Pool } = require('pg');
require('dotenv').config({ path: '../.env' });

const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: { rejectUnauthorized: false }
});

async function check() {
    try {
        const { rows: studentCount } = await pool.query('SELECT COUNT(*) FROM students');
        const { rows: timetableCount } = await pool.query('SELECT COUNT(*) FROM class_timetables');
        console.log('Students:', studentCount[0].count);
        console.log('Timetable Entries:', timetableCount[0].count);
    } catch (e) {
        console.error(e);
    } finally {
        await pool.end();
    }
}
check();
