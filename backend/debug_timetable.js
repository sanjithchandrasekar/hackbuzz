
const mysql = require('mysql2/promise');
require('dotenv').config();

// Define timetable lookup locally to test
const TIMETABLES_YEAR_III = {
    'A': { 'Monday-1': 'CD' },
    'B': { 'Monday-1': 'ML' },
    'C': { 'Monday-1': 'Devops' },
    'D': { 'Monday-1': 'ML' }
};

async function check() {
    console.log('--- Timetable Logic Check ---');
    const pool = mysql.createPool({
        host: process.env.DB_HOST || 'localhost',
        user: process.env.DB_USER || 'root',
        password: process.env.DB_PASSWORD || 'root',
        database: process.env.DB_NAME || 'attendance_db',
        waitForConnections: true,
        connectionLimit: 10,
        queueLimit: 0
    });

    try {
        // Query some students with various years/sections
        const [rows] = await pool.execute(`
            SELECT student_id, first_name, last_name, year, section 
            FROM students 
            WHERE year LIKE '%3%' OR year LIKE '%III%' OR year = 'Three'
            LIMIT 5
        `);

        console.log(`Found ${rows.length} relevant students.`);

        for (const student of rows) {
            console.log('\n-----------------------------------');
            console.log(`Checking Student: ${student.student_id} (${student.first_name})`);
            console.log(`Raw Year: '${student.year}' (Type: ${typeof student.year})`);
            console.log(`Raw Section: '${student.section}' (Type: ${typeof student.section})`);

            const year = (student.year || '').toString().toUpperCase();
            const section = (student.section || '').toUpperCase();

            console.log(`Normalized -> Year: '${year}', Section: '${section}'`);

            const isYearMatch = (year === 'III' || year === '3' || year === 'THIRD');
            console.log(`Is Year Match? ${isYearMatch}`);

            const hasTimetable = !!TIMETABLES_YEAR_III[section];
            console.log(`Has Timetable for Section '${section}'? ${hasTimetable}`);

            if (isYearMatch && hasTimetable) {
                console.log('SUCCESS: Timetable would be returned.');
            } else {
                console.log('FAILURE: Timetable NOT returned.');
                if (!isYearMatch) console.log(' -> Reason: Year mismatch');
                if (!hasTimetable) console.log(` -> Reason: Section '${section}' not in [${Object.keys(TIMETABLES_YEAR_III).join(', ')}]`);
            }
        }

    } catch (e) {
        console.error(e);
    } finally {
        pool.end();
    }
}

check();
