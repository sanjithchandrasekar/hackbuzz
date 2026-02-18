/**
 * Main Consolidated API Handler for Vercel
 * Single function to handle all /api/* routes
 * This solves the 12 serverless function limit on Hobby plan
 */

import { Pool } from 'pg';

const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: { rejectUnauthorized: false }
});

// In-memory tracking of active students for real-time Faculty Dashboard
let activeStudents = {};

export default async (req, res) => {
    // Enable CORS
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS,DELETE,PUT');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    res.setHeader('Content-Type', 'application/json');

    // Add JSON helper
    const sendJSON = (data, statusCode = 200) => {
        res.statusCode = statusCode;
        res.end(JSON.stringify(data));
    };

    if (req.method === 'OPTIONS') {
        res.statusCode = 200;
        return res.end();
    }

    // Parse JSON body if present
    let body = {};
    if (req.body) {
        if (typeof req.body === 'string') {
            try { body = JSON.parse(req.body); } catch (e) { body = {}; }
        } else {
            body = req.body;
        }
    }
    req.body = body;

    try {
        const path = req.url.split('?')[0].replace('/api', '');
        const queryString = req.url.split('?')[1] || '';
        const queryParams = new URLSearchParams(queryString);
        // Convert URLSearchParams to object for easier access
        const params = {};
        for (const [key, value] of queryParams) {
            params[key] = value;
        }

        // DEBUG: Log all requests
        if (process.env.DEBUG_REQUESTS === 'true') {
            console.log(`[DEBUG] ${req.method} ${path} | Full URL: ${req.url}`);
        }

        // ============================================================================
        // DEBUG: View request details
        // ============================================================================
        if (path === '/debug/request' && req.method === 'GET') {
            return sendJSON({
                url: req.url,
                path,
                method: req.method,
                headers: req.headers
            });
        }
        if (path === '/debug/active-sessions' && req.method === 'GET') {
            try {
                await pool.query(`CREATE TABLE IF NOT EXISTS active_sessions (
                    student_id VARCHAR(50) PRIMARY KEY,
                    proximity VARCHAR(50) DEFAULT 'Unknown',
                    last_heartbeat TIMESTAMP DEFAULT CURRENT_TIMESTAMP
                )`);
                
                const { rows } = await pool.query(`
                    SELECT student_id, proximity, last_heartbeat,
                           EXTRACT(EPOCH FROM (CURRENT_TIMESTAMP - last_heartbeat)) as age_seconds
                    FROM active_sessions
                    ORDER BY last_heartbeat DESC
                `);
                return sendJSON({ success: true, count: rows.length, sessions: rows });
            } catch (err) {
                return sendJSON({ success: false, error: err.message }, 500);
            }
        }

        // DEBUG: Test the JOIN query
        // ============================================================================
        if (path === '/debug/test-join' && req.method === 'GET') {
            try {
                await pool.query(`CREATE TABLE IF NOT EXISTS active_sessions (
                    student_id VARCHAR(50) PRIMARY KEY,
                    proximity VARCHAR(50) DEFAULT 'Unknown',
                    last_heartbeat TIMESTAMP DEFAULT CURRENT_TIMESTAMP
                )`);
                
                const courseId = 'CS301';
                const yearStr = 'II';
                const dept = 'CSE';
                const sectionStr = 'A';
                
                const { rows } = await pool.query(`
                    SELECT 
                        s.student_id AS "rollNo",
                        CONCAT(s.first_name, ' ', s.last_name) AS name,
                        COALESCE(se.attendance_percentage, 0) AS percentage,
                        CASE WHEN ash.student_id IS NOT NULL 
                             AND EXTRACT(EPOCH FROM (CURRENT_TIMESTAMP - ash.last_heartbeat)) <= 300
                             THEN true ELSE false END AS "isOnline",
                        COALESCE(ash.proximity, 'Unknown') AS proximity
                    FROM students s
                    LEFT JOIN student_enrollment se ON s.student_id = se.student_id
                        AND TRIM(UPPER(se.course_id)) = TRIM(UPPER($1))
                    LEFT JOIN active_sessions ash ON s.student_id = ash.student_id
                    WHERE TRIM(UPPER(s.year)) = TRIM(UPPER($2))
                      AND TRIM(UPPER(s.department)) = TRIM(UPPER($3))
                      AND TRIM(UPPER(s.section)) = TRIM(UPPER($4))
                    ORDER BY s.student_id ASC LIMIT 10`,
                    [courseId, yearStr, dept, sectionStr]
                );
                
                return sendJSON({ success: true, sampleRows: rows });
            } catch (err) {
                return sendJSON({ success: false, error: err.message }, 500);
            }
        }

        // ============================================================================
        if (path === '/health' || path === '/') {
            return sendJSON({ success: true, timestamp: new Date().toISOString() });
        }

        // ============================================================================
        // COURSES & CLASSES (Shared Endpoints)
        // ============================================================================
        if (path === '/courses') {
            const { rows } = await pool.query('SELECT course_id, course_name FROM courses ORDER BY course_name');
            return sendJSON({ success: true, courses: rows });
        }

        if (path === '/classes') {
            const { rows } = await pool.query(
                'SELECT DISTINCT year, department, section FROM students WHERE year IS NOT NULL ORDER BY year, department, section'
            );
            return sendJSON({ success: true, classes: rows });
        }

        // ============================================================================
        // ATTENDANCE ACTIVE SESSION & PROXIMITY TRACKING (Ultra-fast <500ms)
        // ============================================================================
        if (path === '/attendance/active-session' && req.method === 'GET') {
            const { studentId, proximity, isOnline } = params;

            try {
                // IMMEDIATE RESPONSE: Return before any database operations complete
                // This ensures frontend gets response within <500ms
                const response = { success: true, session: null };

                // Fire-and-forget: Process heartbeat asynchronously WITHOUT WAITING
                (async () => {
                    try {
                        if (isOnline === 'true') {
                            // Ultra-fast UPSERT: Don't validate student, just insert/update
                            await pool.query(
                                `INSERT INTO active_sessions (student_id, proximity, last_heartbeat)
                                 VALUES ($1, $2, CURRENT_TIMESTAMP)
                                 ON CONFLICT (student_id) DO UPDATE SET 
                                    proximity = $2,
                                    last_heartbeat = CURRENT_TIMESTAMP`,
                                [studentId, proximity || 'Unknown']
                            );
                        } else if (isOnline === 'false') {
                            // Quick logout: Delete directly
                            await pool.query(
                                'DELETE FROM active_sessions WHERE student_id = $1',
                                [studentId]
                            );
                        }

                        // Run cleanup EVERY 10 heartbeats (not every request)
                        // This prevents table bloat without slowing down responses
                        if (Math.random() < 0.1) {
                            pool.query(
                                `DELETE FROM active_sessions 
                                 WHERE EXTRACT(EPOCH FROM (CURRENT_TIMESTAMP - last_heartbeat)) > 120`
                            ).catch(err => console.log('[CLEANUP] Error:', err.message));
                        }
                    } catch (err) {
                        console.error('[HEARTBEAT-BG] Error:', err.message);
                    }
                })();

                // Send response IMMEDIATELY (do not await background tasks)
                return sendJSON(response);

            } catch (err) {
                console.error('[ACTIVE-SESSION] Error:', err.message);
                return sendJSON({ success: false, error: err.message }, 500);
            }
        }

        // ============================================================================
        // STUDENT ROUTES - Handle inline to avoid import issues
        // ============================================================================
        if (path.startsWith('/student')) {
            // /student/login
            if (path === '/student/login' && req.method === 'POST') {
                try {
                    const { rollNumber } = req.body;
                    if (!rollNumber) return sendJSON({ success: false, error: 'Roll number required' });

                    const { rows } = await pool.query(
                        `SELECT student_id, first_name, last_name, email, department, year, class_name, section
                         FROM students WHERE student_id = $1 LIMIT 1`,
                        [rollNumber]
                    );

                    if (rows.length === 0) return sendJSON({ success: false, error: 'Student not found' });

                    const student = rows[0];
                    return sendJSON({
                        success: true,
                        student: {
                            studentId: student.student_id,
                            name: (student.first_name || '') + ' ' + (student.last_name || ''),
                            className: student.class_name,
                            section: student.section,
                            rollNumber: student.student_id,
                            department: student.department || 'CSE',
                            year: student.year || 'N/A'
                        }
                    });
                } catch (e) {
                    return sendJSON({ success: false, error: 'Student login error: ' + e.message }, 500);
                }
            }

            // /student/:studentId/dashboard
            const match = path.match(/\/student\/([^/]+)\/dashboard/);
            if (match && match[1]) {
                try {
                    const studentId = match[1];
                    const { rows: studentRows } = await pool.query(
                        'SELECT student_id, first_name, last_name, email, department, year, class_name, section FROM students WHERE student_id = $1',
                        [studentId]
                    );

                    if (studentRows.length === 0) return sendJSON({ success: false, error: 'Student not found' }, 404);

                    const student = studentRows[0];

                    // First, fetch complete timetable to get student's actual courses
                    let timetable = {};
                    let timetableCourses = [];
                    try {
                        const { rows: scheduleRows } = await pool.query(
                            'SELECT day, period, course_id, course_name FROM student_weekly_schedule WHERE student_id = $1 ORDER BY day, period',
                            [studentId]
                        );
                        scheduleRows.forEach(row => {
                            const key = `${row.day}-${row.period}`;
                            timetable[key] = row.course_name || row.course_id;
                            
                            // Track unique course names for filtering
                            const courseKey = (row.course_name || row.course_id).toUpperCase();
                            if (!timetableCourses.includes(courseKey)) {
                                timetableCourses.push(courseKey);
                            }
                        });
                    } catch (scheduleErr) {
                        console.error('[DASHBOARD] Timetable fetch failed:', scheduleErr.message);
                    }

                    // Construct targeted class name for strict filtering (e.g. "II CSE")
                    const targetClass = `${student.year} ${student.department}`.trim();

                    // Compute attendance directly from attendance_records, filtered by timetable courses
                    const { rows: courses } = await pool.query(`
                        SELECT 
                            se.course_id,
                            COALESCE(c.course_name, se.course_id) as course_name,
                            COALESCE(
                                (SELECT COUNT(DISTINCT sess.session_id)
                                 FROM sessions sess
                                 WHERE UPPER(sess.course_id) = UPPER(se.course_id)
                                   AND UPPER(sess.class_name) = UPPER($3)
                                   AND UPPER(sess.section) = UPPER($1)
                                ), 0
                            ) as total_sessions,
                            COALESCE(
                                (SELECT COUNT(DISTINCT ar.session_id)
                                 FROM attendance_records ar
                                 WHERE ar.student_id = $2 AND UPPER(ar.course_id) = UPPER(se.course_id)
                                ), 0
                            ) as attended_sessions
                        FROM student_enrollment se
                        LEFT JOIN courses c ON se.course_id = c.course_id
                        WHERE se.student_id = $2
                            AND (
                                UPPER(COALESCE(c.course_name, se.course_id)) = ANY($4::text[])
                                OR $5::int = 0
                            )
                    `, [student.section, studentId, targetClass, timetableCourses, timetableCourses.length]);

                    const coursesData = courses.map(c => {
                        const total = Number(c.total_sessions) || 0;
                        const attended = Number(c.attended_sessions) || 0;
                        const pct = total > 0 ? ((attended / total) * 100).toFixed(2) : 0;
                        return { ...c, attendance_percentage: Number(pct) };
                    });

                    const totalSessions = coursesData.reduce((sum, c) => sum + c.total_sessions, 0);
                    const attendedSessions = coursesData.reduce((sum, c) => sum + c.attended_sessions, 0);
                    const overallAttendance = totalSessions > 0 ? ((attendedSessions / totalSessions) * 100).toFixed(2) : 0;

                    return sendJSON({
                        success: true,
                        student: {
                            studentId: student.student_id,
                            name: (student.first_name || '') + ' ' + (student.last_name || ''),
                            email: student.email,
                            department: student.department,
                            year: student.year,
                            className: student.class_name,
                            section: student.section
                        },
                        overallAttendance: parseFloat(overallAttendance),
                        courses: coursesData,
                        timetable: timetable
                    });
                } catch (e) {
                    return sendJSON({ success: false, error: 'Dashboard error: ' + e.message }, 500);
                }
            }

            // Fallback for other student routes - try to delegate to router
            try {
                const { default: studentHandler } = await import('../lib_routers/student-router.js');
                return studentHandler(req, res);
            } catch (e) {
                return sendJSON({ success: false, error: 'Student endpoint not found: ' + path }, 404);
            }
        }

        // ============================================================================
        // FACULTY LOGIN - INLINE HANDLER
        // ============================================================================
        if (path === '/faculty-login' && req.method === 'POST') {
            const { name } = req.body;
            if (!name || !name.trim()) {
                return sendJSON({ success: false, error: 'Faculty Name required' }, 400);
            }

            try {
                // Try exact match first
                let { rows } = await pool.query('SELECT * FROM faculty WHERE name = $1', [name.trim()]);

                // Try case-insensitive partial match as fallback
                if (rows.length === 0) {
                    ({ rows } = await pool.query('SELECT * FROM faculty WHERE name ILIKE $1', [`%${name.trim()}%`]));
                }

                if (rows.length > 0) {
                    return sendJSON({ success: true, faculty: rows[0] });
                }

                return sendJSON({ success: false, error: `Faculty Name '${name}' not found.` }, 401);
            } catch (e) {
                console.error('[FACULTY LOGIN] Error:', e.message);
                return sendJSON({ success: false, error: e.message }, 500);
            }
        }

        // ============================================================================
        // FACULTY GENERATE OTP - INLINE HANDLER
        // ============================================================================
        if (path === '/faculty/generate-otp' && req.method === 'POST') {
            const { facultyId, courseId, year, department, section } = req.body;

            if (!courseId || !year || !section) {
                return sendJSON({ success: false, error: 'courseId, year, and section are required' }, 400);
            }

            try {
                const otp = Math.floor(100000 + Math.random() * 900000).toString();
                const strictDuration = 10;
                const expiresAt = new Date(Date.now() + strictDuration * 1000);

                // Ensure course exists
                let { rows: courseCheck } = await pool.query(
                    'SELECT course_id FROM courses WHERE course_id = $1',
                    [courseId]
                );

                if (courseCheck.length === 0) {
                    console.log(`[OTP] Auto-creating missing course: ${courseId}`);
                    await pool.query(
                        'INSERT INTO courses (course_id, course_name, department, credits, is_active) VALUES ($1, $2, $3, 3, true)',
                        [courseId, courseId, department || 'CSE']
                    );
                }

                // Create session
                const className = `${year} ${department}`.trim();
                await pool.query(`CREATE TABLE IF NOT EXISTS sessions (
                    session_id SERIAL PRIMARY KEY, faculty_id VARCHAR(20),
                    course_id VARCHAR(20), class_name VARCHAR(50), section VARCHAR(10),
                    otp VARCHAR(10), status VARCHAR(20) DEFAULT 'active',
                    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, expires_at TIMESTAMP
                )`);

                await pool.query(
                    'INSERT INTO sessions (faculty_id, course_id, class_name, section, otp, expires_at) VALUES ($1, $2, $3, $4, $5, $6)',
                    [facultyId || 'FAC001', courseId, className, section, otp, expiresAt]
                );

                // Auto-enroll students
                try {
                    const { rowCount } = await pool.query(
                        `INSERT INTO student_enrollment (student_id, course_id, total_sessions, attended_sessions, attendance_percentage, enrollment_date, semester, academic_year)
                         SELECT student_id, $1, 0, 0, 0, NOW(), '1', '2025-2026'
                         FROM students
                         WHERE TRIM(UPPER(year)) = TRIM(UPPER($2))
                           AND TRIM(UPPER(department)) = TRIM(UPPER($3))
                           AND TRIM(UPPER(section)) = TRIM(UPPER($4))
                         ON CONFLICT (student_id, course_id, semester) DO NOTHING`,
                        [courseId, year, department, section]
                    );
                    console.log(`[OTP] Auto-enrolled ${rowCount} students for ${courseId}`);
                } catch (enrollErr) {
                    console.error('[OTP] Enrollment failed:', enrollErr.message);
                }

                // Sync session counts
                try {
                    const { rows: maxRows } = await pool.query(
                        `SELECT MAX(se.total_sessions) as maxv
                         FROM student_enrollment se
                         JOIN students s ON se.student_id = s.student_id
                         WHERE TRIM(UPPER(se.course_id)) = TRIM(UPPER($1))
                           AND TRIM(UPPER(s.year)) = TRIM(UPPER($2))
                           AND TRIM(UPPER(s.department)) = TRIM(UPPER($3))
                           AND TRIM(UPPER(s.section)) = TRIM(UPPER($4))`,
                        [courseId, year, department, section]
                    );

                    const currentMax = maxRows[0]?.maxv || 0;
                    const newTotal = currentMax + 1;

                    await pool.query(
                        `UPDATE student_enrollment se
                         SET total_sessions = $1,
                             attendance_percentage = (attended_sessions::numeric / NULLIF($2, 0)) * 100
                         FROM students s
                         WHERE se.student_id = s.student_id
                           AND TRIM(UPPER(se.course_id)) = TRIM(UPPER($3))
                           AND TRIM(UPPER(s.year)) = TRIM(UPPER($4))
                           AND TRIM(UPPER(s.department)) = TRIM(UPPER($5))
                           AND TRIM(UPPER(s.section)) = TRIM(UPPER($6))`,
                        [newTotal, newTotal, courseId, year, department, section]
                    );
                } catch (syncErr) {
                    console.error('[OTP] Sync failed:', syncErr.message);
                }

                return sendJSON({ success: true, otp, duration: strictDuration, expiresAt: expiresAt.toISOString() });
            } catch (e) {
                console.error('[FACULTY OTP] Error:', e.message);
                return sendJSON({ success: false, error: e.message }, 500);
            }
        }

        // ============================================================================
        // FACULTY SUBJECTS - INLINE HANDLER
        // ============================================================================
        if (path === '/faculty/subjects' && req.method === 'GET') {
            try {
                const { year, department, section } = req.query || {};

                if (!year || !department || !section) {
                    return sendJSON({ success: true, subjects: [] });
                }

                const normSection = section.toUpperCase().length > 1
                    ? (section.match(/[A-Z]$/) || [])[0] || section.toUpperCase()
                    : section.toUpperCase();

                // Define timetables for each year/section (matching faculty-router)
                const TIMETABLES = {
                    'II': {
                        'A': { 'Monday-1': 'OS', 'Monday-2': 'CS LAB', 'Monday-3': 'CS LAB', 'Monday-4': 'CS LAB', 'Monday-5': 'SPD', 'Monday-6': 'COUNS', 'Monday-7': 'LIB', 'Tuesday-1': 'PST - I', 'Tuesday-2': 'PST - I', 'Tuesday-3': 'OS', 'Tuesday-4': 'DAA', 'Tuesday-5': 'PPF LAB', 'Tuesday-6': 'PPF LAB', 'Tuesday-7': 'PPF LAB', 'Wednesday-1': 'DBMS', 'Wednesday-2': 'FSD', 'Wednesday-3': 'PST - I', 'Wednesday-4': 'PST - I', 'Wednesday-5': 'DAA', 'Wednesday-6': 'FSD', 'Wednesday-7': 'DAA', 'Thursday-1': 'PPF', 'Thursday-2': 'DBMS LAB', 'Thursday-3': 'DBMS LAB', 'Thursday-4': 'DBMS LAB', 'Thursday-5': 'OS', 'Thursday-6': 'DBMS', 'Thursday-7': 'FSD', 'Friday-1': 'DAA', 'Friday-2': 'DBMS LAB', 'Friday-3': 'DBMS LAB', 'Friday-4': 'DBMS LAB', 'Friday-5': 'PPF', 'Friday-6': 'OS', 'Friday-7': 'DBMS', 'Saturday-1': 'FSD', 'Saturday-2': 'PPF', 'Saturday-3': 'DBMS', 'Saturday-4': 'DAA', 'Saturday-5': 'MP', 'Saturday-6': 'DMP', 'Saturday-7': 'DMP' },
                        'B': { 'Monday-1': 'DBMS', 'Monday-2': 'DAA', 'Monday-3': 'OS', 'Monday-4': 'PPF', 'Monday-5': 'SPD', 'Monday-6': 'COUNS', 'Monday-7': 'LIB', 'Tuesday-1': 'DAA', 'Tuesday-2': 'FSD', 'Tuesday-3': 'PST - I', 'Tuesday-4': 'PST - I', 'Tuesday-5': 'DBMS', 'Tuesday-6': 'FSD', 'Tuesday-7': 'PPF', 'Wednesday-1': 'OS', 'Wednesday-2': 'DBMS LAB', 'Wednesday-3': 'DBMS LAB', 'Wednesday-4': 'DBMS LAB', 'Wednesday-5': 'PST - I', 'Wednesday-6': 'PST - I', 'Wednesday-7': 'PST - I', 'Thursday-1': 'FSD', 'Thursday-2': 'OS', 'Thursday-3': 'DBMS', 'Thursday-4': 'OS', 'Thursday-5': 'DBMS LAB', 'Thursday-6': 'DBMS LAB', 'Thursday-7': 'DBMS LAB', 'Friday-1': 'DAA', 'Friday-2': 'CS LAB', 'Friday-3': 'CS LAB', 'Friday-4': 'CS LAB', 'Friday-5': 'PPF LAB', 'Friday-6': 'PPF LAB', 'Friday-7': 'PPF LAB', 'Saturday-1': 'PPF', 'Saturday-2': 'FSD', 'Saturday-3': 'DAA', 'Saturday-4': 'DBMS', 'Saturday-5': 'MP', 'Saturday-6': 'DMP', 'Saturday-7': 'DMP' },
                        'C': { 'Monday-1': 'DAA', 'Monday-2': 'PPF', 'Monday-3': 'OS', 'Monday-4': 'DBMS', 'Monday-5': 'SPD', 'Monday-6': 'COUNS', 'Monday-7': 'LIB', 'Tuesday-1': 'OS', 'Tuesday-2': 'DBMS LAB', 'Tuesday-3': 'DBMS LAB', 'Tuesday-4': 'DBMS LAB', 'Tuesday-5': 'PST - I', 'Tuesday-6': 'PST - I', 'Tuesday-7': 'DBMS', 'Wednesday-1': 'PST - I', 'Wednesday-2': 'PST - I', 'Wednesday-3': 'DAA', 'Wednesday-4': 'FSD', 'Wednesday-5': 'PPF LAB', 'Wednesday-6': 'PPF LAB', 'Wednesday-7': 'PPF LAB', 'Thursday-1': 'FSD', 'Thursday-2': 'DBMS LAB', 'Thursday-3': 'DBMS LAB', 'Thursday-4': 'DBMS LAB', 'Thursday-5': 'OS', 'Thursday-6': 'DBMS', 'Thursday-7': 'DAA', 'Friday-1': 'OS', 'Friday-2': 'CS LAB', 'Friday-3': 'CS LAB', 'Friday-4': 'CS LAB', 'Friday-5': 'DAA', 'Friday-6': 'FSD', 'Friday-7': 'PPF', 'Saturday-1': 'PPF', 'Saturday-2': 'DAA', 'Saturday-3': 'DBMS', 'Saturday-4': 'FSD', 'Saturday-5': 'MP', 'Saturday-6': 'DMP', 'Saturday-7': 'DMP' },
                        'D': { 'Monday-1': 'FSD', 'Monday-2': 'DBMS LAB', 'Monday-3': 'DBMS LAB', 'Monday-4': 'DBMS LAB', 'Monday-5': 'SPD', 'Monday-6': 'COUNS', 'Monday-7': 'LIB', 'Tuesday-1': 'PST - I', 'Tuesday-2': 'PST - I', 'Tuesday-3': 'OS', 'Tuesday-4': 'DBMS', 'Tuesday-5': 'DAA', 'Tuesday-6': 'OS', 'Tuesday-7': 'PPF', 'Wednesday-1': 'DAA', 'Wednesday-2': 'OS', 'Wednesday-3': 'PST - I', 'Wednesday-4': 'PST - I', 'Wednesday-5': 'DBMS', 'Wednesday-6': 'DAA', 'Wednesday-7': 'FSD', 'Thursday-1': 'PPF', 'Thursday-2': 'FSD', 'Thursday-3': 'DAA', 'Thursday-4': 'OS', 'Thursday-5': 'CS LAB', 'Thursday-6': 'CS LAB', 'Thursday-7': 'CS LAB', 'Friday-1': 'DBMS', 'Friday-2': 'PPF LAB', 'Friday-3': 'PPF LAB', 'Friday-4': 'PPF LAB', 'Friday-5': 'DBMS LAB', 'Friday-6': 'DBMS LAB', 'Friday-7': 'DBMS LAB', 'Saturday-1': 'PPF', 'Saturday-2': 'DAA', 'Saturday-3': 'FSD', 'Saturday-4': 'DBMS', 'Saturday-5': 'MP', 'Saturday-6': 'DMP', 'Saturday-7': 'DMP' },
                        'E': { 'Monday-1': 'FSD', 'Monday-2': 'DBMS LAB', 'Monday-3': 'DBMS LAB', 'Monday-4': 'DBMS LAB', 'Monday-5': 'SPD', 'Monday-6': 'COUNS', 'Monday-7': 'LIB', 'Tuesday-1': 'DAA', 'Tuesday-2': 'PPF', 'Tuesday-3': 'PST - I', 'Tuesday-4': 'PST - I', 'Tuesday-5': 'PPF', 'Tuesday-6': 'DBMS', 'Tuesday-7': 'DAA', 'Wednesday-1': 'OS', 'Wednesday-2': 'PPF LAB', 'Wednesday-3': 'PPF LAB', 'Wednesday-4': 'PPF LAB', 'Wednesday-5': 'PST - I', 'Wednesday-6': 'PST - I', 'Wednesday-7': 'OS', 'Thursday-1': 'DBMS', 'Thursday-2': 'CS LAB', 'Thursday-3': 'CS LAB', 'Thursday-4': 'CS LAB', 'Thursday-5': 'OS', 'Thursday-6': 'FSD', 'Thursday-7': 'DAA', 'Friday-1': 'OS', 'Friday-2': 'DAA', 'Friday-3': 'FSD', 'Friday-4': 'DBMS', 'Friday-5': 'DBMS LAB', 'Friday-6': 'DBMS LAB', 'Friday-7': 'DBMS LAB', 'Saturday-1': 'FSD', 'Saturday-2': 'DBMS', 'Saturday-3': 'PPF', 'Saturday-4': 'DAA', 'Saturday-5': 'MP', 'Saturday-6': 'DMP', 'Saturday-7': 'DMP' },
                        'F': { 'Monday-1': 'OS', 'Monday-2': 'CS LAB', 'Monday-3': 'CS LAB', 'Monday-4': 'CS LAB', 'Monday-5': 'SPD', 'Monday-6': 'COUNS', 'Monday-7': 'LIB', 'Tuesday-1': 'PST - I', 'Tuesday-2': 'PST - I', 'Tuesday-3': 'OS', 'Tuesday-4': 'DAA', 'Tuesday-5': 'PPF LAB', 'Tuesday-6': 'PPF LAB', 'Tuesday-7': 'PPF LAB', 'Wednesday-1': 'DBMS', 'Wednesday-2': 'FSD', 'Wednesday-3': 'PST - I', 'Wednesday-4': 'PST - I', 'Wednesday-5': 'DAA', 'Wednesday-6': 'FSD', 'Wednesday-7': 'DAA', 'Thursday-1': 'PPF', 'Thursday-2': 'DBMS LAB', 'Thursday-3': 'DBMS LAB', 'Thursday-4': 'DBMS LAB', 'Thursday-5': 'OS', 'Thursday-6': 'DBMS', 'Thursday-7': 'FSD', 'Friday-1': 'DAA', 'Friday-2': 'DBMS LAB', 'Friday-3': 'DBMS LAB', 'Friday-4': 'DBMS LAB', 'Friday-5': 'PPF', 'Friday-6': 'OS', 'Friday-7': 'DBMS', 'Saturday-1': 'FSD', 'Saturday-2': 'PPF', 'Saturday-3': 'DBMS', 'Saturday-4': 'DAA', 'Saturday-5': 'MP', 'Saturday-6': 'DMP', 'Saturday-7': 'DMP' }
                    },
                    'III': {
                        'A': { 'Monday-1': 'CD', 'Monday-2': 'CD', 'Monday-3': 'OE', 'Monday-4': 'OE', 'Monday-5': 'SPD', 'Monday-6': 'COUNS', 'Monday-7': 'LIB', 'Tuesday-1': 'Devops', 'Tuesday-2': 'ML', 'Tuesday-3': 'CT Viva', 'Tuesday-4': 'Devops', 'Tuesday-5': 'CD LAB', 'Tuesday-6': 'CD LAB', 'Tuesday-7': 'CD LAB', 'Wednesday-1': 'ML', 'Wednesday-2': 'ML', 'Wednesday-3': 'CD', 'Wednesday-4': 'Devops', 'Wednesday-5': 'PROJ', 'Wednesday-6': 'CT Viva', 'Wednesday-7': 'CT Viva', 'Thursday-1': 'ML', 'Thursday-2': 'CD', 'Thursday-3': 'OE', 'Thursday-4': 'OE', 'Thursday-5': 'ML LAB', 'Thursday-6': 'ML LAB', 'Thursday-7': 'ML LAB', 'Friday-1': 'Devops', 'Friday-2': 'Devops', 'Friday-3': 'ML', 'Friday-4': 'CD', 'Friday-5': 'PROJ', 'Friday-6': 'PROJ', 'Friday-7': 'CT Viva Test', 'Saturday-1': 'EVS', 'Saturday-2': 'PROJ', 'Saturday-3': 'PROJ', 'Saturday-4': 'PROJ', 'Saturday-5': 'PROJ', 'Saturday-6': 'PROJ', 'Saturday-7': 'PROJ' },
                        'B': { 'Monday-1': 'ML', 'Monday-2': 'Devops', 'Monday-3': 'OE', 'Monday-4': 'OE', 'Monday-5': 'SPD', 'Monday-6': 'COUNS', 'Monday-7': 'LIB', 'Tuesday-1': 'CD', 'Tuesday-2': 'CD', 'Tuesday-3': 'Devops', 'Tuesday-4': 'ML', 'Tuesday-5': 'CD LAB', 'Tuesday-6': 'CD LAB', 'Tuesday-7': 'CD LAB', 'Wednesday-1': 'ML', 'Wednesday-2': 'ML', 'Wednesday-3': 'CD', 'Wednesday-4': 'CT Viva', 'Wednesday-5': 'ML LAB', 'Wednesday-6': 'ML LAB', 'Wednesday-7': 'ML LAB', 'Thursday-1': 'Devops', 'Thursday-2': 'ML', 'Thursday-3': 'OE', 'Thursday-4': 'OE', 'Thursday-5': 'PROJ', 'Thursday-6': 'CT Viva', 'Thursday-7': 'CT Viva', 'Friday-1': 'CD', 'Friday-2': 'Devops', 'Friday-3': 'CD', 'Friday-4': 'Devops', 'Friday-5': 'PROJ', 'Friday-6': 'PROJ', 'Friday-7': 'CT Viva Test', 'Saturday-1': 'EVS', 'Saturday-2': 'PROJ', 'Saturday-3': 'PROJ', 'Saturday-4': 'PROJ', 'Saturday-5': 'PROJ', 'Saturday-6': 'PROJ', 'Saturday-7': 'PROJ' },
                        'C': { 'Monday-1': 'Devops', 'Monday-2': 'CD', 'Monday-3': 'OE', 'Monday-4': 'OE', 'Monday-5': 'SPD', 'Monday-6': 'COUNS', 'Monday-7': 'LIB', 'Tuesday-1': 'CD', 'Tuesday-2': 'ML', 'Tuesday-3': 'ML', 'Tuesday-4': 'Devops', 'Tuesday-5': 'CD LAB', 'Tuesday-6': 'CD LAB', 'Tuesday-7': 'CD LAB', 'Wednesday-1': 'Devops', 'Wednesday-2': 'Devops', 'Wednesday-3': 'ML', 'Wednesday-4': 'CD', 'Wednesday-5': 'ML LAB', 'Wednesday-6': 'ML LAB', 'Wednesday-7': 'ML LAB', 'Thursday-1': 'ML', 'Thursday-2': 'CD', 'Thursday-3': 'OE', 'Thursday-4': 'OE', 'Thursday-5': 'PROJ', 'Thursday-6': 'CT Viva', 'Thursday-7': 'CT Viva', 'Friday-1': 'ML', 'Friday-2': 'Devops', 'Friday-3': 'CT Viva', 'Friday-4': 'CD', 'Friday-5': 'PROJ', 'Friday-6': 'PROJ', 'Friday-7': 'CT Viva Test', 'Saturday-1': 'EVS', 'Saturday-2': 'PROJ', 'Saturday-3': 'PROJ', 'Saturday-4': 'PROJ', 'Saturday-5': 'PROJ', 'Saturday-6': 'PROJ', 'Saturday-7': 'PROJ' },
                        'D': { 'Monday-1': 'ML', 'Monday-2': 'CD', 'Monday-3': 'OE', 'Monday-4': 'OE', 'Monday-5': 'SPD', 'Monday-6': 'COUNS', 'Monday-7': 'LIB', 'Tuesday-1': 'CD', 'Tuesday-2': 'ML', 'Tuesday-3': 'Devops', 'Tuesday-4': 'Devops', 'Tuesday-5': 'PROJ', 'Tuesday-6': 'CT Viva', 'Tuesday-7': 'CT Viva', 'Wednesday-1': 'Devops', 'Wednesday-2': 'CT Viva', 'Wednesday-3': 'CD', 'Wednesday-4': 'ML', 'Wednesday-5': 'CD LAB', 'Wednesday-6': 'CD LAB', 'Wednesday-7': 'CD LAB', 'Thursday-1': 'ML', 'Thursday-2': 'ML', 'Thursday-3': 'OE', 'Thursday-4': 'OE', 'Thursday-5': 'ML LAB', 'Thursday-6': 'ML LAB', 'Thursday-7': 'ML LAB', 'Friday-1': 'Devops', 'Friday-2': 'Devops', 'Friday-3': 'CD', 'Friday-4': 'CD', 'Friday-5': 'PROJ', 'Friday-6': 'PROJ', 'Friday-7': 'CT Viva Test' }
                    },
                    'IV': {
                        'A': { 'Monday-1': 'SQT', 'Monday-2': 'SQT', 'Monday-3': 'OE', 'Monday-4': 'OE', 'Monday-5': 'PROJ', 'Monday-6': 'PROJ', 'Monday-7': 'PROJ', 'Tuesday-1': 'OE', 'Tuesday-2': 'OE', 'Tuesday-3': 'SQT', 'Tuesday-4': 'SQT', 'Tuesday-5': 'PROJ', 'Tuesday-6': 'PROJ', 'Tuesday-7': 'PROJ', 'Wednesday-1': 'SQT', 'Wednesday-2': 'SQT', 'Wednesday-3': 'OE', 'Wednesday-4': 'OE', 'Wednesday-5': 'PROJ', 'Wednesday-6': 'PROJ', 'Wednesday-7': 'PROJ', 'Thursday-1': 'OE', 'Thursday-2': 'OE', 'Thursday-3': 'SQT', 'Thursday-4': 'SQT', 'Thursday-5': 'PROJ', 'Thursday-6': 'PROJ', 'Thursday-7': 'PROJ', 'Friday-1': 'SQT', 'Friday-2': 'SQT', 'Friday-3': 'OE', 'Friday-4': 'OE', 'Friday-5': 'PROJ', 'Friday-6': 'PROJ', 'Friday-7': 'PROJ', 'Saturday-1': 'PROJ', 'Saturday-2': 'PROJ', 'Saturday-3': 'PROJ', 'Saturday-4': 'PROJ', 'Saturday-5': 'PROJ', 'Saturday-6': 'PROJ', 'Saturday-7': 'PROJ' },
                        'B': { 'Monday-1': 'SQT', 'Monday-2': 'SQT', 'Monday-3': 'OE', 'Monday-4': 'OE', 'Monday-5': 'PROJ', 'Monday-6': 'PROJ', 'Monday-7': 'PROJ', 'Tuesday-1': 'OE', 'Tuesday-2': 'OE', 'Tuesday-3': 'SQT', 'Tuesday-4': 'SQT', 'Tuesday-5': 'PROJ', 'Tuesday-6': 'PROJ', 'Tuesday-7': 'PROJ', 'Wednesday-1': 'SQT', 'Wednesday-2': 'SQT', 'Wednesday-3': 'OE', 'Wednesday-4': 'OE', 'Wednesday-5': 'PROJ', 'Wednesday-6': 'PROJ', 'Wednesday-7': 'PROJ', 'Thursday-1': 'OE', 'Thursday-2': 'OE', 'Thursday-3': 'SQT', 'Thursday-4': 'SQT', 'Thursday-5': 'PROJ', 'Thursday-6': 'PROJ', 'Thursday-7': 'PROJ', 'Friday-1': 'SQT', 'Friday-2': 'SQT', 'Friday-3': 'OE', 'Friday-4': 'OE', 'Friday-5': 'PROJ', 'Friday-6': 'PROJ', 'Friday-7': 'PROJ', 'Saturday-1': 'PROJ', 'Saturday-2': 'PROJ', 'Saturday-3': 'PROJ', 'Saturday-4': 'PROJ', 'Saturday-5': 'PROJ', 'Saturday-6': 'PROJ', 'Saturday-7': 'PROJ' },
                        'C': { 'Monday-1': 'SQT', 'Monday-2': 'SQT', 'Monday-3': 'OE', 'Monday-4': 'OE', 'Monday-5': 'PROJ', 'Monday-6': 'PROJ', 'Monday-7': 'PROJ', 'Tuesday-1': 'OE', 'Tuesday-2': 'OE', 'Tuesday-3': 'SQT', 'Tuesday-4': 'SQT', 'Tuesday-5': 'PROJ', 'Tuesday-6': 'PROJ', 'Tuesday-7': 'PROJ', 'Wednesday-1': 'SQT', 'Wednesday-2': 'SQT', 'Wednesday-3': 'OE', 'Wednesday-4': 'OE', 'Wednesday-5': 'PROJ', 'Wednesday-6': 'PROJ', 'Wednesday-7': 'PROJ', 'Thursday-1': 'OE', 'Thursday-2': 'OE', 'Thursday-3': 'SQT', 'Thursday-4': 'SQT', 'Thursday-5': 'PROJ', 'Thursday-6': 'PROJ', 'Thursday-7': 'PROJ', 'Friday-1': 'SQT', 'Friday-2': 'SQT', 'Friday-3': 'OE', 'Friday-4': 'OE', 'Friday-5': 'PROJ', 'Friday-6': 'PROJ', 'Friday-7': 'PROJ', 'Saturday-1': 'PROJ', 'Saturday-2': 'PROJ', 'Saturday-3': 'PROJ', 'Saturday-4': 'PROJ', 'Saturday-5': 'PROJ', 'Saturday-6': 'PROJ', 'Saturday-7': 'PROJ' },
                        'D': { 'Monday-1': 'SQT', 'Monday-2': 'SQT', 'Monday-3': 'OE', 'Monday-4': 'OE', 'Monday-5': 'PROJ', 'Monday-6': 'PROJ', 'Monday-7': 'PROJ', 'Tuesday-1': 'OE', 'Tuesday-2': 'OE', 'Tuesday-3': 'SQT', 'Tuesday-4': 'SQT', 'Tuesday-5': 'PROJ', 'Tuesday-6': 'PROJ', 'Tuesday-7': 'PROJ', 'Wednesday-1': 'SQT', 'Wednesday-2': 'SQT', 'Wednesday-3': 'OE', 'Wednesday-4': 'OE', 'Wednesday-5': 'PROJ', 'Wednesday-6': 'PROJ', 'Wednesday-7': 'PROJ', 'Thursday-1': 'OE', 'Thursday-2': 'OE', 'Thursday-3': 'SQT', 'Thursday-4': 'SQT', 'Thursday-5': 'PROJ', 'Thursday-6': 'PROJ', 'Thursday-7': 'PROJ', 'Friday-1': 'SQT', 'Friday-2': 'SQT', 'Friday-3': 'OE', 'Friday-4': 'OE', 'Friday-5': 'PROJ', 'Friday-6': 'PROJ', 'Friday-7': 'PROJ' }
                    }
                };

                // Get timetable for this year/section
                const yearKey = year.toString().toUpperCase().includes('IV') ? 'IV'
                    : year.toString().toUpperCase().includes('III') ? 'III' 
                    : year.toString().toUpperCase().includes('II') ? 'II' 
                    : year.toString() === '4' ? 'IV'
                    : year.toString() === '3' ? 'III'
                    : year.toString() === '2' ? 'II'
                    : 'II';
                
                const sectionTimetable = TIMETABLES[yearKey]?.[normSection] || {};

                // Extract unique subject names from timetable
                const uniqueSubjects = [...new Set(Object.values(sectionTimetable).filter(s => s))];
                const subjectMap = new Map();

                // Query database for course IDs matching these subject names
                if (uniqueSubjects.length > 0) {
                    try {
                        const { rows } = await pool.query(
                            `SELECT DISTINCT course_id, course_name FROM courses
                             WHERE UPPER(course_name) = ANY($1::text[])`,
                            [uniqueSubjects.map(s => s.toUpperCase())]
                        );
                        rows.forEach(r => {
                            const key = r.course_name.toUpperCase().trim();
                            subjectMap.set(key, { course_id: r.course_id, course_name: r.course_name });
                        });
                    } catch (err) {
                        console.error('[FACULTY SUBJECTS] Database query error:', err.message);
                    }

                    // Add subjects without database entries (fallback)
                    uniqueSubjects.forEach(subj => {
                        const key = subj.toUpperCase().trim();
                        if (!subjectMap.has(key)) {
                            subjectMap.set(key, { course_id: subj, course_name: subj });
                        }
                    });
                }

                const sortedSubjects = Array.from(subjectMap.values()).sort((a, b) =>
                    a.course_name.localeCompare(b.course_name)
                );

                return sendJSON({ success: true, subjects: sortedSubjects });
            } catch (e) {
                console.error('[FACULTY SUBJECTS] Error:', e.message);
                return sendJSON({ success: false, error: e.message }, 500);
            }
        }

        // ============================================================================
        // FACULTY CLASS DATA - INLINE HANDLER
        // ============================================================================
        if (path === '/faculty/class-data' && req.method === 'GET') {
            try {
                const { department, year, section, courseId } = req.query || {};

                if (!year || !section) {
                    return sendJSON({ success: false, error: 'Year and Section are required' }, 400);
                }

                // FIRST: Ensure active_sessions table exists and cleanup stale data
                try {
                    await pool.query(`
                        CREATE TABLE IF NOT EXISTS active_sessions (
                            student_id VARCHAR(50) PRIMARY KEY,
                            proximity VARCHAR(50) DEFAULT 'Unknown',
                            last_heartbeat TIMESTAMP DEFAULT CURRENT_TIMESTAMP
                        )
                    `);
                    
                    // Aggressively cleanup: Remove anything older than 2 minutes
                    await pool.query(
                        `DELETE FROM active_sessions 
                         WHERE EXTRACT(EPOCH FROM (CURRENT_TIMESTAMP - last_heartbeat)) > 120`
                    );
                } catch (tableErr) {
                    console.log('[TABLE] Warning during cleanup:', tableErr.message);
                }

                const dept = (department || 'CSE').toUpperCase();
                const yearStr = year.toString().toUpperCase();
                const sectionStr = section.toUpperCase().length > 1
                    ? (section.match(/[A-Z]$/) || [])[0] || section.toUpperCase()
                    : section.toUpperCase();

                // Auto-enroll and sync if courseId present
                if (courseId) {
                    try {
                        const { rows: courseCheck } = await pool.query(
                            'SELECT course_id FROM courses WHERE course_id = $1',
                            [courseId]
                        );

                        if (courseCheck.length === 0) {
                            await pool.query(
                                'INSERT INTO courses (course_id, course_name, department, credits, is_active) VALUES ($1, $2, $3, 3, true)',
                                [courseId, courseId, dept]
                            );
                        }

                        await pool.query(
                            `INSERT INTO student_enrollment (student_id, course_id, total_sessions, attended_sessions, attendance_percentage, enrollment_date, semester, academic_year)
                             SELECT student_id, $1, 0, 0, 0, NOW(), '1', '2025-2026'
                             FROM students
                             WHERE TRIM(UPPER(year)) = TRIM(UPPER($2))
                               AND TRIM(UPPER(department)) = TRIM(UPPER($3))
                               AND TRIM(UPPER(section)) = TRIM(UPPER($4))
                             ON CONFLICT (student_id, course_id, semester) DO NOTHING`,
                            [courseId, yearStr, dept, sectionStr]
                        );

                        const { rows: maxRows } = await pool.query(
                            `SELECT MAX(se.total_sessions) as maxval
                             FROM student_enrollment se
                             JOIN students s ON se.student_id = s.student_id
                             WHERE TRIM(UPPER(se.course_id)) = TRIM(UPPER($1))
                               AND TRIM(UPPER(s.year)) = TRIM(UPPER($2))
                               AND TRIM(UPPER(s.department)) = TRIM(UPPER($3))
                               AND TRIM(UPPER(s.section)) = TRIM(UPPER($4))`,
                            [courseId, yearStr, dept, sectionStr]
                        );

                        const currentMax = maxRows[0]?.maxval || 0;
                        if (currentMax > 0) {
                            await pool.query(
                                `UPDATE student_enrollment se
                                 SET total_sessions = $1,
                                     attendance_percentage = (attended_sessions::numeric / NULLIF($2, 0)) * 100
                                 FROM students s
                                 WHERE se.student_id = s.student_id
                                   AND TRIM(UPPER(se.course_id)) = TRIM(UPPER($3))
                                   AND TRIM(UPPER(s.year)) = TRIM(UPPER($4))
                                   AND TRIM(UPPER(s.department)) = TRIM(UPPER($5))
                                   AND TRIM(UPPER(s.section)) = TRIM(UPPER($6))
                                   AND se.total_sessions < $7`,
                                [currentMax, currentMax, courseId, yearStr, dept, sectionStr, currentMax]
                            );
                        }
                    } catch (syncErr) {
                        console.log('[SYNC] Silent repair failed:', syncErr.message);
                    }
                }

                let rows;
                if (courseId) {
                    // Ensure active_sessions table exists
                    try {
                        await pool.query(`CREATE TABLE IF NOT EXISTS active_sessions (
                            student_id VARCHAR(50) PRIMARY KEY,
                            proximity VARCHAR(50) DEFAULT 'Unknown',
                            last_heartbeat TIMESTAMP DEFAULT CURRENT_TIMESTAMP
                        )`);
                    } catch (createErr) {
                        console.log('[FALLBACK] Warning: Could not ensure active_sessions table');
                    }

                    // ALWAYS use active_sessions JOIN (don't try the is_online column first)
                    const { rows: r } = await pool.query(`
                        SELECT 
                            s.student_id AS "rollNo",
                            CONCAT(s.first_name, ' ', s.last_name) AS name,
                            COALESCE(se.attendance_percentage, 0) AS percentage,
                            COALESCE(se.total_sessions, 0) AS total,
                            COALESCE(se.attended_sessions, 0) AS attended,
                            CASE WHEN ash.student_id IS NOT NULL 
                                 AND EXTRACT(EPOCH FROM (CURRENT_TIMESTAMP - ash.last_heartbeat)) <= 120
                                 THEN true ELSE false END AS "isOnline",
                            COALESCE(ash.proximity, 'Unknown') AS proximity
                        FROM students s
                        LEFT JOIN student_enrollment se ON s.student_id = se.student_id
                            AND TRIM(UPPER(se.course_id)) = TRIM(UPPER($1))
                        LEFT JOIN active_sessions ash ON s.student_id = ash.student_id
                        WHERE TRIM(UPPER(s.year)) = TRIM(UPPER($2))
                          AND TRIM(UPPER(s.department)) = TRIM(UPPER($3))
                          AND TRIM(UPPER(s.section)) = TRIM(UPPER($4))
                        ORDER BY s.student_id ASC`,
                        [courseId, yearStr, dept, sectionStr]
                    );
                    rows = r;
                } else {
                    // No courseId - return all courses for the student
                    // Ensure active_sessions table exists  
                    try {
                        await pool.query(`CREATE TABLE IF NOT EXISTS active_sessions (
                            student_id VARCHAR(50) PRIMARY KEY,
                            proximity VARCHAR(50) DEFAULT 'Unknown',
                            last_heartbeat TIMESTAMP DEFAULT CURRENT_TIMESTAMP
                        )`);
                    } catch (createErr) {
                        console.log('[FALLBACK] Warning: Could not ensure active_sessions table');
                    }

                    // ALWAYS use active_sessions JOIN
                    const { rows: r } = await pool.query(`
                        SELECT 
                            s.student_id AS "rollNo",
                            CONCAT(s.first_name, ' ', s.last_name) AS name,
                            COUNT(DISTINCT se.course_id) AS courseCount,
                            COALESCE(AVG(se.attendance_percentage), 0) AS avgPercentage,
                            CASE WHEN ash.student_id IS NOT NULL 
                                 AND EXTRACT(EPOCH FROM (CURRENT_TIMESTAMP - ash.last_heartbeat)) <= 120
                                 THEN true ELSE false END AS "isOnline",
                            COALESCE(ash.proximity, 'Unknown') AS proximity
                        FROM students s
                        LEFT JOIN student_enrollment se ON s.student_id = se.student_id
                        LEFT JOIN active_sessions ash ON s.student_id = ash.student_id
                        WHERE TRIM(UPPER(s.year)) = TRIM(UPPER($1))
                          AND TRIM(UPPER(s.department)) = TRIM(UPPER($2))
                          AND TRIM(UPPER(s.section)) = TRIM(UPPER($3))
                        GROUP BY s.student_id, s.first_name, s.last_name, ash.student_id, ash.proximity, ash.last_heartbeat
                        ORDER BY s.student_id ASC`,
                        [yearStr, dept, sectionStr]
                    );
                    rows = r;
                }

                // Return enriched results (active status already from SQL query)
                return sendJSON({ success: true, students: rows });
            } catch (e) {
                console.error('[FACULTY CLASS DATA] Error:', e.message);
                return sendJSON({ success: false, error: e.message }, 500);
            }
        }
        // ============================================================================
        if (path.startsWith('/faculty/')) {
            try {
                const { default: facultyHandler } = await import('../lib_routers/faculty-router.js');
                return facultyHandler(req, res);
            } catch (e) {
                console.error('[FACULTY] Router error:', e.message);
                return sendJSON({ success: false, error: 'Faculty router error: ' + e.message }, 500);
            }
        }

        if (path.startsWith('/attendance/')) {
            try {
                const { default: attendanceHandler } = await import('../lib_routers/attendance-router.js');
                return attendanceHandler(req, res);
            } catch (e) {
                console.error('[ATTENDANCE] Router error:', e.message);
                return sendJSON({ success: false, error: 'Attendance router error: ' + e.message }, 500);
            }
        }

        if (path.startsWith('/admin/')) {
            try {
                const { default: adminHandler } = await import('../lib_routers/admin-router.js');
                return adminHandler(req, res);
            } catch (e) {
                console.error('[ADMIN] Router error:', e.message);
                return sendJSON({ success: false, error: 'Admin router error: ' + e.message }, 500);
            }
        }

        if (path.startsWith('/session/')) {
            try {
                const { default: sessionHandler } = await import('../lib_routers/session-router.js');
                return sessionHandler(req, res);
            } catch (e) {
                console.error('[SESSION] Router error:', e.message);
                return sendJSON({ success: false, error: 'Session router error: ' + e.message }, 500);
            }
        }

        // ============================================================================
        // 404 - NOT FOUND
        // ============================================================================
        return sendJSON({ success: false, error: 'Endpoint not found: ' + path }, 404);

    } catch (error) {
        console.error('[API] Error:', error);
        return sendJSON({ success: false, error: 'Server Error: ' + error.message }, 500);
    }
};
