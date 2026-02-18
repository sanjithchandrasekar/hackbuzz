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

function getSubPath(url) {
    const match = url.match(/\/api\/admin\/(.+?)(\?|$)/);
    return match ? match[1].split('/') : [];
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

export default async (req, res) => {
    setCors(res);
    if (req.method === 'OPTIONS') return res.status(200).end();

    const segments = getSubPath(req.url);

    if (segments.length === 1) {
        if (segments[0] === 'all-students') return handleAllStudents(req, res);
        if (segments[0] === 'seed-faculty') return res.json({ success: true, message: 'Faculty already seeded in database' });
    }

    res.status(404).json({ error: 'Admin endpoint not found', path: segments });
};
