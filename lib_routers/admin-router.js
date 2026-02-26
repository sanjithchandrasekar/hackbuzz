import { Pool } from 'pg';

const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: { rejectUnauthorized: false }
});

function setCors(res) {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS,PUT,DELETE');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Api-Version');
}

function getSubPath(url) {
    // More robust parsing to handle Vercel rewrites and restored URLs
    try {
        const pathPart = url.split('?')[0];
        const match = pathPart.match(/\/admin\/(.+)$/);
        return match ? match[1].split('/') : [];
    } catch (e) {
        return [];
    }
}

async function handleAllStudents(req, res) {
    try {
        const result = await pool.query(
            'SELECT student_id, first_name, last_name, email, department, year, class_name, section, is_active FROM students ORDER BY student_id'
        );
        const students = result.rows.map(s => ({
            studentId: s.student_id, name: s.first_name + ' ' + s.last_name,
            email: s.email, department: s.department, year: s.year,
            className: s.class_name, section: s.section, isActive: s.is_active
        }));
        res.json({ success: true, students });
    } catch (error) {
        console.error('All students error:', error);
        res.status(500).json({ error: error.message });
    }
}

async function handleCreateStudent(req, res) {
    try {
        const { first_name, last_name, email, department, year, class_name, section, student_id } = req.body;
        if (!student_id || !first_name || !last_name) return res.status(400).json({ error: 'student_id, first_name, and last_name are required' });
        await pool.query(
            'INSERT INTO students (student_id, first_name, last_name, email, department, year, class_name, section) VALUES ($1, $2, $3, $4, $5, $6, $7, $8) ON CONFLICT (student_id) DO NOTHING',
            [student_id, first_name, last_name, email || '', department || '', year || '', class_name || '', section || '']
        );
        res.json({ success: true, message: 'Student created' });
    } catch (error) { res.status(500).json({ error: error.message }); }
}

async function handleCreateFaculty(req, res) {
    try {
        const { faculty_id, name, email, department } = req.body;
        if (!faculty_id || !name || !email) return res.status(400).json({ error: 'faculty_id, name, and email are required' });
        await pool.query(
            'INSERT INTO faculty (faculty_id, name, email, department) VALUES ($1, $2, $3, $4) ON CONFLICT (faculty_id) DO NOTHING',
            [faculty_id, name, email, department || '']
        );
        res.json({ success: true, message: 'Faculty created' });
    } catch (error) { res.status(500).json({ error: error.message }); }
}

async function handleGetCourses(req, res) {
    try {
        const { rows } = await pool.query('SELECT course_id, course_code, course_name, credits FROM courses ORDER BY course_code');
        res.json({ success: true, courses: rows });
    } catch (error) { res.status(500).json({ error: error.message }); }
}

export default async (req, res) => {
    setCors(res);
    if (req.method === 'OPTIONS') return res.status(200).end();

    const segments = getSubPath(req.url);

    if (segments.length === 1) {
        if (segments[0] === 'all-students') return handleAllStudents(req, res);
        if (segments[0] === 'students' && req.method === 'POST') return handleCreateStudent(req, res);
        if (segments[0] === 'faculty' && req.method === 'POST') return handleCreateFaculty(req, res);
        if (segments[0] === 'courses' && req.method === 'GET') return handleGetCourses(req, res);
        if (segments[0] === 'seed-faculty') return res.json({ success: true, message: 'Faculty already seeded' });
    }

    res.status(404).json({ error: 'Admin endpoint not found', path: segments });
};
