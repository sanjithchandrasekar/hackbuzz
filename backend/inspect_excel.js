
const fs = require('fs');

const file = 'D:\\Attendance1\\Nominal Roll-2025-2026_Even_Sem.xls';
const logFile = 'D:\\Attendance1\\backend\\excel_columns.txt'; // Absolute path just in case

// Clear log
fs.writeFileSync(logFile, '');

const log = (msg) => {
    console.log(msg); // Keep console just in case
    try {
        fs.appendFileSync(logFile, (typeof msg === 'object' ? JSON.stringify(msg, null, 2) : msg) + '\n');
    } catch (e) { }
};

try {
    const xlsx = require('xlsx');
    if (!fs.existsSync(file)) {
        log('File not found: ' + file);
        process.exit(1);
    }

    const workbook = xlsx.readFile(file);
    const sheetName = workbook.SheetNames[0];
    const sheet = workbook.Sheets[sheetName];
    // Convert to JSON array of arrays (header: 1)
    const data = xlsx.utils.sheet_to_json(sheet, { header: 1 });

    log('SHEET NAME: ' + sheetName);
    log('TOTAL ROWS: ' + data.length);
    if (data.length > 0) {
        log('--- HEADERS (Row 0) ---');
        log(data[0]);
        log('--- ROW 1 ---');
        log(data[1]);
        log('--- ROW 2 ---');
        log(data[2]);
        log('--- ROW 3 ---');
        log(data[3]);
        log('--- ROW 4 ---');
        log(data[4]);

        // Find header row specifically
        // Sometimes row 0 is title, row 1 is header.
        // I'll scan first 10 rows for "Name" or "Roll No"
        let headerRowIdx = -1;
        for (let i = 0; i < Math.min(10, data.length); i++) {
            const row = data[i] || [];
            const rowStr = JSON.stringify(row).toLowerCase();
            if (rowStr.includes('roll') || rowStr.includes('name') || rowStr.includes('reg') || rowStr.includes('student')) {
                log('FOUND HEADER CANDIDATE AT ROW ' + i);
                log(row);
            }
        }
    }
} catch (e) {
    log('ERROR: ' + e.message);
    if (e.code === 'MODULE_NOT_FOUND') {
        log('Please run: npm install xlsx');
    }
}
