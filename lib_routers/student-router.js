import { Pool } from 'pg';
import jwt from 'jsonwebtoken';

const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: { rejectUnauthorized: false }
});

const JWT_SECRET = process.env.JWT_SECRET || 'your-secret-key';

function setCors(res) {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,OPTIONS,PATCH,DELETE');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-CSRF-Token, X-Requested-With, Accept, Accept-Version, Content-Length, Content-MD5, Date, X-Api-Version, Authorization');
    res.setHeader('Access-Control-Allow-Credentials', 'true');
}

function getSubPath(url) {
    const match = url.match(/\/api\/student\/(.+?)(\?|$)/);
    return match ? match[1].split('/') : [];
}

async function handleLogin(req, res) {
    if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
    try {
        const { rollNumber } = req.body;
        if (!rollNumber) return res.status(400).json({ error: 'Roll number required' });

        const { rows } = await pool.query(
            `SELECT s.*, 
             NOT EXISTS(SELECT 1 FROM student_enrollment se WHERE se.student_id = s.student_id AND se.status = 'active') as "isFirstTime"
             FROM students s 
             WHERE s.student_id = $1 LIMIT 1`,
            [rollNumber]
        );

        if (rows.length === 0) return res.status(404).json({ success: false, error: 'Student not found' });

        const student = rows[0];
        const token = jwt.sign({ studentId: student.student_id, role: 'student' }, JWT_SECRET);

        res.json({
            success: true,
            token,
            isFirstTime: student.isFirstTime,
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
    } catch (error) {
        console.error('Login error:', error);
        res.status(500).json({ error: error.message });
    }
}

async function handleDashboard(req, res, studentId) {
    try {
        const studentResult = await pool.query(
            'SELECT student_id, first_name, last_name, email, department, year, class_name, section FROM students WHERE student_id = $1',
            [studentId]
        );
        if (studentResult.rows.length === 0) {
            return res.status(404).json({ success: false, error: 'Student not found' });
        }
        const student = studentResult.rows[0];

        let courses = [];
        let _dbg = { v: 6 };

        // PRIMARY: Compute attendance directly from attendance_records + sessions tables
        // This is the source of truth - not the cached counters in student_enrollment
        try {
            const coursesResult = await pool.query(`
                SELECT 
                    se.course_id,
                    COALESCE(c.course_name, se.course_id) as course_name,
                    COALESCE(se.total_sessions, 0) as enrollment_total,
                    COALESCE(se.attended_sessions, 0) as enrollment_attended,
                    COALESCE(
                        (SELECT COUNT(DISTINCT sess.session_id)
                         FROM sessions sess
                         JOIN students s2 ON (
                             UPPER(CONCAT(s2.year, ' ', s2.department)) = UPPER(sess.class_name) 
                             OR UPPER(sess.class_name) LIKE '%' || UPPER(s2.year) || '%'
                         )
                         WHERE UPPER(sess.course_id) = UPPER(se.course_id)
                           AND s2.student_id = $1
                           AND (UPPER(sess.section) = UPPER(s2.section) OR sess.section IS NULL)
                        ), 0
                    ) as session_total,
                    COALESCE(
                        (SELECT COUNT(DISTINCT ar.session_id)
                         FROM attendance_records ar
                         WHERE ar.student_id = $1 
                           AND UPPER(ar.course_id) = UPPER(se.course_id) 
                           AND ar.status = 'present'
                        ), 0
                    ) as records_attended
                FROM student_enrollment se
                LEFT JOIN courses c ON se.course_id = c.course_id
                WHERE se.student_id = $1
            `, [studentId]);

            // Use whichever source has higher values (most accurate)
            courses = coursesResult.rows.map(row => {
                const totalFromEnrollment = Number(row.enrollment_total) || 0;
                const totalFromSessions = Number(row.session_total) || 0;
                const attendedFromEnrollment = Number(row.enrollment_attended) || 0;
                const attendedFromRecords = Number(row.records_attended) || 0;

                const total_sessions = Math.max(totalFromEnrollment, totalFromSessions);
                const attended_sessions = Math.max(attendedFromEnrollment, attendedFromRecords);
                const attendance_percentage = total_sessions > 0 
                    ? ((attended_sessions / total_sessions) * 100).toFixed(2) 
                    : (attended_sessions > 0 ? 100 : 0);

                return {
                    course_id: row.course_id,
                    course_name: row.course_name,
                    total_sessions,
                    attended_sessions,
                    attendance_percentage: Number(attendance_percentage)
                };
            });
            _dbg.s1 = courses.length;
            _dbg.method = 'computed_from_records';
        } catch (e1) { 
            _dbg.e1 = e1.message;
            // Fallback to simple enrollment query
            try {
                const fallback = await pool.query(`
                    SELECT 
                        se.course_id,
                        COALESCE(c.course_name, se.course_id) as course_name,
                        COALESCE(se.total_sessions, 0) as total_sessions,
                        COALESCE(se.attended_sessions, 0) as attended_sessions,
                        COALESCE(se.attendance_percentage, 0) as attendance_percentage
                    FROM student_enrollment se
                    LEFT JOIN courses c ON se.course_id = c.course_id
                    WHERE se.student_id = $1
                `, [studentId]);
                courses = fallback.rows;
                _dbg.s1_fallback = courses.length;
            } catch (e1b) { _dbg.e1b = e1b.message; }
        }

        // FALLBACK: If student has no enrollments, check if classmates do
        if (courses.length === 0 && student.year && student.department && student.section) {
            try {
                const r3 = await pool.query(`
                    SELECT DISTINCT
                        se.course_id,
                        COALESCE(c.course_name, se.course_id) as course_name,
                        MAX(COALESCE(se.total_sessions, 0)) as total_sessions,
                        0 as attended_sessions,
                        0 as attendance_percentage
                    FROM student_enrollment se
                    JOIN students s2 ON se.student_id = s2.student_id
                    LEFT JOIN courses c ON se.course_id = c.course_id
                    WHERE TRIM(UPPER(s2.year)) = TRIM(UPPER($1))
                      AND TRIM(UPPER(s2.department)) = TRIM(UPPER($2))
                      AND TRIM(UPPER(s2.section)) = TRIM(UPPER($3))
                    GROUP BY se.course_id, c.course_name
                `, [student.year, student.department, student.section]);
                courses = r3.rows;
                _dbg.s3 = courses.length;
                _dbg.method = 'classmate_fallback';
            } catch (e3) { _dbg.e3 = e3.message; }
        }

        // REPAIR: Sync student_enrollment counters with actual attendance_records
        if (courses.length > 0) {
            try {
                for (const course of courses) {
                    if (Number(course.attended_sessions) > 0 || Number(course.total_sessions) > 0) {
                        await pool.query(`
                            UPDATE student_enrollment 
                            SET total_sessions = $1,
                                attended_sessions = $2,
                                attendance_percentage = $3
                            WHERE student_id = $4 AND course_id = $5
                        `, [course.total_sessions, course.attended_sessions, course.attendance_percentage, studentId, course.course_id]);
                    }
                }
            } catch (repairErr) { _dbg.repair_err = repairErr.message; }
        }

        let timetable = {};
        try {
            const scheduleResult = await pool.query(
                'SELECT day, period, course_id, course_name FROM student_weekly_schedule WHERE student_id = $1', [studentId]
            );
            scheduleResult.rows.forEach(row => {
                const key = `${row.day}-${row.period}`;
                timetable[key] = row.course_name || row.course_id;
            });
        } catch (e) { timetable = {}; }

        const totalSessions = courses.reduce((sum, c) => sum + Number(c.total_sessions), 0);
        const attendedSessions = courses.reduce((sum, c) => sum + Number(c.attended_sessions), 0);
        const overallAttendance = totalSessions === 0 ? 0 : ((attendedSessions / totalSessions) * 100).toFixed(2);

        res.json({
            success: true,
            student: {
                studentId: student.student_id, name: student.first_name + ' ' + student.last_name,
                email: student.email, department: student.department, year: student.year,
                className: student.class_name, section: student.section, rollNumber: student.student_id
            },
            overallAttendance: parseFloat(overallAttendance), courses, timetable, _dbg
        });
    } catch (error) {
        console.error('Dashboard error:', error);
        res.status(500).json({ success: false, error: error.message });
    }
}

async function handleGetSchedule(req, res, studentId) {
    try {
        const result = await pool.query(
            'SELECT day, period, course_id, course_name FROM student_weekly_schedule WHERE student_id = $1', [studentId]
        );
        const schedule = result.rows.map(row => ({
            day: row.day,
            period: row.period,
            course_id: row.course_name || row.course_id
        }));
        res.json({ success: true, schedule });
    } catch (error) {
        res.json({ success: true, schedule: [] });
    }
}

async function handleSaveSchedule(req, res) {
    try {
        const { studentId, day, period, courseId, courseName } = req.body;
        if (!studentId) return res.status(400).json({ error: 'studentId required' });

        if (day && period && courseId) {
            await pool.query(
                `INSERT INTO student_weekly_schedule (student_id, day, period, course_id, course_name)
                 VALUES ($1, $2, $3, $4, $5)
                 ON CONFLICT (student_id, day, period) DO UPDATE SET course_id = $4, course_name = $5`,
                [studentId, day, parseInt(period), courseId, courseName || courseId]
            );
            return res.json({ success: true, message: 'Schedule cell saved' });
        }

        const { schedule } = req.body;
        if (schedule) {
            await pool.query('DELETE FROM student_weekly_schedule WHERE student_id = $1', [studentId]);
            for (const [key, value] of Object.entries(schedule)) {
                const [d, p] = key.split('-');
                if (d && p && value) {
                    await pool.query(
                        'INSERT INTO student_weekly_schedule (student_id, day, period, course_id, course_name) VALUES ($1, $2, $3, $4, $5)',
                        [studentId, d, parseInt(p), value, value]
                    );
                }
            }
            return res.json({ success: true, message: 'Schedule saved' });
        }

        res.status(400).json({ error: 'day/period/courseId or schedule required' });
    } catch (error) {
        console.error('Save schedule error:', error);
        res.status(500).json({ error: error.message });
    }
}

async function handleEnroll(req, res) {
    try {
        const { studentId, courseId } = req.body;
        if (!studentId || !courseId) return res.status(400).json({ error: 'studentId and courseId required' });
        await pool.query(`CREATE TABLE IF NOT EXISTS student_enrollment (
            id SERIAL PRIMARY KEY, student_id VARCHAR(20) NOT NULL,
            course_id VARCHAR(20) NOT NULL, enrolled_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            status VARCHAR(20) DEFAULT 'active',
            UNIQUE(student_id, course_id)
        )`);
        await pool.query('INSERT INTO student_enrollment (student_id, course_id) VALUES ($1, $2) ON CONFLICT (student_id, course_id) DO NOTHING', [studentId, courseId]);
        res.json({ success: true, message: 'Enrolled successfully' });
    } catch (error) { res.status(500).json({ error: error.message }); }
}

export default async (req, res) => {
    setCors(res);
    if (req.method === 'OPTIONS') return res.status(200).end();

    const segments = getSubPath(req.url);

    if (segments.length === 1 && segments[0] === 'login') return handleLogin(req, res);
    if (segments.length === 1 && segments[0] === 'schedule' && (req.method === 'POST' || req.method === 'PUT')) return handleSaveSchedule(req, res);
    if (segments.length === 1 && segments[0] === 'enroll' && req.method === 'POST') return handleEnroll(req, res);

    if (segments.length === 2) {
        const studentId = segments[0];
        if (segments[1] === 'dashboard') return handleDashboard(req, res, studentId);
        if (segments[1] === 'schedule') return handleGetSchedule(req, res, studentId);
    }

    res.status(404).json({ error: 'Student endpoint not found', path: segments, url: req.url });
};
