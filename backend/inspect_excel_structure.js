const xlsx = require('xlsx');

try {
    const file = 'D:\\Attendance1\\Nominal Roll-2025-2026_Even_Sem.xls';
    const wb = xlsx.readFile(file);
    const sheetName = wb.SheetNames[0];
    const sheet = wb.Sheets[sheetName];
    const data = xlsx.utils.sheet_to_json(sheet, { header: 1 });

    console.log(`Sheet Name: ${sheetName}`);
    console.log(`Total Rows: ${data.length}`);

    console.log('--- First 5 Rows ---');
    for (let i = 0; i < 5; i++) {
        console.log(`Row ${i}:`, JSON.stringify(data[i]));
    }
} catch (e) {
    console.error(e);
}
