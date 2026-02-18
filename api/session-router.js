import { Pool } from 'pg';
import crypto from 'crypto';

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
    const match = url.match(/\/api\/session\/(.+?)(\?|$)/);
    return match ? match[1].split('/') : [];
}

async function handleToday(req, res) {
    try {
        const today = new Date().toISOString().split('T')[0];
        const result = await pool.query(
            "SELECT session_id, faculty_id, course_id, class_name, section, otp, status, created_at, expires_at FROM sessions WHERE DATE(created_at) = $1 ORDER BY created_at DESC",
            [today]
        );
        res.json({ success: true, sessions: result.rows });
    } catch (error) {
        res.json({ success: true, sessions: [] });
    }
}

async function handleGenerateQr(req, res, sessionId) {
    if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
    try {
        const session = await pool.query("SELECT * FROM sessions WHERE session_id = $1", [sessionId]);
        if (session.rows.length === 0) return res.status(404).json({ error: 'Session not found' });

        const qrData = { sessionId, code: crypto.randomBytes(4).toString('hex'), timestamp: Date.now() };
        const hash = crypto.createHash('sha256').update(JSON.stringify(qrData)).digest('hex').substring(0, 16);
        res.json({ success: true, qrData: { ...qrData, hash } });
    } catch (error) {
        console.error('Generate QR error:', error);
        res.status(500).json({ error: error.message });
    }
}

export default async (req, res) => {
    setCors(res);
    if (req.method === 'OPTIONS') return res.status(200).end();

    const segments = getSubPath(req.url);

    // /api/session/today → ['today']
    if (segments.length === 1 && segments[0] === 'today') return handleToday(req, res);

    // /api/session/{id}/generate-qr → [id, 'generate-qr']
    if (segments.length === 2 && segments[1] === 'generate-qr') return handleGenerateQr(req, res, segments[0]);

    res.status(404).json({ error: 'Session endpoint not found', path: segments });
};
