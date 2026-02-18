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
        // STUDENT LOGIN REDIRECT
        // ============================================================================
        if (path === '/student/login' && req.method === 'POST') {
            // Delegate to student-login logic
            const { studentId, otp } = req.body;
            if (!studentId) {
                return sendJSON({ success: false, error: 'Student ID required' });
            }
            // Direct validation without OTP for name-based login
            const { rows } = await pool.query('SELECT student_id, first_name, last_name FROM students WHERE student_id = $1', [studentId]);
            if (rows.length > 0) {
                const student = rows[0];
                return sendJSON({ success: true, student: { studentId: student.student_id, name: `${student.first_name} ${student.last_name}` } });
            }
            return sendJSON({ success: false, error: 'Student not found' });
        }

        // ============================================================================
        // FACULTY LOGIN REDIRECT
        // ============================================================================
        if (path === '/faculty/login' && req.method === 'POST') {
            const { facultyName } = req.body;
            if (!facultyName) {
                return sendJSON({ success: false, error: 'Faculty name required' });
            }
            return sendJSON({ success: true, faculty: { id: 'FAC001', name: facultyName } });
        }

        // ============================================================================
        // GENERIC ROUTER DELEGATION
        // ============================================================================
        // For complex routes, import and delegate to router modules
        if (path.startsWith('/faculty/')) {
            try {
                const { default: facultyHandler } = await import('./routers/faculty-router.js');
                return facultyHandler(req, res);
            } catch (e) {
                console.error('[FACULTY] Router error:', e.message);
            }
        }

        if (path.startsWith('/student/')) {
            try {
                const { default: studentHandler } = await import('./routers/student-router.js');
                return studentHandler(req, res);
            } catch (e) {
                console.error('[STUDENT] Router error:', e.message);
            }
        }

        if (path.startsWith('/attendance/')) {
            try {
                const { default: attendanceHandler } = await import('./routers/attendance-router.js');
                return attendanceHandler(req, res);
            } catch (e) {
                console.error('[ATTENDANCE] Router error:', e.message);
            }
        }

        if (path.startsWith('/admin/')) {
            try {
                const { default: adminHandler } = await import('./routers/admin-router.js');
                return adminHandler(req, res);
            } catch (e) {
                console.error('[ADMIN] Router error:', e.message);
            }
        }

        if (path.startsWith('/session/')) {
            try {
                const { default: sessionHandler } = await import('./routers/session-router.js');
                return sessionHandler(req, res);
            } catch (e) {
                console.error('[SESSION] Router error:', e.message);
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
