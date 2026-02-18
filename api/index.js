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

        // ============================================================================
        // HEALTH CHECK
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

                const subjectMap = new Map();
                const addSubject = (id, name) => {
                    if (!id && !name) return;
                    const finalId = id || name;
                    const finalName = name || id;
                    const key = finalName.toUpperCase().trim();
                    const existing = subjectMap.get(key);
                    if (!existing) {
                        subjectMap.set(key, { course_id: finalId, course_name: finalName });
                    } else {
                        const isNewBetter = (finalId !== finalName) && (existing.course_id === existing.course_name);
                        if (isNewBetter) {
                            subjectMap.set(key, { course_id: finalId, course_name: finalName });
                        }
                    }
                };

                // Try database enrollment
                try {
                    const { rows } = await pool.query(
                        `SELECT DISTINCT c.course_id, c.course_name
                         FROM student_enrollment se
                         JOIN students s ON se.student_id = s.student_id
                         JOIN courses c ON se.course_id = c.course_id
                         WHERE (TRIM(UPPER(s.year)) = TRIM(UPPER($1)) OR s.year ILIKE $1)
                           AND (TRIM(UPPER(s.department)) = TRIM(UPPER($2)) OR s.department ILIKE $2)
                           AND (TRIM(UPPER(s.section)) = TRIM(UPPER($3)) OR s.section ILIKE '%' || $3 || '%')`,
                        [year, department, normSection]
                    );
                    rows.forEach(r => addSubject(r.course_id, r.course_name));
                } catch (err) { console.error('Enrollment subjects error:', err.message); }

                // Try courses table
                try {
                    const { rows } = await pool.query(
                        `SELECT DISTINCT course_id, course_name FROM courses
                         WHERE department ILIKE $1 OR department ILIKE $2`,
                        [department, department.substring(0, 1)]
                    );
                    rows.forEach(r => addSubject(r.course_id, r.course_name));
                } catch (err) { console.error('Courses table error:', err.message); }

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
                    const { rows: r } = await pool.query(`
                        SELECT 
                            s.student_id AS "rollNo",
                            CONCAT(s.first_name, ' ', s.last_name) AS name,
                            COALESCE(se.attendance_percentage, 0) AS percentage,
                            COALESCE(se.total_sessions, 0) AS total,
                            COALESCE(se.attended_sessions, 0) AS attended
                        FROM students s
                        LEFT JOIN student_enrollment se ON s.student_id = se.student_id
                            AND TRIM(UPPER(se.course_id)) = TRIM(UPPER($1))
                        WHERE TRIM(UPPER(s.year)) = TRIM(UPPER($2))
                          AND TRIM(UPPER(s.department)) = TRIM(UPPER($3))
                          AND TRIM(UPPER(s.section)) = TRIM(UPPER($4))
                        ORDER BY s.student_id ASC`,
                        [courseId, yearStr, dept, sectionStr]
                    );
                    rows = r;
                } else {
                    const { rows: r } = await pool.query(`
                        SELECT 
                            s.student_id AS "rollNo",
                            CONCAT(s.first_name, ' ', s.last_name) AS name,
                            COUNT(DISTINCT se.course_id) AS courseCount,
                            COALESCE(AVG(se.attendance_percentage), 0) AS avgPercentage
                        FROM students s
                        LEFT JOIN student_enrollment se ON s.student_id = se.student_id
                        WHERE TRIM(UPPER(s.year)) = TRIM(UPPER($1))
                          AND TRIM(UPPER(s.department)) = TRIM(UPPER($2))
                          AND TRIM(UPPER(s.section)) = TRIM(UPPER($3))
                        GROUP BY s.student_id, name
                        ORDER BY s.student_id ASC`,
                        [yearStr, dept, sectionStr]
                    );
                    rows = r;
                }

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
