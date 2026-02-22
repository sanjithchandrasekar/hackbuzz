import { Pool } from 'pg';

const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: { rejectUnauthorized: false }
});

function setCors(res) {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
}

function getSubPath(url) {
    const match = url.match(/\/api\/attendance\/(.+?)(\?|$)/);
    return match ? match[1].split('/') : [];
}

async function handleActiveSession(req, res) {
    try {
        const { studentId } = req.query;
        let whereClause = "s.status = 'active' AND s.expires_at > NOW()";
        let params = [];

        if (studentId) {
            // Heartbeat & Proximity Update
            const { proximity } = req.query;
            if (proximity) {
                await pool.query(
                    "UPDATE students SET proximity = $1, updated_at = NOW() WHERE student_id = $2",
                    [proximity, studentId]
                );
            }

            const studentResult = await pool.query(
                "SELECT department, year, section FROM students WHERE student_id = $1",
                [studentId]
            );
            if (studentResult.rows.length > 0) {
                const { department, year, section } = studentResult.rows[0];
                const className = `${year} ${department}`.trim().toUpperCase();
                whereClause += " AND (UPPER(s.class_name) = $1 OR s.class_name IS NULL) AND (UPPER(s.section) = $2 OR s.section IS NULL)";
                params = [className, section ? section.toUpperCase() : null];
            }
        }

        const result = await pool.query(
            `SELECT s.session_id, s.course_id, c.course_name, s.otp, s.status, s.expires_at 
             FROM sessions s 
             LEFT JOIN courses c ON s.course_id = c.course_id
             WHERE ${whereClause}
             ORDER BY s.created_at DESC LIMIT 1`,
            params
        );

        if (result.rows.length > 0) {
            const row = result.rows[0];
            res.json({
                success: true,
                session: {
                    sessionId: row.session_id,
                    courseId: row.course_id,
                    courseName: row.course_name || row.course_id,
                    otp: row.otp,
                    status: row.status,
                    expiry: new Date(row.expires_at).getTime()
                }
            });
        } else {
            res.json({ success: true, session: null });
        }
    } catch (error) {
        console.error('Active session error:', error);
        res.json({ success: true, session: null });
    }
}

async function handleMark(req, res) {
    if (req.method === 'GET') {
        try {
            const result = await pool.query(
                "SELECT s.session_id, s.course_id, s.otp, s.status FROM sessions s WHERE s.status = 'active' AND s.expires_at > NOW() ORDER BY s.created_at DESC LIMIT 1"
            );
            res.json({ success: true, activeSession: result.rows.length > 0 ? result.rows[0] : null });
        } catch (error) {
            res.json({ success: true, activeSession: null });
        }
    } else if (req.method === 'POST') {
        try {
            const { studentId, sessionId, otp } = req.body;
            if (!studentId || !sessionId) return res.status(400).json({ error: 'studentId and sessionId required' });

            // Normalize types to avoid PostgreSQL type inference issues
            const sessionIdInt = parseInt(sessionId, 10);
            const studentIdStr = String(studentId).trim();

            const session = await pool.query(
                "SELECT * FROM sessions WHERE session_id = $1::INTEGER AND status = 'active' AND expires_at > NOW()", [sessionIdInt]
            );
            if (session.rows.length === 0) return res.status(404).json({ success: false, error: 'No active session found' });

            // Allow manual override or check OTP
            if (!req.body.manualOverride && otp && session.rows[0].otp !== otp) {
                return res.status(400).json({ success: false, error: 'Invalid OTP' });
            }

            await pool.query(`CREATE TABLE IF NOT EXISTS attendance_records (
                id SERIAL PRIMARY KEY, student_id VARCHAR(20) NOT NULL,
                session_id INTEGER NOT NULL, course_id VARCHAR(20),
                status VARCHAR(20) DEFAULT 'present', marked_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                UNIQUE(student_id, session_id)
            )`);

            // 1. Check if attendance already marked for this session
            const existingRecord = await pool.query(
                "SELECT 1 FROM attendance_records WHERE student_id = $1::TEXT AND session_id = $2::INTEGER",
                [studentIdStr, sessionIdInt]
            );

            let newAttendanceMarked = false;

            if (existingRecord.rows.length === 0) {
                // Insert new record
                await pool.query(
                    "INSERT INTO attendance_records (student_id, session_id, course_id, status) VALUES ($1::TEXT, $2::INTEGER, $3::TEXT, 'present')",
                    [studentIdStr, sessionIdInt, session.rows[0].course_id]
                );
                newAttendanceMarked = true;
            }

            // SYNC: Only update stats if this was a NEW attendance record
            if (newAttendanceMarked) {
                // 2. Ensure enrollment exists (Safety Check)
                const enrollmentCheck = await pool.query(
                    "SELECT 1 FROM student_enrollment WHERE student_id = $1::TEXT AND course_id = $2::TEXT",
                    [studentIdStr, session.rows[0].course_id]
                );

                if (enrollmentCheck.rows.length === 0) {
                    await pool.query(
                        `INSERT INTO student_enrollment (student_id, course_id, total_sessions, attended_sessions, attendance_percentage, enrollment_date, semester, academic_year)
                         SELECT $1::TEXT, $2::TEXT, 1, 0, 0, NOW(), 
                            (CASE 
                                WHEN UPPER(year) LIKE 'I%' THEN 1 
                                WHEN UPPER(year) LIKE 'II%' THEN 3 
                                WHEN UPPER(year) LIKE 'III%' THEN 5 
                                WHEN UPPER(year) LIKE 'IV%' THEN 7 
                                ELSE 1 
                            END),
                            '2025-2026'
                         FROM students
                         WHERE student_id = $3::TEXT`,
                        [studentIdStr, session.rows[0].course_id, studentIdStr]
                    );
                }

                // 3. Increment attended_sessions safely
                const targetCourseId = String(session.rows[0].course_id).toUpperCase();
                await pool.query(
                    `UPDATE student_enrollment 
                     SET attended_sessions = attended_sessions + 1,
                         attendance_percentage = CASE 
                            WHEN total_sessions > 0 THEN ((attended_sessions + 1)::numeric / total_sessions) * 100 
                            ELSE 100 
                         END
                     WHERE student_id = $1::TEXT 
                       AND UPPER(course_id) = $2::TEXT
                       AND status = 'active'`,
                    [studentIdStr, targetCourseId]
                );
            }

            res.json({ success: true, message: 'Attendance marked successfully' });
        } catch (error) {
            console.error('Mark attendance error:', error);
            res.status(500).json({ error: error.message });
        }
    } else {
        res.status(405).json({ error: 'Method not allowed' });
    }
}

export default async (req, res) => {
    setCors(res);
    if (req.method === 'OPTIONS') return res.status(200).end();

    const segments = getSubPath(req.url);

    if (segments.length === 1) {
        if (segments[0] === 'active-session') {
            await handleActiveSession(req, res);
        } else if (segments[0] === 'mark') {
            await handleMark(req, res);
        } else if (segments[0] === 'manual-mark') {
            // Manual Mark Override by Faculty
            if (req.method !== 'POST') return res.status(405).json({ error: 'POST required' });

            try {
                const { studentId, otp, courseId, year, department, section } = req.body;
                let sessionId = null;

                // First try to find session by OTP
                if (otp) {
                    const sessionRes = await pool.query(
                        "SELECT session_id FROM sessions WHERE otp = $1 AND status = 'active'",
                        [otp]
                    );
                    if (sessionRes.rows.length > 0) {
                        sessionId = sessionRes.rows[0].session_id;
                    }
                }

                // If no session found by OTP, find most recent active session for this class
                if (!sessionId && courseId) {
                    const className = `${year || ''} ${department || ''}`.trim();
                    const recentSession = await pool.query(
                        `SELECT session_id FROM sessions 
                         WHERE UPPER(course_id) = UPPER($1) 
                         AND status = 'active'
                         ORDER BY created_at DESC LIMIT 1`,
                        [courseId]
                    );
                    if (recentSession.rows.length > 0) {
                        sessionId = recentSession.rows[0].session_id;
                    }
                }

                if (!sessionId) {
                    return res.status(404).json({ error: 'No active session found. Please start a session first.' });
                }

                // Inject sessionId and call handleMark
                req.body.sessionId = sessionId;
                req.body.manualOverride = true; // Bypass OTP check

                await handleMark(req, res);
            } catch (e) {
                res.status(500).json({ error: e.message });
            }
        } else {
            res.status(404).json({ error: 'Attendance endpoint not found', path: segments });
        }
    } else {
        res.status(404).json({ error: 'Attendance endpoint not found', path: segments });
    }
};
