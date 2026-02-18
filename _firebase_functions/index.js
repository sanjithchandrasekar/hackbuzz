const functions = require('firebase-functions');
const admin = require('firebase-admin');
const { Pool } = require('pg');
const cors = require('cors');
const jwt = require('jsonwebtoken');

// Initialize Firebase Admin
admin.initializeApp();

// CORS middleware
const corsHandler = cors({ origin: true });

// Supabase connection pool
const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: { rejectUnauthorized: false }
});

// JWT Secret (use environment variable in production)
const JWT_SECRET = process.env.JWT_SECRET || 'your-secret-key';

// ============================================================================
// STUDENT LOGIN
// ============================================================================
exports.studentLogin = functions.https.onRequest((req, res) => {
    corsHandler(req, res, async () => {
        if (req.method !== 'POST') {
            return res.status(405).json({ error: 'Method not allowed' });
        }

        try {
            const { rollNumber } = req.body;

            if (!rollNumber) {
                return res.status(400).json({ error: 'Roll number required' });
            }

            // Query Supabase
            const { rows } = await pool.query(
                'SELECT student_id, student_name, class_name, section, roll_number FROM students WHERE roll_number = $1 LIMIT 1',
                [rollNumber]
            );

            if (rows.length === 0) {
                return res.status(404).json({ success: false, error: 'Student not found' });
            }

            const student = rows[0];
            const token = jwt.sign({ studentId: student.student_id, role: 'student' }, JWT_SECRET);

            res.json({
                success: true,
                token,
                student: {
                    studentId: student.student_id,
                    name: student.student_name,
                    className: student.class_name,
                    section: student.section,
                    rollNumber: student.roll_number
                }
            });
        } catch (error) {
            console.error('Student login error:', error);
            res.status(500).json({ error: error.message });
        }
    });
});

// ============================================================================
// FACULTY LOGIN
// ============================================================================
exports.facultyLogin = functions.https.onRequest((req, res) => {
    corsHandler(req, res, async () => {
        if (req.method !== 'POST') {
            return res.status(405).json({ error: 'Method not allowed' });
        }

        try {
            const { name } = req.body;

            if (!name) {
                return res.status(400).json({ error: 'Faculty name required' });
            }

            // Query Supabase by name (case-insensitive)
            const { rows } = await pool.query(
                'SELECT faculty_id, faculty_name, email FROM faculty WHERE LOWER(faculty_name) = LOWER($1) LIMIT 1',
                [name]
            );

            if (rows.length === 0) {
                return res.status(404).json({ success: false, error: 'Faculty not found' });
            }

            const faculty = rows[0];
            const token = jwt.sign({ facultyId: faculty.faculty_id, role: 'faculty' }, JWT_SECRET);

            res.json({
                success: true,
                token,
                faculty: {
                    facultyId: faculty.faculty_id,
                    name: faculty.faculty_name,
                    email: faculty.email
                }
            });
        } catch (error) {
            console.error('Faculty login error:', error);
            res.status(500).json({ error: error.message });
        }
    });
});

// ============================================================================
// GET ALL COURSES
// ============================================================================
exports.getCourses = functions.https.onRequest((req, res) => {
    corsHandler(req, res, async () => {
        try {
            const { rows } = await pool.query(
                'SELECT course_id, course_code, course_name, credits FROM courses ORDER BY course_code'
            );

            res.json({ success: true, courses: rows });
        } catch (error) {
            console.error('Get courses error:', error);
            res.status(500).json({ error: error.message });
        }
    });
});

// ============================================================================
// GET STUDENT DASHBOARD
// ============================================================================
exports.getStudentDashboard = functions.https.onRequest((req, res) => {
    corsHandler(req, res, async () => {
        try {
            const { studentId } = req.query;

            if (!studentId) {
                return res.status(400).json({ error: 'Student ID required' });
            }

            // Get student info
            const studentRes = await pool.query(
                'SELECT * FROM students WHERE student_id = $1',
                [studentId]
            );

            if (studentRes.rows.length === 0) {
                return res.status(404).json({ error: 'Student not found' });
            }

            const student = studentRes.rows[0];

            // Get enrolled courses with attendance
            const enrollmentRes = await pool.query(
                `SELECT c.course_id, c.course_code, c.course_name, c.credits,
                        COALESCE(COUNT(a.attendance_id), 0) as sessions_attended,
                        COALESCE(MAX(EXTRACT(EPOCH FROM (NOW() - a.marked_at))/3600), 0) as last_marked_hours_ago
                 FROM courses c
                 LEFT JOIN student_enrollment se ON c.course_id = se.course_id AND se.student_id = $1
                 LEFT JOIN attendance a ON se.enrollment_id = a.enrollment_id
                 WHERE se.enrollment_id IS NOT NULL
                 GROUP BY c.course_id, c.course_code, c.course_name, c.credits`,
                [studentId]
            );

            res.json({
                success: true,
                student: {
                    name: student.student_name,
                    rollNumber: student.roll_number,
                    className: student.class_name,
                    section: student.section
                },
                enrolledCourses: enrollmentRes.rows
            });
        } catch (error) {
            console.error('Dashboard error:', error);
            res.status(500).json({ error: error.message });
        }
    });
});

// ============================================================================
// MARK ATTENDANCE
// ============================================================================
exports.markAttendance = functions.https.onRequest((req, res) => {
    corsHandler(req, res, async () => {
        if (req.method !== 'POST') {
            return res.status(405).json({ error: 'Method not allowed' });
        }

        try {
            const { studentId, courseId, qrCodeHash } = req.body;

            if (!studentId || !courseId) {
                return res.status(400).json({ error: 'Student ID and Course ID required' });
            }

            // Get enrollment ID
            const enrollmentRes = await pool.query(
                'SELECT enrollment_id FROM student_enrollment WHERE student_id = $1 AND course_id = $2',
                [studentId, courseId]
            );

            if (enrollmentRes.rows.length === 0) {
                return res.status(404).json({ error: 'Enrollment not found' });
            }

            const enrollmentId = enrollmentRes.rows[0].enrollment_id;

            // Record attendance
            const result = await pool.query(
                `INSERT INTO attendance (enrollment_id, marked_at, qr_code_hash)
                 VALUES ($1, NOW(), $2)
                 RETURNING attendance_id, marked_at`,
                [enrollmentId, qrCodeHash || null]
            );

            res.json({
                success: true,
                message: 'Attendance marked successfully',
                attendance: result.rows[0]
            });
        } catch (error) {
            console.error('Mark attendance error:', error);
            res.status(500).json({ error: error.message });
        }
    });
});

// ============================================================================
// HEALTH CHECK
// ============================================================================
exports.health = functions.https.onRequest((req, res) => {
    corsHandler(req, res, async () => {
        try {
            await pool.query('SELECT 1');
            res.json({
                status: 'healthy',
                database: 'connected',
                timestamp: new Date().toISOString()
            });
        } catch (error) {
            res.status(503).json({
                status: 'unhealthy',
                database: 'disconnected',
                error: error.message
            });
        }
    });
});
