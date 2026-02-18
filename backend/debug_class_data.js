const { Pool } = require('pg');
const pool = new Pool({
    connectionString: 'postgresql://postgres.udfphsvzhigupkhdagyx:shanjaym909@aws-1-ap-southeast-1.pooler.supabase.com:6543/postgres?pgbouncer=true',
    ssl: { rejectUnauthorized: false }
});

async function debug() {
    try {
        console.log('Querying II-CSE-E...');
        const res = await pool.query("SELECT student_id, first_name, year, department, section FROM students WHERE UPPER(year) = 'II' AND UPPER(department) = 'CSE' AND UPPER(section) = 'E' LIMIT 10");
        console.log('Matches found:', res.rowCount);
        console.log('Data:', JSON.stringify(res.rows, null, 2));

        const res2 = await pool.query("SELECT DISTINCT year, department, section FROM students");
        console.log('Available Classes:', res2.rows);

        process.exit(0);
    } catch (err) {
        console.error('Debug Error:', err);
        process.exit(1);
    }
}
debug();
