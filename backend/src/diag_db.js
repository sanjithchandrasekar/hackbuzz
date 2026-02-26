const { Pool } = require('pg');
const fs = require('fs');
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '../.env') });

const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: { rejectUnauthorized: false }
});

async function check() {
    let output = '';
    try {
        const { rows: studentCount } = await pool.query('SELECT COUNT(*) FROM students');
        const { rows: timetableCount } = await pool.query('SELECT COUNT(*) FROM class_timetables');
        output += `Students: ${studentCount[0].count}\n`;
        output += `Timetable Entries: ${timetableCount[0].count}\n`;
    } catch (e) {
        output += `Error: ${e.message}\n`;
        output += `DB_URL: ${process.env.DATABASE_URL ? 'Loaded' : 'Not Loaded'}\n`;
    } finally {
        fs.writeFileSync('migration_check.txt', output);
        await pool.end();
    }
}
check();
