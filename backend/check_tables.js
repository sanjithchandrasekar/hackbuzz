const { Pool } = require('pg');
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '.env') });

const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: { rejectUnauthorized: false }
});
process.env.NODE_TLS_REJECT_UNAUTHORIZED = '0';

async function check() {
    const tables = ['attendance_logs', 'attendance_records', 'class_sessions', 'sessions'];
    const results = [];
    for (const t of tables) {
        try {
            const res = await pool.query(`SELECT COUNT(*) as cnt FROM ${t}`);
            results.push({ table: t, count: res.rows[0].cnt });
        } catch (e) {
            results.push({ table: t, error: e.message });
        }
    }
    console.log(JSON.stringify(results, null, 2));
    process.exit(0);
}

check();
