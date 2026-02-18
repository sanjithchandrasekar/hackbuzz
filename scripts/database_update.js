const fs = require('fs');
const path = require('path');
const { Pool } = require('pg');

async function main() {
    console.log("Starting database migration...");

    // 1. Load env
    let dbUrl = process.env.DATABASE_URL;
    if (!dbUrl) {
        try {
            const envPath = path.join(__dirname, '..', '.env.local');
            if (fs.existsSync(envPath)) {
                console.log("Reading .env.local...");
                const content = fs.readFileSync(envPath, 'utf8');
                const match = content.match(/DATABASE_URL=["']?([^"'\s]+)["']?/);
                if (match) {
                    dbUrl = match[1];
                    console.log("Found DATABASE_URL in .env.local");
                }
            } else {
                console.log("No .env.local found.");
            }
        } catch (e) {
            console.error("Failed to read .env.local:", e.message);
        }
    }

    if (!dbUrl) {
        console.error("No DATABASE_URL found. Please set DATABASE_URL environment variable.");
        process.exit(1);
    }

    const pool = new Pool({
        connectionString: dbUrl,
        ssl: { rejectUnauthorized: false }
    });

    try {
        const client = await pool.connect();
        console.log("Connected to database.");

        const queries = [
            "ALTER TABLE students ADD COLUMN IF NOT EXISTS is_online BOOLEAN DEFAULT FALSE",
            "ALTER TABLE students ADD COLUMN IF NOT EXISTS proximity VARCHAR(50) DEFAULT NULL",
            "ALTER TABLE students ADD COLUMN IF NOT EXISTS last_beacon_rssi INTEGER DEFAULT NULL",
            "ALTER TABLE students ADD COLUMN IF NOT EXISTS last_online_at TIMESTAMP DEFAULT NULL"
        ];

        for (const q of queries) {
            try {
                await client.query(q);
                console.log("Executed successfully:", q);
            } catch (err) {
                console.error("Query failed:", q, "\nError:", err.message);
            }
        }

        console.log("Migration finished.");
        client.release();
    } catch (e) {
        console.error("Database connection failed:", e.message);
    } finally {
        await pool.end();
    }
}

main();
