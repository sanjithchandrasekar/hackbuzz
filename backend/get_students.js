const { Pool } = require('pg');
const pool = new Pool({
    connectionString: 'postgresql://postgres.udfphsvzhigupkhdagyx:shanjaym909@aws-1-ap-southeast-1.pooler.supabase.com:6543/postgres?pgbouncer=true',
    ssl: { rejectUnauthorized: false }
});

async function check() {
    try {
        const res = await pool.query("SELECT student_id, first_name, year, section FROM students WHERE UPPER(section) = 'E'");
        const fs = require('fs');
        fs.writeFileSync('students_found.txt', JSON.stringify(res.rows, null, 2));
        process.exit(0);
    } catch (err) {
        fs.writeFileSync('students_found.txt', 'Error: ' + err.message);
        process.exit(1);
    }
}
check();
