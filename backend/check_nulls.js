const { Pool } = require('pg');
const pool = new Pool({
    connectionString: 'postgresql://postgres.udfphsvzhigupkhdagyx:shanjaym909@aws-1-ap-southeast-1.pooler.supabase.com:6543/postgres?pgbouncer=true',
    ssl: { rejectUnauthorized: false }
});

async function check() {
    try {
        const res = await pool.query("SELECT student_id, first_name, last_name FROM students LIMIT 10");
        console.log("Sample Students:", res.rows);

        const nullCheck = await pool.query("SELECT COUNT(*) FROM students WHERE student_id IS NULL OR first_name IS NULL");
        console.log("Students with NULL student_id or first_name:", nullCheck.rows[0].count);

        process.exit(0);
    } catch (err) {
        console.error('Error:', err.message);
        process.exit(1);
    }
}
check();
