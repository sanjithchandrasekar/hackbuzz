const { Pool } = require('pg');
const pool = new Pool({
    connectionString: 'postgresql://postgres.udfphsvzhigupkhdagyx:shanjaym909@aws-1-ap-southeast-1.pooler.supabase.com:6543/postgres?pgbouncer=true',
    ssl: { rejectUnauthorized: false }
});

async function check() {
    try {
        console.log('Checking database...');
        const res = await pool.query("SELECT year, department, section, COUNT(*) FROM students GROUP BY year, department, section");
        console.log('Found:', JSON.stringify(res.rows, null, 2));
        process.exit(0);
    } catch (err) {
        console.error('Database Error:', err);
        process.exit(1);
    }
}
check();
