import { Pool } from 'pg';

const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: { rejectUnauthorized: false }
});

export default async (req, res) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'POST,OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

    if (req.method === 'OPTIONS') {
        return res.status(200).end();
    }

    if (req.method !== 'POST') {
        return res.status(405).json({ error: 'Method not allowed' });
    }

    try {
        const { studentId, rollNumber, otp, sessionId } = req.body;

        if (!studentId && !rollNumber) {
            return res.status(400).json({ error: 'studentId or rollNumber required' });
        }

        const id = String(studentId || rollNumber).trim();

        // Check if session is active
        if (sessionId) {
            const sessionIdInt = parseInt(sessionId, 10);
            const session = await pool.query(
                "SELECT * FROM sessions WHERE session_id = $1::INTEGER AND status = 'active' AND expires_at > NOW()",
                [sessionIdInt]
            );

            if (session.rows.length === 0) {
                return res.status(404).json({ success: false, error: 'Session expired or not found' });
            }

            // Verify OTP
            if (otp && session.rows[0].otp !== otp) {
                return res.status(400).json({ success: false, error: 'Invalid OTP' });
            }

            // Create attendance_records table if not exists
            await pool.query(`
                CREATE TABLE IF NOT EXISTS attendance_records (
                    id SERIAL PRIMARY KEY,
                    student_id VARCHAR(20) NOT NULL,
                    session_id INTEGER NOT NULL,
                    course_id VARCHAR(20),
                    status VARCHAR(20) DEFAULT 'present',
                    marked_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    UNIQUE(student_id, session_id)
                )
            `);

            // Mark attendance
            await pool.query(
                "INSERT INTO attendance_records (student_id, session_id, course_id, status) VALUES ($1::TEXT, $2::INTEGER, $3::TEXT, 'present') ON CONFLICT (student_id, session_id) DO NOTHING",
                [id, sessionIdInt, session.rows[0].course_id]
            );

            return res.json({ success: true, message: 'Checked in successfully' });
        }

        res.status(400).json({ error: 'sessionId required' });
    } catch (error) {
        console.error('Check-in error:', error);
        res.status(500).json({ error: error.message });
    }
};
