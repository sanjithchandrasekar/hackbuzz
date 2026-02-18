import { Pool } from 'pg';
import jwt from 'jsonwebtoken';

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

        // Optimized Single Query Login
        const { rows } = await pool.query(
            `SELECT s.*, 
             NOT EXISTS(SELECT 1 FROM student_enrollment se WHERE se.student_id = s.student_id AND se.status = 'active') as "isFirstTime"
             FROM students s 
             WHERE s.student_id = $1 LIMIT 1`,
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
        console.error('Student login error:', error);
        res.status(500).json({ error: error.message });
    }
};
