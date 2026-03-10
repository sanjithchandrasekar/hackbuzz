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

// Mirror of the frontend CODE_TO_NAME mapping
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
// Reverse: display name → list of course_ids
const NAME_TO_CODES = {};
Object.entries(CODE_TO_NAME).forEach(([code, name]) => {
    const key = name.toUpperCase().trim();
    if (!NAME_TO_CODES[key]) NAME_TO_CODES[key] = [];
    NAME_TO_CODES[key].push(code);
});

function normalizeSection(section) {
    let norm = (section || '').toUpperCase();
    if (norm.length > 1 && norm.includes('-')) norm = norm.split('-').pop();
    else if (norm.length > 1) { const m = norm.match(/[A-Z]$/); if (m) norm = m[0]; }
    return norm;
}


function getSubPath(url) {
    const match = url.match(/\/api\/faculty\/(.+?)(\?|$)/);
    return match ? match[1].split('/') : [];
}

async function handleSubjects(req, res) {
    try {
        const { year, department, section } = req.query;

        if (!year || !department || !section) {
            return res.json({ success: true, subjects: [] });
        }

        const normSection = normalizeSection(section);
        const yearStr = (year || '').toString().toUpperCase();

        // Use a Map to deduplicate subjects by course_name (normalized) to align with USER perception
        const subjectMap = new Map();

        const addSubject = (id, name) => {
            if (!id && !name) return;
            const finalId = id || name;
            const finalName = name || id;

            // Deduplicate by NAME to avoid visual duplicates in the dropdown
            const key = finalName.toUpperCase().trim();
            const existing = subjectMap.get(key);

            if (!existing) {
                subjectMap.set(key, { course_id: finalId, course_name: finalName });
            } else {
                // If we have a collision, prefer the entry with a "real" ID (where ID != Name)
                // This upgrades a fallback entry (DBMS, DBMS) to a DB entry (CS123, DBMS)
                const isNewBetter = (finalId !== finalName) && (existing.course_id === existing.course_name);
                if (isNewBetter) {
                    subjectMap.set(key, { course_id: finalId, course_name: finalName });
                }
            }
        };

        // 1. Try DATABASE Enrollment for this specific section
        try {
            const { rows: enrollRows } = await pool.query(
                `SELECT DISTINCT c.course_id, c.course_name
                 FROM student_enrollment se
                 JOIN students s ON se.student_id = s.student_id
                 JOIN courses c ON se.course_id = c.course_id
                 WHERE (TRIM(UPPER(s.year)) = TRIM(UPPER($1)) OR s.year ILIKE $1)
                   AND (TRIM(UPPER(s.department)) = TRIM(UPPER($2)) OR s.department ILIKE $2)
                   AND (TRIM(UPPER(s.section)) = TRIM(UPPER($3)) OR s.section ILIKE '%' || $3 || '%' OR s.class_name ILIKE '%' || $3 || '%')`,
                [year, department, normSection]
            );
            enrollRows.forEach(r => addSubject(r.course_id, r.course_name));
        } catch (err) { console.error('Error fetching enrollment subjects:', err.message); }

        // 2. Try DATABASE Weekly Schedule
        try {
            const { rows: schRows } = await pool.query(
                `SELECT DISTINCT sws.course_id, sws.course_name
                 FROM student_weekly_schedule sws
                 JOIN students s ON sws.student_id = s.student_id
                 WHERE (TRIM(UPPER(s.year)) = TRIM(UPPER($1)) OR s.year ILIKE $1)
                   AND (TRIM(UPPER(s.department)) = TRIM(UPPER($2)) OR s.department ILIKE $2)
                   AND (TRIM(UPPER(s.section)) = TRIM(UPPER($3)) OR s.section ILIKE '%' || $3 || '%' OR s.class_name ILIKE '%' || $3 || '%')`,
                [year, department, normSection]
            );
            schRows.forEach(r => addSubject(r.course_id, r.course_name));
        } catch (err) { console.error('Error fetching schedule subjects:', err.message); }

        // 3. Try DATABASE: Get courses from ANY section of same year/department (Fallback for common subjects)
        try {
            const { rows: deptYearRows } = await pool.query(
                `SELECT DISTINCT c.course_id, c.course_name
                 FROM student_enrollment se
                 JOIN students s ON se.student_id = s.student_id
                 JOIN courses c ON se.course_id = c.course_id
                 WHERE (TRIM(UPPER(s.year)) = TRIM(UPPER($1)) OR s.year ILIKE $1)
                   AND (TRIM(UPPER(s.department)) = TRIM(UPPER($2)) OR s.department ILIKE $2)`,
                [year, department]
            );
            deptYearRows.forEach(r => addSubject(r.course_id, r.course_name));
        } catch (err) { console.error('Error fetching dept subjects:', err.message); }

        // 4. Try DATABASE Class Timetables (The new Master source)
        try {
            const { rows: ttRows } = await pool.query(
                `SELECT DISTINCT course_name FROM class_timetables 
                 WHERE (TRIM(UPPER(academic_year)) = TRIM(UPPER($1)) OR academic_year ILIKE $1)
                   AND (TRIM(UPPER(section)) = TRIM(UPPER($2)) OR section ILIKE $2)`,
                [yearStr, normSection]
            );

            if (ttRows.length > 0) {
                const uniqueNames = ttRows.map(r => r.course_name);

                // Dynamic resolution: Check if these names match any existing courses
                try {
                    const { rows: resolvedCourses } = await pool.query(
                        'SELECT course_id, course_name FROM courses WHERE UPPER(course_name) = ANY($1::text[]) OR UPPER(course_id) = ANY($1::text[])',
                        [uniqueNames.map(n => n.toUpperCase())]
                    );

                    const resolvedMap = new Map();
                    resolvedCourses.forEach(c => {
                        resolvedMap.set(c.course_name.toUpperCase(), c);
                        resolvedMap.set(c.course_id.toUpperCase(), c);
                    });

                    uniqueNames.forEach(name => {
                        const resolved = resolvedMap.get(name.toUpperCase());
                        if (resolved) {
                            addSubject(resolved.course_id, resolved.course_name);
                        } else {
                            addSubject(name, name);
                        }
                    });
                } catch (err) {
                    uniqueNames.forEach(name => addSubject(name, name));
                }
            }
        } catch (err) { console.error('Error fetching timetable subjects:', err.message); }

        const sortedSubjects = Array.from(subjectMap.values()).sort((a, b) =>
            a.course_name.localeCompare(b.course_name)
        );

        return res.json({ success: true, subjects: sortedSubjects });

    } catch (error) {
        console.error('Faculty subjects error:', error);
        res.status(500).json({ error: error.message });
    }
}

async function handleGenerateOtp(req, res) {
    try {
        const { facultyId, year, department, section } = req.body;
        const courseId = req.body.courseId ? req.body.courseId.trim().toUpperCase() : null;
        // Build class_name from available info so sessions are NOT stored with NULL class_name
        const className = [year, department, section].filter(Boolean).join(' ');

        if (!courseId || !year || !section) {
            return res.status(400).json({ success: false, error: 'courseId, year, and section are required' });
        }

        const otp = Math.floor(100000 + Math.random() * 900000).toString();
        const strictDuration = 10;
        const expiresAt = new Date(Date.now() + strictDuration * 1000);

        // Step 1: ENSURE COURSE EXISTS (this prevents FK constraint violation)
        try {
            const { rows: courseCheck } = await pool.query(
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
        } catch (courseErr) {
            console.error('[OTP] Course validation/creation failed:', courseErr.message);
            return res.status(400).json({ success: false, error: 'Failed to validate course' });
        }

        // Use RETURNING to get the new session_id for idempotency
        let newSessionId = null;
        try {
            const sessRes = await pool.query(
                'INSERT INTO sessions (faculty_id, course_id, class_name, section, otp, expires_at) VALUES ($1, $2, $3, $4, $5, $6) RETURNING session_id',
                [facultyId || 'FAC001', courseId, className, section, otp, expiresAt]
            );
            newSessionId = sessRes.rows[0]?.session_id;
            console.log(`[OTP] Created session ${newSessionId} for ${className} - ${section}`);
        } catch (sessErr) {
            console.error('[OTP] Session creation failed:', sessErr.message);
            return res.status(500).json({ success: false, error: 'Failed to start session' });
        }

        // Step 2: AUTO-ENROLL STUDENTS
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
            console.log('[OTP] Continuing despite enrollment error');
        }

        // Step 3: COUNT actual sessions and SET total_sessions (no increment - impossible to double)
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
                   AND TRIM(UPPER(s.year)) = TRIM(UPPER($3))
                   AND TRIM(UPPER(s.department)) = TRIM(UPPER($4))
                   AND TRIM(UPPER(s.section)) = TRIM(UPPER($5))`,
                [sessionCount, courseId, year, department, section]
            );
            console.log(`[OTP] SET total_sessions = ${sessionCount} for all students`);
        } catch (syncErr) {
            console.error('[OTP] Sync failed:', syncErr.message);
        }

        // Step 4: RETURN OTP (even if some steps failed, OTP is generated)
        res.json({ success: true, otp, duration: strictDuration, expiresAt: expiresAt.toISOString() });

    } catch (error) {
        console.error('Generate OTP error:', error);
        if (!res.headersSent) {
            res.status(500).json({ success: false, error: error.message });
        }
    }
}

async function handleClassData(req, res) {
    try {
        const { department, year, section, courseId } = req.query;

        if (!year || !section) {
            return res.status(400).json({ success: false, error: 'Year and Section are required' });
        }

        const dept = (department && department.trim() !== '' ? department.trim() : 'CSE').toUpperCase();
        const DEPT_MAP = {
            'IT': 'INFORMATION TECHNOLOGY',
            'CSE': 'COMPUTER SCIENCE',
            'ECE': 'ELECTRONICS',
            'MECH': 'MECHANICAL',
            'CIVIL': 'CIVIL'
        };
        const deptFull = DEPT_MAP[dept] || dept;

        // Robust Year Matching
        const yearVal = (year || '').toString().trim().toUpperCase();
        const romanMap = { '1': 'I', '2': 'II', '3': 'III', '4': 'IV' };
        const arabicMap = { 'I': '1', 'II': '2', 'III': '3', 'IV': '4' };
        const yearRoman = romanMap[yearVal] || yearVal;
        const yearArabic = arabicMap[yearVal] || yearVal;

        // Section Normalization
        const sectionStr = normalizeSection(section);

        console.log(`[CLASS-DATA] Query: year=${yearVal}, dept=${dept}, section=${sectionStr}`);

        // Ensure active_sessions table exists
        try {
            await pool.query(`CREATE TABLE IF NOT EXISTS active_sessions (
                student_id VARCHAR(50) PRIMARY KEY,
                proximity VARCHAR(50) DEFAULT 'Unknown',
                last_heartbeat TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )`);
        } catch (tableErr) { /* ignore */ }

        let query, params;

        if (courseId) {
            const cid_upper = courseId.toUpperCase().trim();
            const mappedCodes = NAME_TO_CODES[cid_upper] || [];
            let realCourseIds = [...new Set([cid_upper, ...mappedCodes])];

            try {
                const { rows: allEnrolled } = await pool.query(
                    `SELECT DISTINCT 
                        TRIM(UPPER(se.course_id)) as cid,
                        UPPER(COALESCE(c.course_name, se.course_id)) as cname
                     FROM student_enrollment se
                     JOIN students s ON se.student_id = s.student_id
                     LEFT JOIN courses c ON UPPER(c.course_id) = UPPER(se.course_id)
                     WHERE (TRIM(UPPER(s.year)) = $1 OR TRIM(UPPER(s.year)) = $4 OR s.year = $5 OR s.year ILIKE $1 || '%' OR s.year ILIKE $4 || '%')
                       AND (TRIM(UPPER(s.department)) = $2 OR s.department ILIKE '%' || $2 || '%' OR s.department ILIKE '%' || $6 || '%' OR $6 ILIKE '%' || s.department || '%')
                       AND (TRIM(UPPER(s.section)) = $3 OR s.section ILIKE '%' || $3 || '%')`,
                    [yearVal, dept, sectionStr, yearRoman, yearArabic, deptFull]
                );

                const additionalIds = allEnrolled
                    .filter(r => {
                        if (realCourseIds.includes(r.cid)) return false;
                        if (CODE_TO_NAME[r.cid] && CODE_TO_NAME[r.cid].toUpperCase() === cid_upper) return true;
                        if (r.cname && r.cname.includes(cid_upper)) return true;
                        return false;
                    })
                    .map(r => r.cid);

                realCourseIds = [...new Set([...realCourseIds, ...additionalIds])];
            } catch (e) {
                console.error('[CLASS-DATA] Course resolution failed:', e.message);
            }

            // Indices: $1:yearVal, $2:dept, $3:sectionStr, $4:realCourseIds, $5:yearRoman, $6:yearArabic, $7:deptFull
            query = `
                WITH active_sess AS (
                    SELECT session_id FROM sessions 
                    WHERE status = 'active'
                    AND TRIM(UPPER(course_id)) = ANY($4::text[])
                    AND (TRIM(UPPER(section)) = $3 OR section ILIKE '%' || $3 || '%' OR $3 ILIKE '%' || section || '%' OR section IS NULL)
                    ORDER BY created_at DESC LIMIT 1
                )
                SELECT 
                    s.student_id AS "rollNo",
                    CONCAT(s.first_name, ' ', s.last_name) AS name,
                    COALESCE(MAX(se.total_sessions), 0) AS total,
                    COALESCE(MAX(se.attended_sessions), 0) AS attended,
                    EXISTS(
                        SELECT 1 FROM attendance_records AR
                        WHERE AR.student_id = s.student_id 
                        AND AR.session_id = (SELECT session_id FROM active_sess)
                    ) as "justCheckedIn",
                    CASE WHEN ash.student_id IS NOT NULL 
                         AND EXTRACT(EPOCH FROM (CURRENT_TIMESTAMP - ash.last_heartbeat)) <= 20
                         THEN true ELSE false END AS "isOnline",
                    COALESCE(ash.proximity, 'Unknown') AS proximity
                FROM students s
                LEFT JOIN active_sessions ash ON UPPER(s.student_id) = UPPER(ash.student_id)
                LEFT JOIN student_enrollment se ON s.student_id = se.student_id 
                    AND TRIM(UPPER(se.course_id)) = ANY($4::text[])
                WHERE (
                  (TRIM(UPPER(s.year)) = $1 OR TRIM(UPPER(s.year)) = $5 OR s.year = $6 OR s.year ILIKE $1 || '%' OR s.year ILIKE $5 || '%')
                  OR EXISTS(SELECT 1 FROM student_enrollment se_fb WHERE se_fb.student_id = s.student_id AND TRIM(UPPER(se_fb.course_id)) = ANY($4::text[]))
                )
                AND (TRIM(UPPER(s.department)) = $2 OR s.department ILIKE '%' || $2 || '%' OR s.department ILIKE '%' || $7 || '%' OR $7 ILIKE '%' || s.department || '%')
                AND (TRIM(UPPER(s.section)) = $3 OR s.section ILIKE '%' || $3 || '%' OR $3 ILIKE '%' || s.section || '%')
                GROUP BY s.student_id, s.first_name, s.last_name, ash.student_id, ash.proximity, ash.last_heartbeat
                ORDER BY s.student_id ASC
            `;
            params = [yearVal, dept, sectionStr, realCourseIds, yearRoman, yearArabic, deptFull];
        } else {
            // Indices: $1:yearVal, $2:dept, $3:sectionStr, $4:yearRoman, $5:yearArabic, $6:deptFull
            query = `
                SELECT 
                    s.student_id AS "rollNo",
                    CONCAT(s.first_name, ' ', s.last_name) AS name,
                    NULL AS percentage,
                    0 AS total,
                    0 AS attended,
                    false AS "justCheckedIn",
                    CASE WHEN ash.student_id IS NOT NULL 
                         AND EXTRACT(EPOCH FROM (CURRENT_TIMESTAMP - ash.last_heartbeat)) <= 20
                         THEN true ELSE false END AS "isOnline",
                    COALESCE(ash.proximity, 'Unknown') AS proximity
                FROM students s
                LEFT JOIN active_sessions ash ON UPPER(s.student_id) = UPPER(ash.student_id)
                WHERE (TRIM(UPPER(s.year)) = $1 OR TRIM(UPPER(s.year)) = $4 OR s.year = $5 OR s.year ILIKE $1 || '%' OR s.year ILIKE $4 || '%')
                  AND (TRIM(UPPER(s.department)) = $2 OR s.department ILIKE '%' || $2 || '%' OR s.department ILIKE '%' || $6 || '%' OR $6 ILIKE '%' || s.department || '%')
                  AND (TRIM(UPPER(s.section)) = $3 OR s.section ILIKE '%' || $3 || '%' OR $3 ILIKE '%' || s.section || '%')
                GROUP BY s.student_id, s.first_name, s.last_name, ash.student_id, ash.proximity, ash.last_heartbeat
                ORDER BY s.student_id ASC
            `;
            params = [yearVal, dept, sectionStr, yearRoman, yearArabic, deptFull];
        }

        const result = await pool.query(query, params);
        const rows = result.rows;

        console.log(`[CLASS-DATA] Result: ${rows.length} students, first=${rows[0]?.rollNo} total=${rows[0]?.total} attended=${rows[0]?.attended}`);

        return res.json({
            success: true,
            students: rows,
            debug: {
                resolvedCourseIds: courseId ? [...new Set([courseId.toUpperCase(), ...(NAME_TO_CODES[courseId.toUpperCase().trim()] || [])])] : [],
                studentCount: rows.length,
                params: { yearStr, dept, sectionStr, courseId }
            }
        });
    } catch (error) {
        console.error('Faculty class-data error:', error);
        res.status(500).json({ error: error.message });
    }
}

async function handleRestartOtp(req, res) {
    try {
        const { facultyId, year, department, section } = req.body;
        const courseId = req.body.courseId ? req.body.courseId.trim().toUpperCase() : null;

        if (!courseId || !year || !section) {
            return res.status(400).json({ success: false, error: 'courseId, year, and section are required' });
        }

        const otp = Math.floor(100000 + Math.random() * 900000).toString();
        const strictDuration = 10;
        const expiresAt = new Date(Date.now() + strictDuration * 1000);
        const className = `${year} ${department}`.trim();

        // Update the LATEST session for this class/course that was active recently
        // Instead of inserting a new one and incrementing counts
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
            // Fallback: If no session found, just create a new one (though this shouldn't happen if they see the Restart button)
            await pool.query(
                'INSERT INTO sessions (faculty_id, course_id, class_name, section, otp, expires_at) VALUES ($1, $2, $3, $4, $5, $6)',
                [facultyId || 'FAC001', courseId, className, section, otp, expiresAt]
            );
        }

        console.log(`[RESTART] Restarted OTP for ${className} - ${section}`);
        res.json({ success: true, otp, duration: strictDuration, expiresAt: expiresAt.toISOString() });

    } catch (error) {
        console.error('Restart OTP error:', error);
        res.status(500).json({ success: false, error: error.message });
    }
}

async function handleStopSession(req, res) {
    try {
        const { year, department, section } = req.body;
        const courseId = req.body.courseId ? req.body.courseId.trim().toUpperCase() : null;

        if (!courseId || !year || !section) {
            return res.status(400).json({ success: false, error: 'courseId, year, and section are required' });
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

        res.json({ success: true, message: 'Session stopped successfully' });
    } catch (error) {
        console.error('Stop session error:', error);
        res.status(500).json({ success: false, error: error.message });
    }
}

async function handleProxyAlerts(req, res) {
    try {
        const { courseId, section, sessionId } = req.query;

        let query = `
            SELECT ar.id, ar.student_id, s.name, ar.session_id,
                   ar.course_id, ar.marked_at, ar.device_fingerprint, ses.section
            FROM attendance_records ar
            LEFT JOIN students s ON s.student_id = ar.student_id
            LEFT JOIN sessions ses ON ses.session_id = ar.session_id
            WHERE ar.proxy_flagged = true
        `;
        const params = [];
        if (sessionId) {
            params.push(sessionId);
            query += ` AND ar.session_id = $${params.length}::INTEGER`;
        }
        if (courseId) {
            params.push(courseId);
            query += ` AND UPPER(ar.course_id) = UPPER($${params.length})`;
        }
        if (section) {
            params.push(section);
            query += ` AND UPPER(ses.section) = UPPER($${params.length})`;
        }
        query += ' ORDER BY ar.marked_at DESC';

        const { rows } = await pool.query(query, params);

        // Group by device_fingerprint + session_id
        const groups = {};
        for (const r of rows) {
            const key = `${r.session_id}-${r.device_fingerprint}`;
            if (!groups[key]) {
                groups[key] = {
                    sessionId: r.session_id,
                    courseId: r.course_id,
                    section: r.section || section || '',
                    students: []
                };
            }
            groups[key].students.push({
                studentId: r.student_id,
                name: r.name || r.student_id,
                markedAt: r.marked_at
            });
        }

        const alerts = Object.values(groups).filter(g => g.students.length >= 2);
        res.json({ success: true, alerts, totalFlagged: alerts.reduce((a, g) => a + g.students.length, 0) });
    } catch (e) {
        res.json({ success: true, alerts: [], totalFlagged: 0, note: e.message });
    }
}

export default async (req, res) => {
    setCors(res);
    if (req.method === 'OPTIONS') return res.status(200).end();

    const segments = getSubPath(req.url);

    if (segments.length === 1) {
        if (segments[0] === 'subjects') return handleSubjects(req, res);
        if (segments[0] === 'generate-otp' && req.method === 'POST') return handleGenerateOtp(req, res);
        if (segments[0] === 'restart-otp' && req.method === 'POST') return handleRestartOtp(req, res);
        if (segments[0] === 'stop-session' && req.method === 'POST') return handleStopSession(req, res);
        if (segments[0] === 'class-data') return handleClassData(req, res);
        if (segments[0] === 'proxy-alerts') return handleProxyAlerts(req, res);
    }

    res.status(404).json({ error: 'Faculty endpoint not found', path: segments });
};
