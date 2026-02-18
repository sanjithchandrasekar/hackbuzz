import { Pool } from 'pg';

const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: { rejectUnauthorized: false }
});

export default async (req, res) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'POST,OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

    if (req.method === 'OPTIONS') {
        return res.status(200).end();
    }

    if (req.method !== 'POST') {
        return res.status(405).json({ error: 'Method not allowed' });
    }

    try {
        const { first_name, last_name, email, department, year, class_name, section, student_id } = req.body;

        if (!student_id || !first_name || !last_name) {
            return res.status(400).json({ error: 'student_id, first_name, and last_name are required' });
        }

        await pool.query(
            'INSERT INTO students (student_id, first_name, last_name, email, department, year, class_name, section) VALUES ($1, $2, $3, $4, $5, $6, $7, $8) ON CONFLICT (student_id) DO NOTHING',
            [student_id, first_name, last_name, email || '', department || '', year || '', class_name || '', section || '']
        );

        res.json({ success: true, message: 'Student created' });
    } catch (error) {
        console.error('Create student error:', error);
        res.status(500).json({ error: error.message });
    }
};
