
const fs = require('fs');
const mysql = require('mysql2/promise');
require('dotenv').config();

const csvFile = 'D:\\Attendance1\\Nominal Roll-2025-2026_Even_Sem.csv';

async function run() {
    if (!fs.existsSync(csvFile)) {
        console.log('CSV file not found. Please save Excel as CSV first.');
        return;
    }

    const content = fs.readFileSync(csvFile, 'utf8');
    const lines = content.split('\n');
    console.log(`CSV Loaded. ${lines.length} lines.`);

    const pool = mysql.createPool({
        host: process.env.DB_HOST || 'localhost',
        user: process.env.DB_USER || 'root',
        password: process.env.DB_PASSWORD || '',
        database: process.env.DB_NAME || 'attendance_system'
    });

    let count = 0;
    try {
        const connection = await pool.getConnection();
        for (let i = 0; i < lines.length; i++) {
            const line = lines[i].trim();
            if (!line) continue;
            const cols = line.split(','); // simple CSV split

            // Find Roll No column
            // Need heuristic
            let roll = '', name = '', sec = 'E';

            // Assume format similar to spreadsheet
            // Col 1: Roll, Col 2: Name?
            if (cols.length > 2) {
                const c1 = cols[1].trim(); // Check 2nd col
                if (c1.toUpperCase().includes('CSR')) {
                    roll = c1;
                    name = cols[2].trim();
                } else if (cols[0].trim().toUpperCase().includes('CSR')) {
                    roll = cols[0].trim();
                    name = cols[1].trim();
                }
            }

            if (roll && roll.length > 5) {
                // Determine Dept/Year
                let dept = 'CSE';
                if (roll.includes('IT')) dept = 'IT';
                let year = 'II';

                // Name Split
                const parts = name.split(' ');
                const first = parts[0];
                const last = parts.slice(1).join(' ') || '.';

                await connection.execute(`
                    INSERT INTO students (student_id, first_name, last_name, department, year, section, email)
                    VALUES (?, ?, ?, ?, ?, ?, ?)
                    ON DUPLICATE KEY UPDATE first_name=VALUES(first_name), last_name=VALUES(last_name)
                `, [roll, first, last, dept, year, sec, roll + '@student.edu']);
                count++;
            }
        }
        connection.release();
    } catch (e) { console.log(e); }
    console.log(`Imported ${count} students from CSV.`);
    await pool.end();
}
run();
