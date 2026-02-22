const { Pool } = require('pg');
const path = require('path');
const dotenv = require('dotenv');

// Point to .env in the root of the backend folder
dotenv.config({ path: path.join(__dirname, '../.env'), override: true });

const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: { rejectUnauthorized: false }
});

async function endAllSessions() {
    try {
        console.log('--- Ending All Active Sessions ---');
        console.log('DB URL Loaded:', process.env.DATABASE_URL ? 'YES' : 'NO');

        // 1. Update class_sessions table
        try {
            const res1 = await pool.query(
                "UPDATE class_sessions SET status = 'completed' WHERE status = 'in_progress'"
            );
            console.log(`Updated class_sessions: ${res1.rowCount} sessions marked as completed.`);
        } catch (err) {
            console.log('Note: class_sessions table update skipped or failed:', err.message);
        }

        // 2. Update sessions table (OTP sessions)
        try {
            const res2 = await pool.query(
                "UPDATE sessions SET status = 'expired', expires_at = NOW() WHERE status = 'active'"
            );
            console.log(`Updated sessions: ${res2.rowCount} OTP sessions marked as expired.`);
        } catch (err) {
            console.log('Note: sessions table update skipped or failed:', err.message);
        }

        console.log('All active sessions have been ended successfully.');
        process.exit(0);
    } catch (error) {
        console.error('Core Error:', error.message);
        process.exit(1);
    } finally {
        await pool.end();
    }
}

endAllSessions();
