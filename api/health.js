import { Pool } from 'pg';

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

    try {
        await pool.query('SELECT 1');

        // If ?tables=1, show schema info
        if (req.query.tables === '1') {
            const tables = await pool.query(
                "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' ORDER BY table_name"
            );
            const tableDetails = {};
            for (const row of tables.rows) {
                const cols = await pool.query(
                    "SELECT column_name, data_type FROM information_schema.columns WHERE table_name = $1 ORDER BY ordinal_position",
                    [row.table_name]
                );
                tableDetails[row.table_name] = cols.rows.map(c => `${c.column_name} (${c.data_type})`);
            }
            return res.json({ status: 'healthy', database: 'connected', tables: tableDetails });
        }

        // If ?query=..., run arbitrary read query for debugging
        if (req.query.q) {
            const result = await pool.query(req.query.q);
            return res.json({ success: true, rows: result.rows, count: result.rowCount });
        }

        res.json({
            status: 'healthy',
            database: 'connected',
            timestamp: new Date().toISOString()
        });
    } catch (error) {
        res.status(503).json({
            status: 'unhealthy',
            database: 'disconnected',
            error: error.message
        });
    }
};
