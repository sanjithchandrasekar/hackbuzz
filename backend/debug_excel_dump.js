
const xlsx = require('xlsx');

const FILE_PATH = 'D:\\Attendance1\\Nominal Roll-2025-2026_Even_Sem.xls';
const wb = xlsx.readFile(FILE_PATH);

function dumpSheet(name) {
    console.log(`\n--- DUMPING SHEET: ${name} ---`);
    const sheet = wb.Sheets[name];
    if (!sheet) {
        console.log('Sheet not found');
        return;
    }
    const data = xlsx.utils.sheet_to_json(sheet, { header: 1 });
    // Dump first 10 rows
    for (let i = 0; i < Math.min(15, data.length); i++) {
        console.log(`[${i}]`, JSON.stringify(data[i]));
    }
}

dumpSheet('II CSE A');
dumpSheet('I ME');
