require('dotenv').config({ path: 'd:/Attendance1/backend/.env' });
const { Pool } = require('pg');

const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: { rejectUnauthorized: false }
});

async function undo() {
    try {
        console.log('Undoing database changes...');
        await pool.query('DROP TABLE IF EXISTS proxy_alerts');
        console.log('Dropped table proxy_alerts');
        await pool.query('ALTER TABLE attendance_records DROP COLUMN IF EXISTS device_id');
        console.log('Dropped column device_id from attendance_records');
        await pool.end();
        console.log('Database undo complete.');
    } catch (err) {
        console.error('Error undoing database changes:', err.message);
        process.exit(1);
    }
}

undo();
