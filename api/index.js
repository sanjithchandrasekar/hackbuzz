/**
 * Main Consolidated API Handler for Vercel
 * Single function to handle all /api/* routes
 * This solves the 12 serverless function limit on Hobby plan
 */

import { Pool } from 'pg';

const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: { rejectUnauthorized: false },
    max: 5,  // Reduced pool size for serverless
    idleTimeoutMillis: 10000,  // Close idle connections after 10s
    connectionTimeoutMillis: 10000  // Timeout connection attempts after 10s
});

// Mirror of the code-to-name mapping used across the system
const CODE_TO_NAME = {
    'CS301': 'DBMS', 'CS302': 'FSD', 'CS303': 'OS', 'CS304': 'FSD',
    'CS305': 'DAA', 'CS306': 'DBMS LAB', 'CS307': 'FSD LAB',
    'CS308': 'PPF', 'CS309': 'PPF LAB', 'CS310': 'PST - I',
    'CS311': 'MP', 'CS312': 'DMP', 'CS313': 'CS LAB',
    'CS314': 'SPD', 'CS315': 'COUNS', 'CS316': 'LIB',
    'CS501': 'CD', 'CS502': 'Devops', 'CS503': 'ML', 'CS504': 'OE',
    'CS505': 'CT Viva', 'CS506': 'CD LAB', 'CS507': 'ML LAB',
    'CS508': 'PROJ', 'CS509': 'EVS',
    'CS701': 'SQT', 'CS702': 'CN', 'CS703': 'AI'
};

// Reverse mapping: Display Name -> [Course IDs]
const NAME_TO_CODES = {};
Object.entries(CODE_TO_NAME).forEach(([code, name]) => {
    const key = name.toUpperCase().trim();
    if (!NAME_TO_CODES[key]) NAME_TO_CODES[key] = [];
    NAME_TO_CODES[key].push(code);
});

// In-memory tracking of active students for real-time Faculty Dashboard
let activeStudents = {};

export default async (req, res) => {
    console.log(`[EXEC] ${req.method} ${req.url}`);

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
        const urlParts = (req.url || '').split('?');
        let path = urlParts[0].replace('/api/index.js', '').replace('/api', '') || '/';
        const params = Object.fromEntries(new URLSearchParams(urlParts[1] || ''));

        console.log(`[ROUTING] Original req.url: "${req.url}"`);
        console.log(`[ROUTING] urlParts[0]: "${urlParts[0]}"`);
        console.log(`[ROUTING] Resolved Path before params check: "${path}"`);

        // Vercel rewrites: /api/:path+ -> /api?path=:path+
        if (params.path && (path === '/' || path === '/api' || path === '')) {
            const oldPath = path;
            path = '/' + (params.path.startsWith('/') ? params.path.slice(1) : params.path);
            console.log(`[ROUTING] Path adjusted from "${oldPath}" to "${path}" via params.path`);
        }

        console.log(`[ROUTING] FINAL PATH: "${path}" | Method: ${req.method}`);

        // DEBUG: Log all requests
        if (process.env.DEBUG_REQUESTS === 'true') {
            console.log(`[DEBUG] ${req.method} ${path} | Full URL: ${req.url}`);
        }

        // ============================================================================
        // DELEGATION - DISPATCH TO SUB-ROUTERS
        // ============================================================================
        const prefix = path.split('/')[1]; // faculty, student, admin, etc.

        if (['faculty', 'admin', 'session', 'attendance', 'student'].includes(prefix)) {
            const du = '/api' + path + (urlParts[1] ? '?' + urlParts[1] : '');

            // SPECIAL CASE: Certain faculty/student routes are handled INLINE below
            const isInline = (
                path === '/faculty/class-data' ||
                path === '/faculty/subjects' ||
                path === '/faculty/login' ||
                path === '/student/login' ||
                path.includes('/dashboard') ||
                path === '/attendance/active-session'
            );

            if (!isInline) {
                req.url = du;
                console.log(`[DELEGATION] Dispatching to router: ${path}`);

                try {
                    if (prefix === 'faculty') {
                        const { default: h } = await import('../lib_routers/faculty-router.js');
                        return h(req, res);
                    }
                    if (prefix === 'admin') {
                        const { default: h } = await import('../lib_routers/admin-router.js');
                        return h(req, res);
                    }
                    if (prefix === 'session') {
                        const { default: h } = await import('../lib_routers/session-router.js');
                        return h(req, res);
                    }
                    if (prefix === 'student') {
                        const { default: h } = await import('../lib_routers/student-router.js');
                        return h(req, res);
                    }
                } catch (e) {
                    console.error(`[DELEGATION] Failed for ${path}:`, e.message);
                    return sendJSON({ success: false, error: 'Module error: ' + e.message }, 500);
                }
            }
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

        // ============================================================================
        // DEBUG: Full session diagnosis - check why student doesn't see session
        // ============================================================================
        if (path === '/debug/session-match' && req.method === 'GET') {
            const { studentId } = params;
            try {
                // 1. Get student info
                const { rows: stu } = await pool.query(
                    'SELECT student_id, year, department, section, class_name FROM students WHERE student_id = $1',
                    [studentId || 'UNKNOWN']
                );

                // 2. Get ALL active sessions
                const { rows: allSessions } = await pool.query(`
                    SELECT session_id, course_id, class_name, section, otp, status, expires_at, created_at
                    FROM sessions 
                    WHERE status = 'active' OR expires_at > CURRENT_TIMESTAMP
                    ORDER BY created_at DESC
                    LIMIT 10
                `);

                // 3. Get ALL sessions from today (even expired)
                const { rows: todaySessions } = await pool.query(`
                    SELECT session_id, course_id, class_name, section, otp, status, expires_at
                    FROM sessions 
                    WHERE DATE(created_at) = CURRENT_DATE
                    ORDER BY created_at DESC
                    LIMIT 10
                `);

                const student = stu.length > 0 ? stu[0] : null;
                let matchAnalysis = [];

                if (student && allSessions.length > 0) {
                    const yearStr = (student.year || '').toString().trim();
                    const romanMap = { '1': 'I', '2': 'II', '3': 'III', '4': 'IV' };
                    const romanYear = romanMap[yearStr] || yearStr;
                    const dept = (student.department || '').trim().toUpperCase();
                    const sec = (student.section || '').trim().toUpperCase();

                    matchAnalysis = allSessions.map(s => {
                        const sessClass = (s.class_name || '').trim().toUpperCase();
                        const sessSec = (s.section || '').trim().toUpperCase();
                        const studentClassRoman = `${romanYear} ${dept}`;
                        const studentClassRaw = `${yearStr} ${dept}`;

                        return {
                            sessionId: s.session_id,
                            sessionClass: s.class_name,
                            sessionSection: s.section,
                            studentClassRoman,
                            studentClassRaw,
                            studentSection: sec,
                            classMatchRoman: sessClass === studentClassRoman.toUpperCase(),
                            classMatchRaw: sessClass === studentClassRaw.toUpperCase(),
                            classContainsDept: sessClass.includes(dept),
                            sectionMatch: sessSec === sec,
                            wouldMatch: (sessClass === studentClassRoman.toUpperCase() || sessClass === studentClassRaw.toUpperCase()) && sessSec === sec,
                            status: s.status,
                            expired: s.expires_at ? new Date(s.expires_at) < new Date() : 'no_expiry'
                        };
                    });
                }

                return sendJSON({
                    student: student ? { id: student.student_id, year: student.year, department: student.department, section: student.section, class_name: student.class_name } : 'NOT FOUND',
                    activeSessions: allSessions.length,
                    todaySessions: todaySessions.length,
                    sessions: allSessions,
                    todayAll: todaySessions,
                    matchAnalysis,
                    serverTime: new Date().toISOString()
                });
            } catch (err) {
                return sendJSON({ error: err.message }, 500);
            }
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
                             AND EXTRACT(EPOCH FROM (CURRENT_TIMESTAMP - ash.last_heartbeat)) <= 5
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
        // AUTH - UNIFIED LOGIN
        // ============================================================================
        if (path === '/auth/unified' && req.method === 'POST') {
            const { identifier, password } = body;
            let id = identifier ? identifier.trim() : null;

            if (!id) return sendJSON({ success: false, error: 'Username/ID is required' }, 400);

            try {
                // 1. Check Admin
                if (id.toLowerCase() === 'admin' && password === 'admin') {
                    return sendJSON({ success: true, role: 'admin', user: { name: 'System Admin' } });
                }

                // 2. Check Faculty Table (Case-Insensitive)
                const { rows: facultyRows } = await pool.query(
                    'SELECT * FROM faculty WHERE name ILIKE $1 OR faculty_id = $1',
                    [id]
                );
                if (facultyRows.length > 0) {
                    return sendJSON({ success: true, role: 'faculty', user: facultyRows[0] });
                }

                // 3. Check Student Table
                const rollNo = id.toUpperCase();
                const { rows: studentRows } = await pool.query(
                    `SELECT s.*, 
                     NOT EXISTS(SELECT 1 FROM student_enrollment se WHERE se.student_id = s.student_id AND se.status = 'active') as "isFirstTime"
                     FROM students s 
                     WHERE s.student_id = $1`,
                    [rollNo]
                );
                if (studentRows.length > 0) {
                    const student = studentRows[0];
                    const fullName = `${student.first_name || ''} ${student.last_name || ''}`.trim();
                    return sendJSON({
                        success: true,
                        role: 'student',
                        user: {
                            studentId: student.student_id,
                            name: fullName,
                            department: student.department || 'CSE',
                            year: student.year || 'N/A',
                            section: student.section || 'A'
                        },
                        isFirstTime: student.isFirstTime
                    });
                }

                return sendJSON({ success: false, error: 'Unauthorized: User not found' }, 401);

            } catch (err) {
                console.error('[UNIFIED LOGIN ERROR]:', err);
                return sendJSON({ success: false, error: 'Server authentication error' }, 500);
            }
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

        // DEBUG: View all sessions
        if (path === '/debug/sessions' && req.method === 'GET') {
            try {
                const { rows } = await pool.query('SELECT * FROM sessions ORDER BY created_at DESC LIMIT 50');
                const { rows: students } = await pool.query('SELECT student_id, year, department, section FROM students LIMIT 5');
                return sendJSON({
                    success: true,
                    count: rows.length,
                    sessions: rows,
                    sample_students: students,
                    server_time: new Date().toISOString()
                });
            } catch (err) {
                return sendJSON({ success: false, error: err.message }, 500);
            }
        }

        // FIX-COURSES: Update all courses to have proper display names
        if (path === '/debug/fix-courses' && req.method === 'GET') {
            try {
                const CODE_TO_NAME = {
                    'CS301': 'DBMS', 'CS302': 'FSD', 'CS303': 'OS', 'CS304': 'FSD',
                    'CS305': 'DAA', 'CS306': 'DBMS LAB', 'CS307': 'FSD LAB',
                    'CS308': 'PPF', 'CS309': 'PPF LAB', 'CS310': 'PST - I',
                    'CS311': 'MP', 'CS312': 'DMP', 'CS313': 'CS LAB',
                    'CS314': 'SPD', 'CS315': 'COUNS', 'CS316': 'LIB',
                    'CS501': 'CD', 'CS502': 'Devops', 'CS503': 'ML', 'CS504': 'OE',
                    'CS505': 'CT Viva', 'CS506': 'CD LAB', 'CS507': 'ML LAB',
                    'CS508': 'PROJ', 'CS509': 'EVS', 'CS510': 'CT Viva Test',
                    'CS701': 'SQT', 'CS702': 'CN', 'CS703': 'AI'
                };

                const fixes = [];
                for (const [code, name] of Object.entries(CODE_TO_NAME)) {
                    const result = await pool.query(
                        'UPDATE courses SET course_name = $2 WHERE course_id = $1',
                        [code, name]
                    );
                    if (result.rowCount > 0) {
                        fixes.push({ code, name, updated: result.rowCount });
                    }
                }

                // Also ensure all these courses exist
                for (const [code, name] of Object.entries(CODE_TO_NAME)) {
                    await pool.query(
                        `INSERT INTO courses (course_id, course_name, department, credits, is_active) 
                         VALUES ($1, $2, 'CSE', 3, true) 
                         ON CONFLICT (course_id) DO NOTHING`,
                        [code, name]
                    );
                }

                return sendJSON({ success: true, fixes, message: 'Course names fixed!' });
            } catch (err) {
                return sendJSON({ success: false, error: err.message }, 500);
            }
        }

        // DEBUG: Check enrollment data for a student
        if (path === '/debug/student-enrollment' && req.method === 'GET') {
            const { studentId } = params;
            if (!studentId) return sendJSON({ error: 'studentId required' }, 400);
            try {
                const { rows: enrollments } = await pool.query(
                    `SELECT se.*, c.course_name as resolved_name 
                     FROM student_enrollment se 
                     LEFT JOIN courses c ON se.course_id = c.course_id 
                     WHERE se.student_id = $1`,
                    [studentId]
                );
                const { rows: sessions } = await pool.query(
                    'SELECT course_id, section, COUNT(*) as count FROM sessions GROUP BY course_id, section ORDER BY course_id'
                );
                return sendJSON({ success: true, enrollments, sessionCounts: sessions });
            } catch (err) {
                return sendJSON({ success: false, error: err.message }, 500);
            }
        }

        // ============================================================================
        // ATTENDANCE ACTIVE SESSION & PROXIMITY TRACKING
        // ============================================================================
        if (path === '/attendance/active-session' && req.method === 'GET') {
            const { studentId, proximity, isOnline } = params;

            try {
                // Fire-and-forget: Process heartbeat update asynchronously (non-blocking)
                if (isOnline !== undefined) {
                    (async () => {
                        try {
                            if (isOnline === 'true') {
                                await pool.query(
                                    `INSERT INTO active_sessions (student_id, proximity, last_heartbeat)
                                     VALUES ($1, $2, CURRENT_TIMESTAMP)
                                     ON CONFLICT (student_id) DO UPDATE SET 
                                        proximity = $2,
                                        last_heartbeat = CURRENT_TIMESTAMP`,
                                    [studentId, proximity || 'Unknown']
                                );
                            } else if (isOnline === 'false') {
                                await pool.query(
                                    'DELETE FROM active_sessions WHERE student_id = $1',
                                    [studentId]
                                );
                            }
                            if (Math.random() < 0.1) {
                                pool.query(
                                    `DELETE FROM active_sessions 
                                     WHERE EXTRACT(EPOCH FROM (CURRENT_TIMESTAMP - last_heartbeat)) > 20`
                                ).catch(err => { });
                            }
                        } catch (err) {
                            console.error('[HEARTBEAT-BG] Error:', err.message);
                        }
                    })();
                }

                // ALWAYS check database for active faculty sessions
                const { rows: studentRows } = await pool.query(
                    'SELECT year, department, section FROM students WHERE student_id = $1',
                    [studentId]
                );

                if (studentRows.length === 0) {
                    return sendJSON({ success: true, session: null, debug: 'Student not found in DB' });
                }

                const { year, department, section } = studentRows[0];

                // Normalize year: "2" -> "II", keep "II" as "II"
                let yearStr = (year || '').toString().trim();
                let romanYear = yearStr;
                const romanMap = { '1': 'I', '2': 'II', '3': 'III', '4': 'IV' };
                if (romanMap[yearStr]) romanYear = romanMap[yearStr];
                // Also handle reverse: "II" -> "2" etc for raw matching
                const reverseRomanMap = { 'I': '1', 'II': '2', 'III': '3', 'IV': '4' };
                let numericYear = reverseRomanMap[yearStr] || yearStr;

                const dept = (department || '').toString().trim().toUpperCase();
                const sec = (section || '').toString().trim().toUpperCase();

                // Build all possible class_name variations
                const classVariations = [
                    `${romanYear} ${dept}`,
                    `${numericYear} ${dept}`,
                    `${yearStr} ${dept}`,
                    `${romanYear} ${department}`,
                    `${yearStr} ${department}`,
                    dept  // Just department alone
                ].map(v => v.trim().toUpperCase()).filter(v => v.length > 0);

                // Remove duplicates
                const uniqueClasses = [...new Set(classVariations)];

                console.log(`[SESSION-CHECK] Student ${studentId}: year='${yearStr}', roman='${romanYear}', dept='${dept}', sec='${sec}', classVariations=${JSON.stringify(uniqueClasses)}`);

                // STRATEGY 1: Try matching with ALL possible class name variations
                const placeholders = uniqueClasses.map((_, i) => `$${i + 1}`).join(', ');
                const sectionIdx = uniqueClasses.length + 1;

                const { rows: activeSessions } = await pool.query(`
                    SELECT s.session_id, s.course_id, c.course_name, s.otp, s.status, s.expires_at,
                           s.class_name, s.section as session_section
                    FROM sessions s
                    LEFT JOIN courses c ON s.course_id = c.course_id
                    WHERE TRIM(UPPER(s.class_name)) IN (${placeholders})
                      AND TRIM(UPPER(s.section)) = TRIM(UPPER($${sectionIdx}))
                      AND (s.status = 'active' OR s.expires_at > CURRENT_TIMESTAMP)
                    ORDER BY s.created_at DESC
                    LIMIT 1
                `, [...uniqueClasses, sec]);

                if (activeSessions.length > 0) {
                    const session = activeSessions[0];
                    console.log(`[SESSION-MATCH] Found session ${session.session_id} for ${studentId}: ${session.course_name}`);
                    return sendJSON({
                        success: true,
                        session: {
                            courseId: session.course_id,
                            courseName: session.course_name || session.course_id,
                            otp: session.otp,
                            sessionId: session.session_id,
                            expiry: session.expires_at ? new Date(session.expires_at).getTime() : (Date.now() + 10000)
                        }
                    });
                }

                // STRATEGY 2: If no match by class, check ALL active sessions (maybe class format is unexpected)
                const { rows: anySessions } = await pool.query(`
                    SELECT s.session_id, s.course_id, c.course_name, s.otp, s.status, s.expires_at,
                           s.class_name, s.section as session_section
                    FROM sessions s
                    LEFT JOIN courses c ON s.course_id = c.course_id
                    WHERE (s.status = 'active' OR s.expires_at > CURRENT_TIMESTAMP)
                    ORDER BY s.created_at DESC
                    LIMIT 5
                `);

                if (anySessions.length > 0) {
                    // Try fuzzy matching: department contains, section matches
                    for (const sess of anySessions) {
                        const sessClass = (sess.class_name || '').toUpperCase().trim();
                        const sessSec = (sess.session_section || '').toUpperCase().trim();

                        // Check if department is contained in session class AND section matches
                        const deptMatch = sessClass.includes(dept);
                        const secMatch = sessSec === sec;

                        if (deptMatch && secMatch) {
                            console.log(`[SESSION-FUZZY] Fuzzy match for ${studentId}: session class='${sessClass}' contains dept='${dept}', sec match='${secMatch}'`);
                            return sendJSON({
                                success: true,
                                session: {
                                    courseId: sess.course_id,
                                    courseName: sess.course_name || sess.course_id,
                                    otp: sess.otp,
                                    sessionId: sess.session_id,
                                    expiry: sess.expires_at ? new Date(sess.expires_at).getTime() : (Date.now() + 10000)
                                }
                            });
                        }
                    }

                    // Log ALL active sessions for debugging
                    console.log(`[SESSION-NOMATCH] ${anySessions.length} active sessions exist but none match student ${studentId}(${yearStr}/${dept}/${sec}):`);
                    anySessions.forEach(s => {
                        console.log(`  -> Session ${s.session_id}: class='${s.class_name}', section='${s.session_section}', course=${s.course_id}`);
                    });
                }

                return sendJSON({ success: true, session: null });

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
            const dashboardMatch = path.match(/\/student\/([^/]+)\/dashboard/);
            if (dashboardMatch && dashboardMatch[1]) {
                const studentIdRaw = dashboardMatch[1];
                const studentId = studentIdRaw.trim().toUpperCase();

                console.log(`[DASHBOARD-REQ] Fetching for ${studentId} (Raw: ${studentIdRaw})`);

                try {
                    // 1. Fetch student info
                    const { rows: studentRows } = await pool.query(
                        'SELECT student_id, first_name, last_name, email, department, year, class_name, section FROM students WHERE UPPER(student_id) = $1',
                        [studentId]
                    );

                    if (studentRows.length === 0) {
                        console.warn(`[DASHBOARD-ERROR] Student ${studentId} not found in DB`);
                        return sendJSON({ success: false, error: `Student profile for ${studentId} not found.` }, 404);
                    }

                    const studentProfile = studentRows[0];
                    const section = (studentProfile.section || '').trim().toUpperCase();

                    // 2. Fetch complete timetable
                    let timetable = {};
                    try {
                        const { rows: scheduleRows } = await pool.query(
                            'SELECT day, period, course_name FROM student_weekly_schedule WHERE student_id = $1 ORDER BY day, period',
                            [studentProfile.student_id]
                        );
                        scheduleRows.forEach(row => {
                            const key = `${row.day}-${row.period}`;
                            timetable[key] = row.course_name;
                        });
                    } catch (scheduleErr) {
                        console.error('[DASHBOARD] Timetable fetch failed:', scheduleErr.message);
                    }

                    // 3. Fetch course attendance metrics
                    // We join student_enrollment with aggregated counts from sessions and records
                    const { rows: coursesAgg } = await pool.query(`
                        WITH student_subjects AS (
                            SELECT DISTINCT course_id 
                            FROM student_enrollment 
                            WHERE student_id = $1
                        ),
                        course_sessions AS (
                            SELECT 
                                sess.course_id,
                                COUNT(*)::int as total_count
                            FROM sessions sess
                            WHERE (
                                TRIM(UPPER(sess.section)) = $2
                                OR sess.section ILIKE '%' || $2 || '%'
                                OR $2 ILIKE '%' || sess.section || '%'
                            )
                            GROUP BY sess.course_id
                        ),
                        attended_sessions AS (
                            SELECT 
                                sess.course_id,
                                COUNT(*)::int as attended_count
                            FROM attendance_records ar
                            JOIN sessions sess ON ar.session_id = sess.session_id
                            WHERE ar.student_id = $1 
                            AND (ar.status = 'present' OR ar.status IS NULL)
                            GROUP BY sess.course_id
                        )
                        SELECT 
                            ss.course_id as raw_id,
                            COALESCE(c.course_id, ss.course_id) as resolved_id,
                            COALESCE(c.course_name, ss.course_id) as resolved_name,
                            COALESCE(cs.total_count, 0) as total_sessions,
                            COALESCE(ads.attended_count, 0) as attended_sessions
                        FROM student_subjects ss
                        LEFT JOIN courses c ON UPPER(TRIM(ss.course_id)) = UPPER(TRIM(c.course_id))
                        LEFT JOIN course_sessions cs ON UPPER(TRIM(cs.course_id)) = UPPER(TRIM(ss.course_id))
                        LEFT JOIN attended_sessions ads ON UPPER(TRIM(ads.course_id)) = UPPER(TRIM(ss.course_id))
                    `, [studentProfile.student_id, section]);

                    // 4. Merge results (in case of duplicate course IDs or names)
                    const courseMap = {};
                    coursesAgg.forEach(e => {
                        const key = (e.resolved_name || e.resolved_id || e.raw_id).toUpperCase();
                        if (!courseMap[key]) {
                            courseMap[key] = {
                                course_id: e.resolved_id || e.raw_id,
                                course_name: e.resolved_name || e.raw_id,
                                total_sessions: Number(e.total_sessions) || 0,
                                attended_sessions: Number(e.attended_sessions) || 0
                            };
                        } else {
                            courseMap[key].total_sessions += Number(e.total_sessions) || 0;
                            courseMap[key].attended_sessions += Number(e.attended_sessions) || 0;
                        }
                    });

                    const coursesData = Object.values(courseMap).map(c => {
                        const total = c.total_sessions;
                        const attended = c.attended_sessions;
                        const pct = total > 0 ? ((attended / total) * 100) : 0;
                        return {
                            ...c,
                            attendance_percentage: parseFloat(pct.toFixed(2))
                        };
                    });

                    const totalSessionsNum = coursesData.reduce((sum, c) => sum + c.total_sessions, 0);
                    const attendedSessionsNum = coursesData.reduce((sum, c) => sum + c.attended_sessions, 0);
                    const overallAttendance = totalSessionsNum > 0 ? (attendedSessionsNum / totalSessionsNum * 100) : 0;

                    return sendJSON({
                        success: true,
                        student: {
                            studentId: studentProfile.student_id,
                            name: `${studentProfile.first_name || ''} ${studentProfile.last_name || ''}`.trim(),
                            email: studentProfile.email,
                            department: studentProfile.department,
                            year: studentProfile.year,
                            className: studentProfile.class_name,
                            section: studentProfile.section,
                            rollNumber: studentProfile.student_id
                        },
                        overallAttendance: parseFloat(overallAttendance.toFixed(2)),
                        courses: coursesData,
                        timetable: timetable
                    });
                } catch (e) {
                    console.error('[DASHBOARD-FATAL]:', e);
                    return sendJSON({ success: false, error: 'Dashboard failed: ' + e.message }, 500);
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
        if (path === '/faculty/login' && req.method === 'POST') {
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
        // ============================================================================
        // DIAGNOSTIC: Check why a specific student isn't matching a session
        // ============================================================================
        if (path === '/debug/diagnose-session' && req.method === 'GET') {
            const { studentId } = params;
            if (!studentId) return sendJSON({ error: 'studentId required' }, 400);

            try {
                // 1. Get Student Info
                const { rows: students } = await pool.query('SELECT * FROM students WHERE student_id = $1', [studentId]);
                if (students.length === 0) return sendJSON({ status: 'Student Not Found', studentId });

                const student = students[0];
                const studentClass = `${student.year} ${student.department}`.trim();

                // 2. Get ALL active sessions (ignoring class)
                const { rows: allSessions } = await pool.query(`
                    SELECT * FROM sessions 
                    WHERE status = 'active' OR expires_at > CURRENT_TIMESTAMP
                `);

                // 3. Analyze matches
                const analysis = allSessions.map(session => {
                    const classMatch = session.class_name.trim().toUpperCase() === studentClass.trim().toUpperCase();
                    const sectionMatch = session.section.trim().toUpperCase() === student.section.trim().toUpperCase();

                    // Detailed breakdown
                    return {
                        sessionId: session.session_id,
                        sessionClass: session.class_name,
                        studentClass: studentClass,
                        classMatch,
                        classMatchDebug: `'${session.class_name.trim().toUpperCase()}' === '${studentClass.trim().toUpperCase()}'`,
                        sessionSection: session.section,
                        studentSection: student.section,
                        sectionMatch,
                        status: session.status,
                        expiresAt: session.expires_at,
                        isExpired: new Date(session.expires_at) < new Date()
                    };
                });

                return sendJSON({
                    success: true,
                    student: {
                        id: student.student_id,
                        class: studentClass,
                        section: student.section,
                        yearRaw: student.year
                    },
                    activeSessionsFound: allSessions.length,
                    analysis
                });

            } catch (err) {
                return sendJSON({ error: err.message }, 500);
            }
        }

        // ============================================================================
        // FACULTY GENERATE OTP - INLINE HANDLER
        // ============================================================================
        if (path === '/faculty/generate-otp' && req.method === 'POST') {
            const { facultyId, courseId, year, department, section } = req.body;

            console.log(`[OPT-DEBUG] Request: Course=${courseId}, Year=${year}, Dept=${department}, Section=${section}`);

            if (!courseId || !year || !section) {
                return sendJSON({ success: false, error: 'courseId, year, and section are required' }, 400);
            }

            try {
                const otp = Math.floor(100000 + Math.random() * 900000).toString();
                const strictDuration = 10; // 10 seconds - synced across all devices
                const expiresAt = new Date(Date.now() + strictDuration * 1000);

                // Ensure course exists with proper display name
                let { rows: courseCheck } = await pool.query(
                    'SELECT course_id FROM courses WHERE course_id = $1',
                    [courseId]
                );

                const courseName = CODE_TO_NAME[courseId.toUpperCase()] || courseId;

                if (courseCheck.length === 0) {
                    console.log(`[OTP] Auto-creating missing course: ${courseId} -> ${courseName}`);
                    await pool.query(
                        'INSERT INTO courses (course_id, course_name, department, credits, is_active) VALUES ($1, $2, $3, 3, true)',
                        [courseId, courseName, department || 'CSE']
                    );
                } else {
                    // Update existing course to have proper name if it was wrongly set
                    await pool.query(
                        'UPDATE courses SET course_name = $2 WHERE course_id = $1 AND (course_name = $1 OR course_name IS NULL)',
                        [courseId, courseName]
                    );
                }

                // Create session
                const romanMap = { '1': 'I', '2': 'II', '3': 'III', '4': 'IV' };
                const yearStr = year.toString().trim();
                const normalizedYear = romanMap[yearStr] || yearStr;
                const className = `${normalizedYear} ${department}`.trim();

                console.log(`[OTP-DEBUG] Creating Session: Class='${className}', Section='${section}', OTP=${otp}`);

                await pool.query(`CREATE TABLE IF NOT EXISTS sessions (
                    session_id SERIAL PRIMARY KEY, faculty_id VARCHAR(20),
                    course_id VARCHAR(20), class_name VARCHAR(50), section VARCHAR(10),
                    otp VARCHAR(10), status VARCHAR(20) DEFAULT 'active',
                    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, expires_at TIMESTAMP
                )`);

                const insertRes = await pool.query(
                    'INSERT INTO sessions (faculty_id, course_id, class_name, section, otp, expires_at) VALUES ($1, $2, $3, $4, $5, $6) RETURNING session_id',
                    [facultyId || 'FAC001', courseId, className, section, otp, expiresAt]
                );
                console.log(`[OTP-DEBUG] Insert Success. New Session ID: ${insertRes.rows[0]?.session_id}`);

                // Semester calculation logic
                const semesterNum =
                    normalizedYear.includes('IV') ? 7 :
                        normalizedYear.includes('III') ? 5 :
                            normalizedYear.includes('II') ? 3 : 1;

                // Auto-enroll students using robust year matching
                try {
                    const { rowCount } = await pool.query(
                        `INSERT INTO student_enrollment (student_id, course_id, total_sessions, attended_sessions, attendance_percentage, enrollment_date, semester, academic_year)
                         SELECT student_id, $1, 0, 0, 0, NOW(), $5, '2025-2026'
                         FROM students
                         WHERE (TRIM(UPPER(year)) = TRIM(UPPER($2)) OR TRIM(UPPER(year)) = TRIM(UPPER($6)))
                           AND TRIM(UPPER(department)) = TRIM(UPPER($3))
                           AND TRIM(UPPER(section)) = TRIM(UPPER($4))
                         ON CONFLICT (student_id, course_id, semester) DO NOTHING`,
                        [courseId, normalizedYear, department, section, semesterNum, yearStr]
                    );
                    console.log(`[OTP] Auto-enrolled ${rowCount} students for ${courseId}`);
                } catch (enrollErr) {
                    console.error('[OTP] Enrollment failed:', enrollErr.message);
                }

                // COUNT actual sessions from sessions table (source of truth - no increment needed)
                try {
                    const { rows: countRows } = await pool.query(
                        `SELECT COUNT(*) as cnt FROM sessions
                         WHERE TRIM(UPPER(course_id)) = TRIM(UPPER($1))
                           AND TRIM(UPPER(section)) = TRIM(UPPER($2))`,
                        [courseId, section]
                    );
                    const sessionCount = parseInt(countRows[0]?.cnt || 0, 10);
                    console.log(`[OTP] Session COUNT for ${courseId} section ${section} = ${sessionCount}`);

                    await pool.query(
                        `UPDATE student_enrollment se
                         SET total_sessions = $1,
                             attendance_percentage = CASE WHEN $1 > 0 THEN (attended_sessions::numeric / $1::numeric) * 100 ELSE 0 END
                         FROM students s
                         WHERE se.student_id = s.student_id
                           AND TRIM(UPPER(se.course_id)) = TRIM(UPPER($2))
                           AND (TRIM(UPPER(s.year)) = TRIM(UPPER($3)) OR TRIM(UPPER(s.year)) = TRIM(UPPER($4)))
                           AND TRIM(UPPER(s.department)) = TRIM(UPPER($5))
                           AND TRIM(UPPER(s.section)) = TRIM(UPPER($6))`,
                        [sessionCount, courseId, normalizedYear, yearStr, department, section]
                    );
                    console.log(`[OTP] SET total_sessions = ${sessionCount} for all students`);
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
        // FACULTY STOP SESSION - INLINE HANDLER
        // ============================================================================
        if (path === '/faculty/stop-session' && req.method === 'POST') {
            try {
                const { courseId, year, department, section } = req.body;

                if (!courseId || !year || !section) {
                    return sendJSON({ success: false, error: 'courseId, year, and section are required' }, 400);
                }

                const className = `${year} ${department}`.trim();

                // Mark all active sessions for this course/class as expired
                await pool.query(
                    `UPDATE sessions SET status = 'expired', expires_at = NOW() 
                     WHERE UPPER(course_id) = UPPER($1) 
                     AND UPPER(class_name) = UPPER($2)
                     AND UPPER(section) = UPPER($3)
                     AND status = 'active'`,
                    [courseId, className, section]
                );

                console.log(`[STOP] Session stopped for ${courseId} - ${className} - Section ${section}`);

                return sendJSON({ success: true, message: 'Session stopped successfully' });
            } catch (e) {
                console.error('[FACULTY STOP] Error:', e.message);
                return sendJSON({ success: false, error: e.message }, 500);
            }
        }

        // ============================================================================
        // FACULTY RESTART OTP - INLINE HANDLER
        // ============================================================================
        if (path === '/faculty/restart-otp' && req.method === 'POST') {
            try {
                const { facultyId, year, department, section } = req.body;
                const courseId = req.body.courseId ? req.body.courseId.trim().toUpperCase() : null;

                if (!courseId || !year || !section) {
                    return sendJSON({ success: false, error: 'courseId, year, and section are required' }, 400);
                }

                const otp = Math.floor(100000 + Math.random() * 900000).toString();
                const strictDuration = 10;
                const expiresAt = new Date(Date.now() + strictDuration * 1000);
                const className = `${year} ${department}`.trim();

                // Update the LATEST session for this class/course that was active recently
                const { rows: updatedSession } = await pool.query(
                    `UPDATE sessions 
                     SET otp = $1, expires_at = $2, status = 'active'
                     WHERE session_id = (
                        SELECT session_id FROM sessions 
                        WHERE UPPER(course_id) = UPPER($3) 
                        AND UPPER(class_name) = UPPER($4)
                        AND UPPER(section) = UPPER($5)
                        ORDER BY created_at DESC LIMIT 1
                     )
                     RETURNING *`,
                    [otp, expiresAt, courseId, className, section]
                );

                if (updatedSession.length === 0) {
                    await pool.query(
                        'INSERT INTO sessions (faculty_id, course_id, class_name, section, otp, expires_at) VALUES ($1, $2, $3, $4, $5, $6)',
                        [facultyId || 'FAC001', courseId, className, section, otp, expiresAt]
                    );
                }

                console.log(`[RESTART] Restarted OTP for ${className} - ${section}`);
                return sendJSON({ success: true, otp, duration: strictDuration, expiresAt: expiresAt.toISOString() });

            } catch (e) {
                console.error('[FACULTY RESTART] Error:', e.message);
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
                            // Use mapping table if available for fallback
                            const mappedCode = (NAME_TO_CODES[key] || [])[0];
                            subjectMap.set(key, {
                                course_id: mappedCode || subj,
                                course_name: subj
                            });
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
        // FACULTY DOWNLOAD REPORT - INLINE HANDLER
        // ============================================================================
        if (path === '/faculty/download-report' && req.method === 'GET') {
            try {
                const { year, department, section, courseId, type } = params;

                if (!year || !department || !section) {
                    res.setHeader('Content-Type', 'text/plain');
                    res.statusCode = 400;
                    return res.end('Missing required fields: year, department, section');
                }

                // Fetch students
                const { rows: students } = await pool.query(
                    `SELECT student_id, first_name, last_name 
                     FROM students 
                     WHERE TRIM(UPPER(year)) = TRIM(UPPER($1)) 
                       AND TRIM(UPPER(department)) = TRIM(UPPER($2)) 
                       AND TRIM(UPPER(section)) = TRIM(UPPER($3))
                     ORDER BY student_id`,
                    [year, department, section]
                );

                if (students.length === 0) {
                    res.setHeader('Content-Type', 'text/plain');
                    res.statusCode = 404;
                    return res.end('No students found for this class.');
                }

                let csvContent = '';
                const filename = `${department}-${year}-${section}-${type}-${Date.now()}.csv`;

                if (type === 'hourly' && courseId) {
                    // --- HOURLY ATTENDANCE REPORT ---
                    // Get all sessions for this course
                    const { rows: sessions } = await pool.query(
                        `SELECT session_id, created_at, course_id 
                         FROM sessions 
                         WHERE UPPER(course_id) = UPPER($1)
                         ORDER BY created_at`,
                        [courseId]
                    );

                    // Get all attendance records for these sessions
                    const sessionIds = sessions.map(s => s.session_id);
                    let records = [];
                    if (sessionIds.length > 0) {
                        const { rows: recordRows } = await pool.query(
                            `SELECT session_id, student_id, status 
                             FROM attendance_records 
                             WHERE session_id = ANY($1::int[])`,
                            [sessionIds]
                        );
                        records = recordRows;
                    }

                    // Header: Roll No, Name, Session 1, Session 2...
                    let header = ['Roll No', 'Name'];
                    sessions.forEach((s, idx) => {
                        const d = new Date(s.created_at).toLocaleDateString();
                        const t = new Date(s.created_at).toLocaleTimeString();
                        header.push(`Session ${idx + 1} (${d} ${t})`);
                    });
                    csvContent += header.join(',') + '\n';

                    // Rows
                    students.forEach(student => {
                        let row = [student.student_id, `${student.first_name} ${student.last_name}`];
                        sessions.forEach(session => {
                            const record = records.find(r => r.session_id === session.session_id && r.student_id === student.student_id);
                            const status = record ? (record.status === 'present' ? 'P' : 'A') : 'A';
                            row.push(status);
                        });
                        csvContent += row.join(',') + '\n';
                    });

                } else {
                    // --- OVERALL ATTENDANCE REPORT ---
                    let statsMap = {};
                    const studentIds = students.map(s => s.student_id);

                    if (courseId) {
                        // RECALCULATE for consistency with Dashboards
                        const { rows: calculated } = await pool.query(
                            `SELECT 
                                s.student_id,
                                -- TOTAL sessions (section-only match; class_name is NULL in historical sessions)
                                (SELECT COUNT(*)::int FROM sessions sess 
                                 WHERE (
                                    TRIM(UPPER(sess.course_id)) = TRIM(UPPER($1))
                                    OR TRIM(UPPER(sess.course_id)) IN (
                                        SELECT TRIM(UPPER(c2.course_id)) FROM courses c1 
                                        JOIN courses c2 ON UPPER(c1.course_name) = UPPER(c2.course_name)
                                        WHERE UPPER(c1.course_id) = UPPER($1) OR UPPER(c1.course_name) = UPPER($1)
                                    )
                                 )
                                 AND (
                                     TRIM(UPPER(sess.section)) = TRIM(UPPER(s.section)) 
                                     OR sess.section ILIKE '%' || s.section || '%' 
                                     OR s.section ILIKE '%' || sess.section || '%'
                                 )
                                ) as total_sessions,
                                -- ATTENDED records (section-only match)
                                (SELECT COUNT(*)::int FROM attendance_records ar
                                 JOIN sessions sess ON ar.session_id = sess.session_id
                                 WHERE ar.student_id = s.student_id
                                   AND (
                                      TRIM(UPPER(sess.course_id)) = TRIM(UPPER($1))
                                      OR TRIM(UPPER(sess.course_id)) IN (
                                          SELECT TRIM(UPPER(c2.course_id)) FROM courses c1 
                                          JOIN courses c2 ON UPPER(c1.course_name) = UPPER(c2.course_name)
                                          WHERE UPPER(c1.course_id) = UPPER($1) OR UPPER(c1.course_name) = UPPER($1)
                                      )
                                   )
                                   AND (
                                       TRIM(UPPER(sess.section)) = TRIM(UPPER(s.section)) 
                                       OR sess.section ILIKE '%' || s.section || '%' 
                                       OR s.section ILIKE '%' || sess.section || '%'
                                   )
                                ) as attended_sessions
                             FROM students s
                             WHERE s.student_id = ANY($2)`,
                            [courseId, studentIds]
                        );
                        calculated.forEach(e => {
                            const total = e.total_sessions || 0;
                            const attended = e.attended_sessions || 0;
                            const pct = total > 0 ? ((attended / total) * 100).toFixed(2) : 0;
                            statsMap[e.student_id] = { ...e, attendance_percentage: pct };
                        });
                    } else {
                        // Overall across all courses
                        if (studentIds.length > 0) {
                            const { rows: aggregates } = await pool.query(
                                `SELECT 
                                    se.student_id, 
                                    SUM((
                                        SELECT COUNT(*)::int FROM sessions sess
                                        JOIN students stu ON stu.student_id = se.student_id
                                        WHERE TRIM(UPPER(sess.course_id)) = TRIM(UPPER(se.course_id))
                                          AND TRIM(UPPER(sess.section)) = TRIM(UPPER(stu.section))
                                    )) as tot,
                                    SUM((
                                        SELECT COUNT(*)::int FROM attendance_records ar
                                        JOIN sessions sess ON ar.session_id = sess.session_id
                                        JOIN students stu ON stu.student_id = ar.student_id
                                        WHERE ar.student_id = se.student_id
                                          AND TRIM(UPPER(sess.course_id)) = TRIM(UPPER(se.course_id))
                                          AND TRIM(UPPER(sess.section)) = TRIM(UPPER(stu.section))
                                          AND (ar.status = 'present' OR ar.status IS NULL)
                                    )) as att
                                 FROM student_enrollment se
                                 WHERE se.student_id = ANY($1)
                                 GROUP BY se.student_id`,
                                [studentIds]
                            );
                            aggregates.forEach(row => {
                                const total = parseInt(row.tot || 0);
                                const attend = parseInt(row.att || 0);
                                const pct = total > 0 ? ((attend / total) * 100).toFixed(2) : 0;
                                statsMap[row.student_id] = {
                                    total_sessions: total,
                                    attended_sessions: attend,
                                    attendance_percentage: pct
                                };
                            });
                        }
                    }

                    // CSV Header
                    csvContent = 'Roll No,Name,Attended,Total,Percentage\n';

                    // Rows
                    students.forEach(student => {
                        const stats = statsMap[student.student_id] || { attended_sessions: 0, total_sessions: 0, attendance_percentage: 0 };
                        const row = [
                            student.student_id,
                            `${student.first_name} ${student.last_name}`,
                            stats.attended_sessions || 0,
                            stats.total_sessions || 0,
                            stats.attendance_percentage || 0
                        ];
                        csvContent += row.join(',') + '\n';
                    });
                }

                // Send CSV
                res.setHeader('Content-Type', 'text/csv');
                res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
                res.statusCode = 200;
                return res.end(csvContent);

            } catch (e) {
                console.error('[FACULTY DOWNLOAD] Error:', e.message);
                res.setHeader('Content-Type', 'text/plain');
                res.statusCode = 500;
                return res.end('Error generating report: ' + e.message);
            }
        }

        // ============================================================================
        // FACULTY CLASS DATA - INLINE HANDLER
        // ============================================================================
        // ============================================================================
        // FACULTY CLASS DATA - INLINE HANDLER
        // ============================================================================
        const pathLower = path.toLowerCase();
        if (pathLower.includes('/faculty/class-data') && (req.method === 'GET' || req.method === 'HEAD')) {
            console.log(`[CLASS-DATA] Entering handler. Path: ${path}, Params: ${JSON.stringify(params)}`);
            try {
                const { department, year, section, courseId } = params;

                if (!year || !section) {
                    console.log(`[CLASS-DATA] Missing required fields: year=${year}, section=${section}`);
                    return sendJSON({ success: false, error: 'Year and Section are required' }, 400);
                }

                // Normalization
                const dept = (department && department.trim() !== '' ? department.trim() : 'CSE').toUpperCase();
                const DEPT_MAP = {
                    'IT': 'INFORMATION TECHNOLOGY',
                    'CSE': 'COMPUTER SCIENCE',
                    'ECE': 'ELECTRONICS',
                    'MECH': 'MECHANICAL',
                    'CIVIL': 'CIVIL'
                };
                const deptFull = DEPT_MAP[dept] || dept;

                // Robust Year Matching (Handle both Roman and Arabic)
                const yearVal = (year || '').toString().trim().toUpperCase();
                const romanMap = { '1': 'I', '2': 'II', '3': 'III', '4': 'IV' };
                const arabicMap = { 'I': '1', 'II': '2', 'III': '3', 'IV': '4' };
                const yearRoman = romanMap[yearVal] || yearVal;
                const yearArabic = arabicMap[yearVal] || yearVal;

                // Section Normalization
                const sectionRaw = (section || '').toString().trim().toUpperCase();
                const sectionChar = sectionRaw.length > 1
                    ? (sectionRaw.match(/[A-Z]$/) || [])[0] || sectionRaw
                    : sectionRaw;

                console.log(`[CLASS-DATA-DEBUG] Params: ${dept}, Year: ${yearVal}, Section: ${sectionChar}`);

                let realCourseIds = [];
                if (courseId) {
                    const cidUpper = courseId.toUpperCase().trim();
                    const mapped = NAME_TO_CODES[cidUpper] || [];
                    realCourseIds = [...new Set([cidUpper, ...mapped])];
                }

                let rows = [];
                if (courseId) {
                    // Filter for specific course
                    // Fallback logic: Include student if their Year matches OR if they are actually enrolled in this course for this section/dept
                    // Indices: $1:dept, $2:sectionChar, $3:realCourseIds, $4:yearRoman, $5:yearArabic, $6:yearVal, $7:deptFull
                    const query = `
                        WITH active_sess AS (
                            SELECT session_id FROM sessions 
                            WHERE status = 'active'
                            AND TRIM(UPPER(course_id)) = ANY($3)
                            AND (TRIM(UPPER(section)) = $2 OR section ILIKE '%' || $2 || '%' OR $2 ILIKE '%' || section || '%' OR section IS NULL)
                            ORDER BY created_at DESC LIMIT 1
                        )
                        SELECT
                            s.student_id AS "rollNo",
                            CONCAT(s.first_name, ' ', s.last_name) AS name,
                            COALESCE(MAX(se.total_sessions), 0) AS total,
                            COALESCE(MAX(se.attended_sessions), 0) AS attended,
                            CASE WHEN ash.student_id IS NOT NULL 
                                 AND EXTRACT(EPOCH FROM (CURRENT_TIMESTAMP - ash.last_heartbeat)) <= 20
                                 THEN true ELSE false END AS "isOnline",
                            COALESCE(ash.proximity, 'Unknown') AS proximity,
                            EXISTS(
                                SELECT 1 FROM attendance_records ar2
                                WHERE ar2.student_id = s.student_id 
                                AND ar2.session_id = (SELECT session_id FROM active_sess)
                            ) AS "justCheckedIn"
                        FROM students s
                        LEFT JOIN active_sessions ash ON UPPER(s.student_id) = UPPER(ash.student_id)
                        LEFT JOIN student_enrollment se ON s.student_id = se.student_id 
                            AND TRIM(UPPER(se.course_id)) = ANY($3)
                        WHERE (
                          (TRIM(UPPER(s.year)) = $4 OR TRIM(UPPER(s.year)) = $5 OR s.year = $6 OR s.year ILIKE $4 || '%' OR s.year ILIKE $5 || '%')
                          OR EXISTS(SELECT 1 FROM student_enrollment se_fb WHERE se_fb.student_id = s.student_id AND TRIM(UPPER(se_fb.course_id)) = ANY($3))
                        )
                        AND (TRIM(UPPER(s.department)) = $1 OR s.department ILIKE '%' || $1 || '%' OR s.department ILIKE '%' || $7 || '%' OR $7 ILIKE '%' || s.department || '%')
                        AND (TRIM(UPPER(s.section)) = $2 OR s.section ILIKE '%' || $2 || '%' OR $2 ILIKE '%' || s.section || '%')
                        GROUP BY s.student_id, s.first_name, s.last_name, ash.student_id, ash.proximity, ash.last_heartbeat
                        ORDER BY s.student_id ASC`;

                    const resQuery = await pool.query(query, [dept, sectionChar, realCourseIds, yearRoman, yearArabic, yearVal, deptFull]);
                    rows = resQuery.rows || [];
                } else {
                    // No courseId - return overview
                    // Indices: $1:dept, $2:sectionChar, $3:yearRoman, $4:yearArabic, $5:yearVal, $6:deptFull
                    const query = `
                        SELECT 
                            s.student_id AS "rollNo",
                            CONCAT(s.first_name, ' ', s.last_name) AS name,
                            COUNT(DISTINCT se.course_id) AS courseCount,
                            COALESCE(AVG(se.attendance_percentage), 0) AS avgPercentage,
                            CASE WHEN ash.student_id IS NOT NULL 
                                 AND EXTRACT(EPOCH FROM (CURRENT_TIMESTAMP - ash.last_heartbeat)) <= 20
                                 THEN true ELSE false END AS "isOnline",
                            COALESCE(ash.proximity, 'Unknown') AS proximity,
                            false AS "justCheckedIn"
                        FROM students s
                        LEFT JOIN student_enrollment se ON s.student_id = se.student_id
                        LEFT JOIN active_sessions ash ON UPPER(s.student_id) = UPPER(ash.student_id)
                        WHERE (TRIM(UPPER(s.year)) = $3 OR TRIM(UPPER(s.year)) = $4 OR s.year = $5 OR s.year ILIKE $3 || '%' OR s.year ILIKE $4 || '%')
                          AND (TRIM(UPPER(s.department)) = $1 OR s.department ILIKE '%' || $1 || '%' OR s.department ILIKE '%' || $6 || '%' OR $6 ILIKE '%' || s.department || '%')
                          AND (TRIM(UPPER(s.section)) = $2 OR s.section ILIKE '%' || $2 || '%' OR $2 ILIKE '%' || s.section || '%')
                        GROUP BY s.student_id, s.first_name, s.last_name, ash.student_id, ash.proximity, ash.last_heartbeat
                        ORDER BY s.student_id ASC`;

                    const resQuery = await pool.query(query, [dept, sectionChar, yearRoman, yearArabic, yearVal, deptFull]);
                    rows = resQuery.rows || [];
                }

                console.log(`[CLASS-DATA] Found ${rows.length} students for ${dept} ${yearVal} ${sectionChar}`);

                return sendJSON({
                    success: true,
                    version: 'V4-' + Date.now(),
                    students: rows,
                    debug: {
                        params: { dept, yearVal, sectionChar, courseId },
                        matchingYears: [yearVal, yearRoman, yearArabic]
                    }
                });
            } catch (e) {
                console.error('[FACULTY CLASS DATA] Error:', e.message);
                return sendJSON({ success: false, error: e.message }, 500);
            }
        }
        // ============================================================================
        if (path.startsWith('/faculty/')) {
            try {
                const facultyModule = await import('../lib_routers/faculty-router.js');
                const facultyHandler = facultyModule.default || facultyModule;

                if (typeof facultyHandler === 'function') {
                    return facultyHandler(req, res);
                } else if (facultyHandler && typeof facultyHandler.handleClassData === 'function') {
                    // Fallback for object with methods
                    console.log('[FACULTY] Using handleClassData method fallback');
                    return facultyHandler.handleClassData(req, res);
                }

                throw new Error('Faculty handler is not a function');
            } catch (e) {
                console.error('[FACULTY] Router error:', e.message);
                return sendJSON({ success: false, error: 'Faculty router error: ' + e.message }, 500);
            }
        }

        // ============================================================================
        // FACULTY: PROXY ALERTS — list students flagged for same-device attendance
        // ============================================================================
        if (path === '/faculty/proxy-alerts' && req.method === 'GET') {
            try {
                const { sessionId, courseId, section } = params;
                let query, queryParams;

                if (sessionId) {
                    // Get proxy alerts for a specific session
                    query = `
                        SELECT ar.student_id, ar.session_id, ar.device_fingerprint,
                               ar.marked_at, ar.proxy_flagged,
                               CONCAT(s.first_name, ' ', s.last_name) AS student_name,
                               sess.course_id, sess.class_name, sess.section
                        FROM attendance_records ar
                        JOIN students s ON ar.student_id = s.student_id
                        JOIN sessions sess ON ar.session_id = sess.session_id
                        WHERE ar.session_id = $1::INTEGER AND ar.proxy_flagged = true
                        ORDER BY ar.device_fingerprint, ar.marked_at
                    `;
                    queryParams = [sessionId];
                } else if (courseId && section) {
                    // Get all proxy alerts for course+section (all sessions)
                    query = `
                        SELECT ar.student_id, ar.session_id, ar.device_fingerprint,
                               ar.marked_at, ar.proxy_flagged,
                               CONCAT(s.first_name, ' ', s.last_name) AS student_name,
                               sess.course_id, sess.class_name, sess.section
                        FROM attendance_records ar
                        JOIN students s ON ar.student_id = s.student_id
                        JOIN sessions sess ON ar.session_id = sess.session_id
                        WHERE ar.proxy_flagged = true
                          AND TRIM(UPPER(sess.course_id)) = TRIM(UPPER($1))
                          AND TRIM(UPPER(sess.section)) = TRIM(UPPER($2))
                        ORDER BY ar.session_id DESC, ar.device_fingerprint
                    `;
                    queryParams = [courseId, section];
                } else {
                    // Get ALL recent proxy alerts (last 7 days)
                    query = `
                        SELECT ar.student_id, ar.session_id, ar.device_fingerprint,
                               ar.marked_at, ar.proxy_flagged,
                               CONCAT(s.first_name, ' ', s.last_name) AS student_name,
                               sess.course_id, sess.class_name, sess.section
                        FROM attendance_records ar
                        JOIN students s ON ar.student_id = s.student_id
                        JOIN sessions sess ON ar.session_id = sess.session_id
                        WHERE ar.proxy_flagged = true
                          AND ar.marked_at > NOW() - INTERVAL '7 days'
                        ORDER BY ar.marked_at DESC
                        LIMIT 200
                    `;
                    queryParams = [];
                }

                // Ensure columns exist before querying
                await pool.query(`ALTER TABLE attendance_records ADD COLUMN IF NOT EXISTS device_fingerprint TEXT DEFAULT NULL`).catch(() => { });
                await pool.query(`ALTER TABLE attendance_records ADD COLUMN IF NOT EXISTS proxy_flagged BOOLEAN DEFAULT false`).catch(() => { });

                const { rows } = await pool.query(query, queryParams);

                // Group by fingerprint to show pairs
                const groups = {};
                rows.forEach(r => {
                    const key = `${r.session_id}_${r.device_fingerprint || 'unknown'}`;
                    if (!groups[key]) groups[key] = { sessionId: r.session_id, courseId: r.course_id, section: r.section, fingerprint: r.device_fingerprint, students: [] };
                    groups[key].students.push({ studentId: r.student_id, name: r.student_name, markedAt: r.marked_at });
                });

                return sendJSON({ success: true, alerts: Object.values(groups), totalFlagged: rows.length });
            } catch (e) {
                // Table may not have these columns yet
                return sendJSON({ success: true, alerts: [], totalFlagged: 0, note: 'No proxy data yet: ' + e.message });
            }
        }

        // ============================================================================
        // ATTENDANCE: MARK ATTENDANCE (Inline for reliability)
        // ============================================================================
        if (path === '/attendance/mark' && req.method === 'POST') {
            try {
                const { studentId, sessionId, otp, deviceFingerprint } = req.body;
                if (!studentId || !sessionId) {
                    return sendJSON({ success: false, error: 'studentId and sessionId required' }, 400);
                }

                // Ensure sessionId is an integer
                const sessionIdInt = parseInt(sessionId, 10);
                const studentIdStr = String(studentId).trim();

                console.log(`[ATTENDANCE-MARK] Request: Student=${studentIdStr}, Session=${sessionIdInt}, OTP=${otp}`);

                // 1. Validate Session
                const { rows: sessionRows } = await pool.query(
                    "SELECT * FROM sessions WHERE session_id = $1::INTEGER AND (status = 'active' OR expires_at > CURRENT_TIMESTAMP)",
                    [sessionIdInt]
                );

                if (sessionRows.length === 0) {
                    console.error(`[ATTENDANCE-MARK] FAILED: No active session ${sessionIdInt}`);
                    return sendJSON({ success: false, error: 'No active session found' }, 404);
                }

                const session = sessionRows[0];

                // 2. Validate OTP
                if (otp && session.otp !== otp) {
                    console.error(`[ATTENDANCE-MARK] FAILED: Invalid OTP ${otp} for session ${sessionIdInt}`);
                    return sendJSON({ success: false, error: 'Invalid OTP' }, 400);
                }

                // 3. Ensure Records Table Exists (with device_fingerprint + proxy_flagged columns)
                await pool.query(`CREATE TABLE IF NOT EXISTS attendance_records (
                    id SERIAL PRIMARY KEY, student_id VARCHAR(50) NOT NULL,
                    session_id INTEGER NOT NULL, course_id VARCHAR(50),
                    status VARCHAR(20) DEFAULT 'present', marked_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    device_fingerprint TEXT DEFAULT NULL,
                    proxy_flagged BOOLEAN DEFAULT false,
                    UNIQUE(student_id, session_id)
                )`);
                // Add columns if table already exists without them
                await pool.query(`ALTER TABLE attendance_records ADD COLUMN IF NOT EXISTS device_fingerprint TEXT DEFAULT NULL`).catch(() => { });
                await pool.query(`ALTER TABLE attendance_records ADD COLUMN IF NOT EXISTS proxy_flagged BOOLEAN DEFAULT false`).catch(() => { });

                // 4. Record Attendance
                try {
                    // Check if already marked first to prevent double-incrementing
                    const { rows: existing } = await pool.query(
                        "SELECT 1 FROM attendance_records WHERE student_id = $1::TEXT AND session_id = $2::INTEGER",
                        [studentIdStr, sessionIdInt]
                    );

                    if (existing.length > 0) {
                        return sendJSON({ success: true, message: 'Already marked present' });
                    }

                    const fp = deviceFingerprint || null;
                    await pool.query(
                        "INSERT INTO attendance_records (student_id, session_id, course_id, status, device_fingerprint) VALUES ($1::TEXT, $2::INTEGER, $3::TEXT, 'present', $4) ON CONFLICT (student_id, session_id) DO NOTHING",
                        [studentIdStr, sessionIdInt, session.course_id, fp]
                    );

                    // ── PROXY DETECTION ──────────────────────────────────────────────────
                    // If same device fingerprint was used by another student in this session
                    // → flag both students as proxy and return warning.
                    let proxyAlert = null;
                    if (fp) {
                        try {
                            // Find other students who used the SAME fingerprint in this session
                            const { rows: sameDeviceRows } = await pool.query(
                                `SELECT student_id FROM attendance_records
                                 WHERE session_id = $1::INTEGER
                                   AND device_fingerprint = $2
                                   AND student_id <> $3::TEXT`,
                                [sessionIdInt, fp, studentIdStr]
                            );

                            if (sameDeviceRows.length > 0) {
                                const otherStudents = sameDeviceRows.map(r => r.student_id);
                                console.warn(`[PROXY] ⚠️  Device fingerprint ${fp.substring(0, 12)}... used by multiple students in session ${sessionIdInt}: ${studentIdStr} AND ${otherStudents.join(', ')}`);

                                // Flag current student
                                await pool.query(
                                    `UPDATE attendance_records SET proxy_flagged = true
                                     WHERE session_id = $1::INTEGER AND student_id = $2::TEXT`,
                                    [sessionIdInt, studentIdStr]
                                );
                                // Flag the other students too
                                await pool.query(
                                    `UPDATE attendance_records SET proxy_flagged = true
                                     WHERE session_id = $1::INTEGER AND student_id = ANY($2::text[])`,
                                    [sessionIdInt, otherStudents]
                                );

                                proxyAlert = {
                                    flagged: true,
                                    message: '⚠️ PROXY DETECTED: Same device used by multiple students!',
                                    sharedWith: otherStudents
                                };
                            }
                        } catch (proxyErr) {
                            console.error('[PROXY] Detection error (non-fatal):', proxyErr.message);
                        }
                    }

                    // 5. Fetch student details for semester calculation
                    const { rows: stRows } = await pool.query("SELECT year, section FROM students WHERE student_id = $1::TEXT", [studentIdStr]);
                    let semesterNum = 1;
                    let studentSection = '';
                    if (stRows.length > 0) {
                        const y = stRows[0].year.toString().toUpperCase();
                        semesterNum = y.includes('IV') ? 7 : y.includes('III') ? 5 : y.includes('II') ? 3 : 1;
                        studentSection = stRows[0].section || '';
                    }

                    // 6. Get actual session count for this course/section (same source as OTP generation)
                    // Also resolve course name for bidirectional matching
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

                    const { rows: countRows } = await pool.query(
                        `SELECT COUNT(*) as cnt FROM sessions
                         WHERE (TRIM(UPPER(course_id)) = TRIM(UPPER($1))
                                OR TRIM(UPPER(course_id)) = TRIM(UPPER($3))
                                OR TRIM(UPPER(course_id)) = TRIM(UPPER($4)))
                           AND TRIM(UPPER(section)) = TRIM(UPPER($2))`,
                        [session.course_id, studentSection || session.section, courseName, actualCourseId]
                    );
                    const actualSessionCount = parseInt(countRows[0]?.cnt || 1, 10);

                    // 7. Update Enrollment Stats with bidirectional course matching
                    // Ensure enrollment exists with correct total_sessions
                    await pool.query(
                        `INSERT INTO student_enrollment (student_id, course_id, total_sessions, attended_sessions, attendance_percentage, enrollment_date, semester, academic_year)
                         SELECT $1::TEXT, $2::TEXT, $5::INTEGER, 0, 0, NOW(), $3::INTEGER, '2025-2026'
                         FROM students WHERE student_id = $4::TEXT
                         ON CONFLICT (student_id, course_id, semester) DO NOTHING`,
                        [studentIdStr, session.course_id, semesterNum, studentIdStr, actualSessionCount]
                    );

                    // Increment attended sessions - match ANY of: course_id, course_name, or resolved IDs
                    const updateResult = await pool.query(
                        `UPDATE student_enrollment 
                         SET attended_sessions = attended_sessions + 1,
                             attendance_percentage = ((attended_sessions + 1)::numeric / NULLIF(total_sessions, 0)) * 100
                         WHERE student_id = $1::TEXT 
                           AND (TRIM(UPPER(course_id)) = TRIM(UPPER($2::TEXT))
                                OR TRIM(UPPER(course_id)) = TRIM(UPPER($3::TEXT))
                                OR TRIM(UPPER(course_id)) = TRIM(UPPER($4::TEXT)))`,
                        [studentIdStr, session.course_id, courseName, actualCourseId]
                    );

                    console.log(`[ATTENDANCE-MARK] SUCCESS: Marked for ${studentIdStr}, course=${session.course_id}/${courseName}, updated ${updateResult.rowCount} rows`);
                    if (proxyAlert) {
                        return sendJSON({
                            success: true,
                            message: 'Attendance marked successfully',
                            proxyAlert
                        });
                    }
                    return sendJSON({ success: true, message: 'Attendance marked successfully' });

                } catch (dbErr) {
                    console.error('[ATTENDANCE-MARK] DB Execution Error:', dbErr.message);
                    return sendJSON({ success: false, error: 'Database Error: ' + dbErr.message }, 500);
                }
            } catch (err) {
                console.error('[ATTENDANCE-MARK] System Error:', err.message);
                return sendJSON({ success: false, error: err.message }, 500);
            }
        }

        // ============================================================================
        // ATTENDANCE: MANUAL MARK (Faculty Override - Inline for reliability)
        // ============================================================================
        if (path === '/attendance/manual-mark' && req.method === 'POST') {
            try {
                const { studentId, otp, courseId, year, department, section } = req.body;
                if (!studentId) {
                    return sendJSON({ success: false, error: 'studentId required' }, 400);
                }

                let sessionId = null;

                // First try to find session by OTP
                if (otp) {
                    const sessionRes = await pool.query(
                        "SELECT session_id FROM sessions WHERE otp = $1",
                        [otp]
                    );
                    if (sessionRes.rows.length > 0) {
                        sessionId = sessionRes.rows[0].session_id;
                    }
                }

                // If no session found by OTP, find most recent session for this course/section
                if (!sessionId && courseId) {
                    const recentSession = await pool.query(
                        `SELECT session_id FROM sessions 
                         WHERE UPPER(course_id) = UPPER($1) 
                         AND TRIM(UPPER(section)) = TRIM(UPPER($2))
                         ORDER BY created_at DESC LIMIT 1`,
                        [courseId, section]
                    );
                    if (recentSession.rows.length > 0) {
                        sessionId = recentSession.rows[0].session_id;
                    }
                }

                if (!sessionId) {
                    return sendJSON({ success: false, error: 'No active session found. Please start a session first.' }, 404);
                }

                console.log(`[MANUAL-MARK] Faculty marking ${studentId} in session ${sessionId}`);

                // Get session details
                const sessionResult = await pool.query(
                    'SELECT session_id, course_id, class_name, section FROM sessions WHERE session_id = $1',
                    [sessionId]
                );

                if (sessionResult.rows.length === 0) {
                    return sendJSON({ success: false, error: 'Session not found' }, 404);
                }

                const session = sessionResult.rows[0];
                const studentIdStr = String(studentId);
                const sessionIdInt = parseInt(sessionId, 10);

                // Check if already marked
                const existingRecord = await pool.query(
                    'SELECT id FROM attendance_records WHERE student_id = $1::TEXT AND session_id = $2::INTEGER',
                    [studentIdStr, sessionIdInt]
                );

                if (existingRecord.rows.length > 0) {
                    return sendJSON({ success: true, message: 'Already marked present' });
                }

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

                // Get actual session count for this course/section
                const { rows: countRows } = await pool.query(
                    `SELECT COUNT(*) as cnt FROM sessions
                     WHERE (TRIM(UPPER(course_id)) = TRIM(UPPER($1))
                            OR TRIM(UPPER(course_id)) = TRIM(UPPER($3))
                            OR TRIM(UPPER(course_id)) = TRIM(UPPER($4)))
                       AND TRIM(UPPER(section)) = TRIM(UPPER($2))`,
                    [session.course_id, session.section, courseName, actualCourseId]
                );
                const actualSessionCount = parseInt(countRows[0]?.cnt || 1, 10);

                // Auto-enroll if needed and update counters
                const semesterNum = 1;
                await pool.query(
                    `INSERT INTO student_enrollment (student_id, course_id, total_sessions, attended_sessions, attendance_percentage, enrollment_date, semester, academic_year)
                     SELECT $1::TEXT, $2::TEXT, $5::INTEGER, 0, 0, NOW(), $3::INTEGER, '2025-2026'
                     FROM students WHERE student_id = $4::TEXT
                     ON CONFLICT (student_id, course_id, semester) DO NOTHING`,
                    [studentIdStr, session.course_id, semesterNum, studentIdStr, actualSessionCount]
                );

                // Increment attended sessions - match ANY of: course_id, course_name, or resolved IDs
                const updateResult = await pool.query(
                    `UPDATE student_enrollment 
                     SET attended_sessions = attended_sessions + 1,
                         attendance_percentage = (attended_sessions + 1)::numeric / NULLIF(total_sessions, 0) * 100
                     WHERE student_id = $1::TEXT 
                       AND (TRIM(UPPER(course_id)) = TRIM(UPPER($2::TEXT))
                            OR TRIM(UPPER(course_id)) = TRIM(UPPER($3::TEXT))
                            OR TRIM(UPPER(course_id)) = TRIM(UPPER($4::TEXT)))`,
                    [studentIdStr, session.course_id, courseName, actualCourseId]
                );

                console.log(`[MANUAL-MARK] SUCCESS: Marked ${studentIdStr}, course=${session.course_id}/${courseName}, updated ${updateResult.rowCount} rows`);
                return sendJSON({ success: true, message: 'Attendance marked manually' });

            } catch (err) {
                console.error('[MANUAL-MARK] Error:', err.message);
                return sendJSON({ success: false, error: err.message }, 500);
            }
        }

        // ============================================================================
        // ATTENDANCE: MANUAL UNMARK (Remove single student's attendance)
        // ============================================================================
        if (path === '/attendance/manual-unmark' && req.method === 'POST') {
            try {
                const { studentId, otp, courseId, year, department, section } = req.body;
                if (!studentId) {
                    return sendJSON({ success: false, error: 'studentId required' }, 400);
                }

                let sessionId = null;

                // Find session by OTP
                if (otp) {
                    const sessionRes = await pool.query(
                        "SELECT session_id FROM sessions WHERE otp = $1",
                        [otp]
                    );
                    if (sessionRes.rows.length > 0) {
                        sessionId = sessionRes.rows[0].session_id;
                    }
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
                    if (recentSession.rows.length > 0) {
                        sessionId = recentSession.rows[0].session_id;
                    }
                }

                if (!sessionId) {
                    return sendJSON({ success: false, error: 'No active session found. Please start a session first.' }, 404);
                }

                const studentIdStr = String(studentId);
                const sessionIdInt = parseInt(sessionId, 10);

                console.log(`[MANUAL-UNMARK] Removing attendance for ${studentIdStr} in session ${sessionIdInt}`);

                // Remove attendance record
                const del = await pool.query(
                    'DELETE FROM attendance_records WHERE student_id = $1::TEXT AND session_id = $2::INTEGER',
                    [studentIdStr, sessionIdInt]
                );

                // Decrement attended_sessions if deleted - with bidirectional course matching
                if (del.rowCount > 0) {
                    // Resolve course name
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
                    console.log(`[MANUAL-UNMARK] SUCCESS: Removed attendance for ${studentIdStr}`);
                } else {
                    console.log(`[MANUAL-UNMARK] No attendance record found for ${studentIdStr} in session ${sessionIdInt}`);
                }

                return sendJSON({ success: true, message: 'Attendance unmarked manually' });

            } catch (err) {
                console.error('[MANUAL-UNMARK] Error:', err.message);
                return sendJSON({ success: false, error: err.message }, 500);
            }
        }

        // ============================================================================
        // ATTENDANCE: MANUAL UNMARK ALL (Remove all students' attendance for session)
        // ============================================================================
        if (path === '/attendance/manual-unmark-all' && req.method === 'POST') {
            try {
                const { otp, courseId, year, department, section } = req.body;

                let sessionId = null;

                // Find session by OTP
                if (otp) {
                    const sessionRes = await pool.query(
                        "SELECT session_id FROM sessions WHERE otp = $1",
                        [otp]
                    );
                    if (sessionRes.rows.length > 0) {
                        sessionId = sessionRes.rows[0].session_id;
                    }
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
                    if (recentSession.rows.length > 0) {
                        sessionId = recentSession.rows[0].session_id;
                    }
                }

                if (!sessionId) {
                    return sendJSON({ success: false, error: 'No active session found. Please start a session first.' }, 404);
                }

                const sessionIdInt = parseInt(sessionId, 10);

                console.log(`[MANUAL-UNMARK-ALL] Removing all attendance for session ${sessionIdInt}`);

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

                console.log(`[MANUAL-UNMARK-ALL] SUCCESS: Removed ${present.rows.length} attendance records`);
                return sendJSON({ success: true, message: `All attendance unmarked for session (${present.rows.length} students)` });

            } catch (err) {
                console.error('[MANUAL-UNMARK-ALL] Error:', err.message);
                return sendJSON({ success: false, error: err.message }, 500);
            }
        }
        // End of inline handlers

        // ============================================================================
        // 404 - NOT FOUND
        // ============================================================================
        return sendJSON({
            success: false,
            error: 'Endpoint not found: ' + path,
            debug: {
                method: req.method,
                path: path,
                prefix: prefix,
                url: req.url,
                params: params,
                bodyKeys: Object.keys(body)
            }
        }, 404);

    } catch (error) {
        console.error('[API] Error:', error);
        return sendJSON({ success: false, error: 'Server Error: ' + error.message }, 500);
    }
};
