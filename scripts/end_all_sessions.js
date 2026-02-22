const { Pool } = require('pg');
const path = require('path');
const dotenv = require('dotenv');

// Load environment variables
dotenv.config({ path: path.join(__dirname, '../backend/.env') });
console.log('DATABASE_URL:', process.env.DATABASE_URL ? 'Loaded' : 'Not Found');

const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: { rejectUnauthorized: false }
});

async function endAllSessions() {
    try {
        console.log('--- Ending All Active Sessions ---');

        // 1. Update class_sessions table
        const res1 = await pool.query(
            "UPDATE class_sessions SET status = 'completed' WHERE status = 'in_progress'"
        );
        console.log(`Updated class_sessions: ${res1.rowCount} sessions marked as completed.`);

        // 2. Update sessions table (OTP sessions)
        const res2 = await pool.query(
            "UPDATE sessions SET status = 'expired', expires_at = NOW() WHERE status = 'active'"
        );
        console.log(`Updated sessions: ${res2.rowCount} OTP sessions marked as expired.`);

        console.log('All active sessions have been ended successfully.');
        process.exit(0);
    } catch (error) {
        console.error('Error ending sessions:', error.message);
        process.exit(1);
    }
}

endAllSessions();
