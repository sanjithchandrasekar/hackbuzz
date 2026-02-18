import { Pool } from 'pg';

const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: { rejectUnauthorized: false }
});

export default async (req, res) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    try {
        const studentId = '24CSR240';

        // Check enrollment count
        const r1 = await pool.query('SELECT COUNT(*) as cnt FROM student_enrollment WHERE student_id = $1', [studentId]);

        // Check raw enrollment
        const r2 = await pool.query('SELECT course_id, total_sessions, attended_sessions FROM student_enrollment WHERE student_id = $1', [studentId]);

        // Check any enrollment
        const r3 = await pool.query('SELECT student_id, course_id, total_sessions FROM student_enrollment LIMIT 5');

        // Check total count
        const r4 = await pool.query('SELECT COUNT(*) as cnt FROM student_enrollment');

        res.json({
            success: true,
            version: 'debug-v1',
            studentEnrollmentCount: r1.rows[0].cnt,
            studentEnrollments: r2.rows,
            sampleEnrollments: r3.rows,
            totalEnrollments: r4.rows[0].cnt
        });
    } catch (e) {
        res.status(500).json({ error: e.message, stack: e.stack });
    }
};
