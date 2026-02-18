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
        const { faculty_id, name, email, department } = req.body;

        if (!faculty_id || !name || !email) {
            return res.status(400).json({ error: 'faculty_id, name, and email are required' });
        }

        await pool.query(
            'INSERT INTO faculty (faculty_id, name, email, department) VALUES ($1, $2, $3, $4) ON CONFLICT (faculty_id) DO NOTHING',
            [faculty_id, name, email, department || '']
        );

        res.json({ success: true, message: 'Faculty created' });
    } catch (error) {
        console.error('Create faculty error:', error);
        res.status(500).json({ error: error.message });
    }
};
