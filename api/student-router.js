import { Pool } from 'pg';
import studentLogin from './student-login';

const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: { rejectUnauthorized: false }
});

function setCors(res) {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
}

function getSubPath(url) {
    const match = url.match(/\/api\/student\/(.+?)(\?|$)/);
    return match ? match[1].split('/') : [];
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
        let debugInfo = {};
        try {
            // Step A: Raw count check
            const countResult = await pool.query(
                `SELECT COUNT(*) as cnt FROM student_enrollment WHERE student_id = $1`,
                [studentId]
            );
            debugInfo.enrollmentCount = parseInt(countResult.rows[0].cnt);

            // Step B: Simple query without JOIN first
            const simpleResult = await pool.query(
                `SELECT course_id, total_sessions, attended_sessions, attendance_percentage FROM student_enrollment WHERE student_id = $1`,
                [studentId]
            );
            debugInfo.rawEnrollments = simpleResult.rows;

            // Step C: Full query with course names
            const coursesResult = await pool.query(`
                SELECT se.course_id, 
                    COALESCE(c.course_name, se.course_id) as course_name,
                    COALESCE(se.total_sessions, 0) as total_sessions,
                    COALESCE(se.attended_sessions, 0) as attended_sessions,
                    COALESCE(se.attendance_percentage, 0) as attendance_percentage
                FROM student_enrollment se
                LEFT JOIN courses c ON se.course_id = c.course_id
                WHERE se.student_id = $1
                ORDER BY COALESCE(c.course_name, se.course_id)
            `, [studentId]);
            courses = coursesResult.rows;
        } catch (e) {
            debugInfo.queryError = e.message;
            courses = [];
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
            overallAttendance: parseFloat(overallAttendance), courses, timetable, debugInfo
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
        // Return as array for StudentTimetableSetup.jsx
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

        // Single cell save (from StudentTimetableSetup paint mode)
        if (day && period && courseId) {
            await pool.query(
                `INSERT INTO student_weekly_schedule (student_id, day, period, course_id, course_name)
                 VALUES ($1, $2, $3, $4, $5)
                 ON CONFLICT (student_id, day, period) DO UPDATE SET course_id = $4, course_name = $5`,
                [studentId, day, parseInt(period), courseId, courseName || courseId]
            );
            return res.json({ success: true, message: 'Schedule cell saved' });
        }

        // Bulk schedule save (full schedule object)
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
    } catch (error) {
        console.error('Enroll error:', error);
        res.status(500).json({ error: error.message });
    }
}

export default async (req, res) => {
    setCors(res);
    if (req.method === 'OPTIONS') return res.status(200).end();

    const segments = getSubPath(req.url);

    // /api/student/login
    if (segments.length === 1 && segments[0] === 'login') {
        return studentLogin(req, res);
    }

    // /api/student/schedule → ['schedule']
    if (segments.length === 1 && segments[0] === 'schedule' && (req.method === 'POST' || req.method === 'PUT')) {
        return handleSaveSchedule(req, res);
    }
    if (segments.length === 1 && segments[0] === 'enroll' && req.method === 'POST') {
        return handleEnroll(req, res);
    }

    // /api/student/{id}/dashboard → [id, 'dashboard']
    if (segments.length === 2) {
        const studentId = segments[0];
        if (segments[1] === 'dashboard') return handleDashboard(req, res, studentId);
        if (segments[1] === 'schedule') return handleGetSchedule(req, res, studentId);
    }

    res.status(404).json({ error: 'Student endpoint not found', path: segments, url: req.url });
};
