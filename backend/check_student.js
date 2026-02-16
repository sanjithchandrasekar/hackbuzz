
const mysql = require('mysql2/promise');
const xlsx = require('xlsx');
const fs = require('fs');
require('dotenv').config();

const ROLL = '23CSR125';
const EXCEL_FILE = 'D:\\Attendance1\\Nominal Roll-2025-2026_Even_Sem.xls';

const logFile = 'check_student_log.txt';
fs.writeFileSync(logFile, '');

const log = (msg) => {
    console.log(msg);
    try {
        fs.appendFileSync(logFile, (typeof msg === 'object' ? JSON.stringify(msg, null, 2) : msg) + '\n');
    } catch (e) { }
};

async function run() {
    log('--- Checking DB ---');
    try {
        const pool = mysql.createPool({
            host: process.env.DB_HOST || 'localhost',
            user: process.env.DB_USER || 'root',
            password: process.env.DB_PASSWORD || '',
            database: process.env.DB_NAME || 'attendance_system'
        });
        const [rows] = await pool.execute('SELECT * FROM students WHERE student_id = ?', [ROLL]);
        log(`DB SEARCH RESULT: ${rows.length} records found.`);
        log(rows);
        await pool.end();
    } catch (e) { log('DB Error: ' + e.message); }

    log('\n--- Checking Excel ---');
    try {
        if (!fs.existsSync(EXCEL_FILE)) {
            log('Excel file not found!');
            return;
        }
        const wb = xlsx.readFile(EXCEL_FILE);
        const sheet = wb.Sheets[wb.SheetNames[0]];
        const data = xlsx.utils.sheet_to_json(sheet, { header: 1 });
        log(`Excel Loaded. ${data.length} rows.`);

        // Header scan
        log('Row 0: ' + JSON.stringify(data[0]));
        log('Row 1: ' + JSON.stringify(data[1]));

        let found = false;
        data.forEach((row, idx) => {
            const str = JSON.stringify(row).toUpperCase();
            if (str.includes(ROLL)) {
                log(`FOUND IN EXCEL AT ROW ${idx}: ${JSON.stringify(row)}`);
                found = true;
            }
        });
        if (!found) log('NOT FOUND IN EXCEL.');
    } catch (e) { log('Excel Error: ' + e.message); }
}
run();
