
const fs = require('fs');
const file = 'D:\\Attendance1\\Nominal Roll-2025-2026_Even_Sem.xls';
if (!fs.existsSync(file)) { console.log('File not found'); process.exit(1); }

try {
    const buf = fs.readFileSync(file);
    let str = '';
    // simple ascii extraction
    for (let i = 0; i < buf.length; i++) {
        const b = buf[i];
        if (b >= 32 && b <= 126) str += String.fromCharCode(b);
        else str += ' ';
    }

    const target = '23CSR125';
    const idx = str.indexOf(target);

    if (idx !== -1) {
        console.log('FOUND ID!');
        console.log('CONTEXT (MetaData/Strings):');
        console.log(str.substring(Math.max(0, idx - 200), Math.min(str.length, idx + 200)));
    } else {
        console.log('ID NOT FOUND IN STRINGS');
        // Try searching for 'CSR' generally
        const first = str.indexOf('CSR');
        console.log('First CSR found at:', first);
        if (first !== -1) console.log(str.substring(first - 50, first + 100));
    }
} catch (e) { console.log(e); }
