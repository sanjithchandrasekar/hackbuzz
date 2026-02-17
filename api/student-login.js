const { Pool } = require('pg');
const jwt = require('jsonwebtoken');

const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: { rejectUnauthorized: false }
});

const JWT_SECRET = process.env.JWT_SECRET || 'your-secret-key';

export default async (req, res) => {
    res.setHeader('Access-Control-Allow-Credentials', 'true');
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET,OPTIONS,PATCH,DELETE,POST,PUT');
    res.setHeader('Access-Control-Allow-Headers', 'X-CSRF-Token, X-Requested-With, Accept, Accept-Version, Content-Length, Content-MD5, Content-Type, Date, X-Api-Version');

    if (req.method === 'OPTIONS') {
        res.status(200).end();
        return;
    }

    if (req.method !== 'POST') {
        return res.status(405).json({ error: 'Method not allowed' });
    }

    try {
        const { rollNumber } = req.body;

        if (!rollNumber) {
            return res.status(400).json({ error: 'Roll number required' });
        }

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
};
