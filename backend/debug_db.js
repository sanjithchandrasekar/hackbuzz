require('dotenv').config();
const { Pool } = require('pg');

const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: { rejectUnauthorized: false }
});

async function testConnection() {
    console.log('--- DB DIAGNOSTIC START ---');
    console.log('URL:', process.env.DATABASE_URL?.split('@')[1]); // Log host part only for privacy

    try {
        const client = await pool.connect();
        console.log('1. Connection Successful!');

        // List Tables
        const resTables = await client.query(`
            SELECT table_name 
            FROM information_schema.tables 
            WHERE table_schema = 'public'
        `);
        console.log('2. Tables found:', resTables.rows.map(r => r.table_name).join(', '));

        // Count Students
        try {
            const resStudents = await client.query('SELECT COUNT(*) FROM students');
            console.log('3. Student Count:', resStudents.rows[0].count);
        } catch (e) { console.log('3. Student Table Error:', e.message); }

        // Count Schedule
        try {
            const resSched = await client.query('SELECT COUNT(*) FROM student_weekly_schedule');
            console.log('4. Schedule Count:', resSched.rows[0].count);
        } catch (e) { console.log('4. Schedule Table Error:', e.message); }

        client.release();
    } catch (err) {
        console.error('CRITICAL DATABASE ERROR:', err);
    } finally {
        pool.end();
        console.log('--- DB DIAGNOSTIC END ---');
    }
}

testConnection();
