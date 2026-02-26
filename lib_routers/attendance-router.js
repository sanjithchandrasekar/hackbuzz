// Mark a student's attendance manually (faculty override)
async function handleManualMark(req, res) {
    if (req.method !== 'POST') return res.status(405).json({ error: 'POST required' });
    try {
        const { studentId, otp, courseId, year, department, section } = req.body;
        if (!studentId) return res.status(400).json({ error: 'studentId required' });

        let sessionId = null;
        // Find session by OTP
        if (otp) {
            const sessionRes = await pool.query(
                "SELECT session_id FROM sessions WHERE otp = $1",
                [otp]
            );
            if (sessionRes.rows.length > 0) sessionId = sessionRes.rows[0].session_id;
        }
        // Fallback: find most recent session for this course/section
        if (!sessionId && courseId) {
            const recentSession = await pool.query(
                `SELECT session_id FROM sessions 
                 WHERE UPPER(course_id) = UPPER($1) 
                 AND TRIM(UPPER(section)) = TRIM(UPPER($2))
                 ORDER BY created_at DESC LIMIT 1`,
                [courseId, section]
            );
            if (recentSession.rows.length > 0) sessionId = recentSession.rows[0].session_id;
        }

        if (!sessionId) return res.status(404).json({ error: 'No active session found. Please start a session first.' });

        const sessionResult = await pool.query(
            'SELECT session_id, course_id, class_name, section FROM sessions WHERE session_id = $1',
            [sessionId]
        );
        const session = sessionResult.rows[0];
        const studentIdStr = String(studentId);
        const sessionIdInt = parseInt(sessionId, 10);

        // Check if already marked
        const existingRecord = await pool.query(
            'SELECT id FROM attendance_records WHERE student_id = $1::TEXT AND session_id = $2::INTEGER',
            [studentIdStr, sessionIdInt]
        );
        if (existingRecord.rows.length > 0) return res.json({ success: true, message: 'Already marked present' });

        // Insert attendance record
        await pool.query(
            `INSERT INTO attendance_records (student_id, session_id, course_id, status, marked_at)
             VALUES ($1::TEXT, $2::INTEGER, $3, 'present', NOW())`,
            [studentIdStr, sessionIdInt, session.course_id]
        );

        // Resolve course name for bidirectional matching
        let courseName = session.course_id;
        let actualCourseId = session.course_id;
        try {
            const { rows: cRows } = await pool.query(
                'SELECT course_id, course_name FROM courses WHERE UPPER(course_id) = UPPER($1) OR UPPER(course_name) = UPPER($1) LIMIT 1',
                [session.course_id]
            );
            if (cRows.length > 0) {
                courseName = cRows[0].course_name || session.course_id;
                actualCourseId = cRows[0].course_id || session.course_id;
            }
        } catch (e) { /* ignore */ }

        // Get actual session count
        const { rows: countRows } = await pool.query(
            `SELECT COUNT(*) as cnt FROM sessions
             WHERE (TRIM(UPPER(course_id)) = TRIM(UPPER($1))
                    OR TRIM(UPPER(course_id)) = TRIM(UPPER($3))
                    OR TRIM(UPPER(course_id)) = TRIM(UPPER($4)))
               AND TRIM(UPPER(section)) = TRIM(UPPER($2))`,
            [session.course_id, session.section, courseName, actualCourseId]
        );
        const actualSessionCount = parseInt(countRows[0]?.cnt || 1, 10);

        // Auto-enroll if needed
        await pool.query(
            `INSERT INTO student_enrollment (student_id, course_id, total_sessions, attended_sessions, attendance_percentage, enrollment_date, semester, academic_year)
             SELECT $1::TEXT, $2::TEXT, $5::INTEGER, 0, 0, NOW(), 
                (CASE WHEN UPPER(year) LIKE 'I%' THEN 1 WHEN UPPER(year) LIKE 'II%' THEN 3 WHEN UPPER(year) LIKE 'III%' THEN 5 WHEN UPPER(year) LIKE 'IV%' THEN 7 ELSE 1 END),
                '2025-2026'
             FROM students WHERE student_id = $4::TEXT
             ON CONFLICT (student_id, course_id, semester) DO NOTHING`,
            [studentIdStr, session.course_id, studentIdStr, studentIdStr, actualSessionCount]
        );

        // Increment attended sessions with bidirectional matching
        await pool.query(
            `UPDATE student_enrollment 
             SET attended_sessions = attended_sessions + 1,
                 attendance_percentage = (attended_sessions + 1)::numeric / NULLIF(total_sessions, 0) * 100
             WHERE student_id = $1::TEXT 
               AND (TRIM(UPPER(course_id)) = TRIM(UPPER($2::TEXT))
                    OR TRIM(UPPER(course_id)) = TRIM(UPPER($3::TEXT))
                    OR TRIM(UPPER(course_id)) = TRIM(UPPER($4::TEXT)))`,
            [studentIdStr, session.course_id, courseName, actualCourseId]
        );

        res.json({ success: true, message: 'Attendance marked manually' });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
}

// Remove a student's attendance for a session (manual unmark by faculty)
async function handleManualUnmark(req, res) {
    if (req.method !== 'POST') return res.status(405).json({ error: 'POST required' });
    try {
        const { studentId, otp, courseId, year, department, section } = req.body;
        let sessionId = null;
        // Find session by OTP
        if (otp) {
            const sessionRes = await pool.query(
                "SELECT session_id FROM sessions WHERE otp = $1",
                [otp]
            );
            if (sessionRes.rows.length > 0) sessionId = sessionRes.rows[0].session_id;
        }
        // Fallback: find most recent session for this course/section
        if (!sessionId && courseId) {
            const recentSession = await pool.query(
                `SELECT session_id FROM sessions 
                 WHERE UPPER(course_id) = UPPER($1) 
                 AND TRIM(UPPER(section)) = TRIM(UPPER($2))
                 ORDER BY created_at DESC LIMIT 1`,
                [courseId, section]
            );
            if (recentSession.rows.length > 0) sessionId = recentSession.rows[0].session_id;
        }
        if (!sessionId) return res.status(404).json({ error: 'No session found.' });

        const studentIdStr = String(studentId);
        const sessionIdInt = parseInt(sessionId, 10);

        // Remove attendance record
        const del = await pool.query(
            'DELETE FROM attendance_records WHERE student_id = $1::TEXT AND session_id = $2::INTEGER',
            [studentIdStr, sessionIdInt]
        );
        // Decrement attended_sessions if deleted - with bidirectional course matching
        if (del.rowCount > 0) {
            let courseName = courseId;
            let actualCourseId = courseId;
            try {
                const { rows: cRows } = await pool.query(
                    'SELECT course_id, course_name FROM courses WHERE UPPER(course_id) = UPPER($1) OR UPPER(course_name) = UPPER($1) LIMIT 1',
                    [courseId]
                );
                if (cRows.length > 0) {
                    courseName = cRows[0].course_name || courseId;
                    actualCourseId = cRows[0].course_id || courseId;
                }
            } catch (e) { /* ignore */ }

            await pool.query(
                `UPDATE student_enrollment 
                 SET attended_sessions = GREATEST(attended_sessions - 1, 0),
                     attendance_percentage = CASE WHEN total_sessions > 0 THEN (GREATEST(attended_sessions - 1, 0)::numeric / total_sessions) * 100 ELSE 0 END
                 WHERE student_id = $1::TEXT 
                   AND (UPPER(course_id) = UPPER($2::TEXT)
                        OR UPPER(course_id) = UPPER($3::TEXT)
                        OR UPPER(course_id) = UPPER($4::TEXT))`,
                [studentIdStr, courseId, courseName, actualCourseId]
            );
        }
        res.json({ success: true, message: 'Attendance unmarked manually' });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
}

// Remove all students' attendance for the current session (manual unmark all by faculty)
async function handleManualUnmarkAll(req, res) {
    if (req.method !== 'POST') return res.status(405).json({ error: 'POST required' });
    try {
        const { otp, courseId, year, department, section } = req.body;
        let sessionId = null;
        // Find session by OTP
        if (otp) {
            const sessionRes = await pool.query(
                "SELECT session_id FROM sessions WHERE otp = $1",
                [otp]
            );
            if (sessionRes.rows.length > 0) sessionId = sessionRes.rows[0].session_id;
        }
        // Fallback: find most recent session for this course/section
        if (!sessionId && courseId) {
            const recentSession = await pool.query(
                `SELECT session_id FROM sessions 
                 WHERE UPPER(course_id) = UPPER($1) 
                 AND TRIM(UPPER(section)) = TRIM(UPPER($2))
                 ORDER BY created_at DESC LIMIT 1`,
                [courseId, section]
            );
            if (recentSession.rows.length > 0) sessionId = recentSession.rows[0].session_id;
        }
        if (!sessionId) return res.status(404).json({ error: 'No session found.' });

        const sessionIdInt = parseInt(sessionId, 10);

        // Get all students marked present in this session
        const present = await pool.query(
            'SELECT student_id FROM attendance_records WHERE session_id = $1::INTEGER',
            [sessionIdInt]
        );
        // Remove all attendance records for this session
        await pool.query('DELETE FROM attendance_records WHERE session_id = $1::INTEGER', [sessionIdInt]);

        // Resolve course name for bidirectional matching
        let courseName = courseId;
        let actualCourseId = courseId;
        try {
            const { rows: cRows } = await pool.query(
                'SELECT course_id, course_name FROM courses WHERE UPPER(course_id) = UPPER($1) OR UPPER(course_name) = UPPER($1) LIMIT 1',
                [courseId]
            );
            if (cRows.length > 0) {
                courseName = cRows[0].course_name || courseId;
                actualCourseId = cRows[0].course_id || courseId;
            }
        } catch (e) { /* ignore */ }

        // Decrement attended_sessions for all affected students with bidirectional matching
        for (const row of present.rows) {
            await pool.query(
                `UPDATE student_enrollment 
                 SET attended_sessions = GREATEST(attended_sessions - 1, 0),
                     attendance_percentage = CASE WHEN total_sessions > 0 THEN (GREATEST(attended_sessions - 1, 0)::numeric / total_sessions) * 100 ELSE 0 END
                 WHERE student_id = $1::TEXT 
                   AND (UPPER(course_id) = UPPER($2::TEXT)
                        OR UPPER(course_id) = UPPER($3::TEXT)
                        OR UPPER(course_id) = UPPER($4::TEXT))`,
                [String(row.student_id), courseId, courseName, actualCourseId]
            );
        }
        res.json({ success: true, message: 'All attendance unmarked for session' });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
}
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
            const { studentId, sessionId, otp, deviceFingerprint } = req.body;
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
                device_fingerprint TEXT DEFAULT NULL,
                proxy_flagged BOOLEAN DEFAULT false,
                UNIQUE(student_id, session_id)
            )`);
            // Ensure columns exist on old tables
            await pool.query(`ALTER TABLE attendance_records ADD COLUMN IF NOT EXISTS device_fingerprint TEXT DEFAULT NULL`).catch(() => { });
            await pool.query(`ALTER TABLE attendance_records ADD COLUMN IF NOT EXISTS proxy_flagged BOOLEAN DEFAULT false`).catch(() => { });

            // 1. Check if attendance already marked for this session
            const existingRecord = await pool.query(
                "SELECT 1 FROM attendance_records WHERE student_id = $1::TEXT AND session_id = $2::INTEGER",
                [studentIdStr, sessionIdInt]
            );

            let newAttendanceMarked = false;

            if (existingRecord.rows.length === 0) {
                // Insert new record with device fingerprint
                const fp = deviceFingerprint || null;
                await pool.query(
                    "INSERT INTO attendance_records (student_id, session_id, course_id, status, device_fingerprint) VALUES ($1::TEXT, $2::INTEGER, $3::TEXT, 'present', $4)",
                    [studentIdStr, sessionIdInt, session.rows[0].course_id, fp]
                );
                newAttendanceMarked = true;
            }

            // SYNC: Only update stats if this was a NEW attendance record
            if (newAttendanceMarked) {
                // 2. Get actual session count for this course/section
                const { rows: sessionCountRows } = await pool.query(
                    `SELECT COUNT(*) as cnt FROM sessions
                     WHERE TRIM(UPPER(course_id)) = TRIM(UPPER($1))
                       AND TRIM(UPPER(section)) = TRIM(UPPER($2))`,
                    [session.rows[0].course_id, session.rows[0].section]
                );
                const actualSessionCount = parseInt(sessionCountRows[0]?.cnt || 1, 10);

                // 3. Ensure enrollment exists (Safety Check)
                const enrollmentCheck = await pool.query(
                    "SELECT 1 FROM student_enrollment WHERE student_id = $1::TEXT AND course_id = $2::TEXT",
                    [studentIdStr, session.rows[0].course_id]
                );

                if (enrollmentCheck.rows.length === 0) {
                    await pool.query(
                        `INSERT INTO student_enrollment (student_id, course_id, total_sessions, attended_sessions, attendance_percentage, enrollment_date, semester, academic_year)
                         SELECT $1::TEXT, $2::TEXT, $4::INTEGER, 0, 0, NOW(), 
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
                        [studentIdStr, session.rows[0].course_id, studentIdStr, actualSessionCount]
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

            // ── Proxy Detection ──
            let proxyAlert = null;
            const fp = deviceFingerprint || null;
            if (fp && newAttendanceMarked) {
                try {
                    const { rows: sameDevice } = await pool.query(
                        `SELECT ar.student_id, s.name FROM attendance_records ar
                         LEFT JOIN students s ON s.student_id = ar.student_id
                         WHERE ar.session_id = $1::INTEGER
                           AND ar.device_fingerprint = $2
                           AND ar.student_id <> $3::TEXT`,
                        [sessionIdInt, fp, studentIdStr]
                    );
                    if (sameDevice.length > 0) {
                        const otherIds = sameDevice.map(r => r.student_id);
                        // Flag all involved records
                        await pool.query(
                            `UPDATE attendance_records SET proxy_flagged = true
                             WHERE session_id = $1::INTEGER AND device_fingerprint = $2`,
                            [sessionIdInt, fp]
                        );
                        proxyAlert = {
                            flagged: true,
                            message: 'Proxy attendance detected. Same device used by multiple students.',
                            sharedWith: otherIds
                        };
                    }
                } catch (e) { console.error('Proxy check error:', e.message); }
            }

            res.json({ success: true, message: 'Attendance marked successfully', proxyAlert });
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
            await handleManualMark(req, res);
        } else if (segments[0] === 'manual-unmark') {
            await handleManualUnmark(req, res);
        } else if (segments[0] === 'manual-unmark-all') {
            await handleManualUnmarkAll(req, res);
        } else {
            res.status(404).json({ error: 'Attendance endpoint not found', path: segments });
        }
    } else {
        res.status(404).json({ error: 'Attendance endpoint not found', path: segments });
    }
};
