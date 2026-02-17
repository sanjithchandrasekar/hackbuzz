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
        const { email, password } = req.body;

        if (!email || !password) {
            return res.status(400).json({ error: 'Email and password required' });
        }

        const { rows } = await pool.query(
            'SELECT faculty_id, faculty_name, email FROM faculty WHERE email = $1 LIMIT 1',
            [email]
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
};
