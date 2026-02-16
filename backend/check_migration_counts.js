
const { Pool } = require('pg');
require('dotenv').config();

const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: { rejectUnauthorized: false }
});

async function check() {
    try {
        const { rows } = await pool.query('SELECT count(*) FROM students');
        console.log(`Total students in DB: ${rows[0].count}`);

        const sections = await pool.query('SELECT section, count(*) FROM students GROUP BY section ORDER BY section');
        console.log('\nStudents per section:');
        sections.rows.forEach(r => console.log(`${r.section || 'N/A'}: ${r.count}`));

    } catch (e) {
        console.error(e);
    } finally {
        await pool.end();
    }
}
check();
