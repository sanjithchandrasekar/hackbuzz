const { Pool } = require('pg');

const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: { rejectUnauthorized: false }
});

export default async (req, res) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET,OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

    if (req.method === 'OPTIONS') {
        res.status(200).end();
        return;
    }

    if (req.method !== 'GET') {
        return res.status(405).json({ error: 'Method not allowed' });
    }

    try {
        const { rows } = await pool.query(
            'SELECT course_id, course_code, course_name, credits FROM courses ORDER BY course_code'
        );

        res.json({ success: true, courses: rows });
    } catch (error) {
        console.error('Get courses error:', error);
        res.status(500).json({ error: error.message });
    }
};
