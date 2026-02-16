
const fs = require('fs');
const mysql = require('mysql2/promise');
require('dotenv').config();

const statusFile = 'debug_status.txt';
fs.writeFileSync(statusFile, 'STARTING...');

async function run() {
    try {
        let xlsx;
        try { xlsx = require('xlsx'); } catch (e) { throw new Error('xlsx module missing: ' + e.message); }

        const file = 'D:\\Attendance1\\Nominal Roll-2025-2026_Even_Sem.xls';
        if (!fs.existsSync(file)) throw new Error('File not found: ' + file);

        const wb = xlsx.readFile(file);
        const sheet = wb.Sheets[wb.SheetNames[0]];
        const data = xlsx.utils.sheet_to_json(sheet, { header: 1 });

        console.log('ROWS: ' + data.length);
        fs.appendFileSync(statusFile, '\nROWS: ' + data.length);

        const pool = mysql.createPool({
            host: process.env.DB_HOST || 'localhost',
            user: process.env.DB_USER || 'root',
            password: process.env.DB_PASSWORD || '',
            database: process.env.DB_NAME || 'attendance_system'
        });

        // Insert just one 23CSR125 if found in Excel
        // Or confirm it exists
        // (This script is just checking headers and count)

        let headers = [];
        if (data.length > 0) headers = data[0];
        console.log('HEADERS: ' + JSON.stringify(headers));
        fs.appendFileSync(statusFile, '\nHEADERS: ' + JSON.stringify(headers));

        await pool.end();
        fs.appendFileSync(statusFile, '\nDONE.');

    } catch (e) {
        console.error(e);
        fs.appendFileSync(statusFile, '\nERROR: ' + e.message);
    }
}
run();
