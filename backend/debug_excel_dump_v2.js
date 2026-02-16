
const xlsx = require('xlsx');

const FILE_PATH = 'D:\\Attendance1\\Nominal Roll-2025-2026_Even_Sem.xls';
const wb = xlsx.readFile(FILE_PATH);

function dumpSheet(name) {
    console.log(`\n--- FULL ROW DUMP: ${name} ---`);
    const sheet = wb.Sheets[name];
    if (!sheet) {
        console.log('Sheet not found');
        return;
    }
    const data = xlsx.utils.sheet_to_json(sheet, { header: 1 });
    // Dump first 10 rows with indices
    for (let i = 0; i < Math.min(10, data.length); i++) {
        const row = data[i] || [];
        console.log(`Row ${i}:`, row.map((c, idx) => `[${idx}]: "${c}"`).join(' | '));
    }
}

dumpSheet('II CSE A');
dumpSheet('I ME');
