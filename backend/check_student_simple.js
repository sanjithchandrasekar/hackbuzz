
const mysql = require('mysql2/promise');
const xlsx = require('xlsx');
const fs = require('fs');
require('dotenv').config();

const ROLL = '23CSR125';
const EXCEL_FILE = 'D:\\Attendance1\\Nominal Roll-2025-2026_Even_Sem.xls';

async function run() {
    console.log('--- Checking DB ---');
    try {
        const pool = mysql.createPool({
            host: process.env.DB_HOST || 'localhost',
            user: process.env.DB_USER || 'root',
            password: process.env.DB_PASSWORD || '',
            database: process.env.DB_NAME || 'attendance_system'
        });
        const [rows] = await pool.execute('SELECT * FROM students WHERE student_id = ?', [ROLL]);
        console.log(`DB SEARCH RESULT: ${rows.length} records found.`);
        console.log(rows);
        await pool.end();
    } catch (e) { console.log('DB Error:', e.message); }

    console.log('\n--- Checking Excel ---');
    try {
        if (!fs.existsSync(EXCEL_FILE)) {
            console.log('Excel file not found!');
            return;
        }
        const wb = xlsx.readFile(EXCEL_FILE);
        const sheet = wb.Sheets[wb.SheetNames[0]];
        const data = xlsx.utils.sheet_to_json(sheet, { header: 1 });
        console.log(`Excel Loaded. ${data.length} rows.`);

        // Header scan
        console.log('Row 0:', data[0]);
        console.log('Row 1:', data[1]);

        let found = false;
        data.forEach((row, idx) => {
            const str = JSON.stringify(row).toUpperCase();
            if (str.includes(ROLL)) {
                console.log(`FOUND IN EXCEL AT ROW ${idx}:`, row);
                found = true;
            }
        });
        if (!found) console.log('NOT FOUND IN EXCEL.');
    } catch (e) { console.log('Excel Error:', e.message); }
}
run();
