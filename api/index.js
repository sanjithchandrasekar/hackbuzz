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

                    // Compute attendance directly from attendance_records
                    const { rows: courses } = await pool.query(`
                        SELECT 
                            se.course_id,
                            COALESCE(c.course_name, se.course_id) as course_name,
                            COALESCE(
                                (SELECT COUNT(DISTINCT sess.session_id)
                                 FROM sessions sess
                                 WHERE UPPER(sess.course_id) = UPPER(se.course_id)
                                   AND (UPPER(sess.class_name) LIKE '%' || UPPER($1) || '%' OR sess.section = $2)
                                ), 0
                            ) as total_sessions,
                            COALESCE(
                                (SELECT COUNT(DISTINCT ar.session_id)
                                 FROM attendance_records ar
                                 WHERE ar.student_id = $3 AND UPPER(ar.course_id) = UPPER(se.course_id)
                                ), 0
                            ) as attended_sessions
                        FROM student_enrollment se
                        LEFT JOIN courses c ON se.course_id = c.course_id
                        WHERE se.student_id = $3
                    `, [student.year, student.section, studentId]);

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
                        timetable: {}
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
        // GENERIC ROUTER DELEGATION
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
