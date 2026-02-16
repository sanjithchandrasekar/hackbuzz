const mysql = require('mysql2/promise');

async function dumpBytes() {
    const conn = await mysql.createConnection({
        host: 'localhost',
        user: 'root',
        password: '1234',
        database: 'attendance_system'
    });

    try {
        const [rows] = await conn.execute("SELECT student_id, year, department, section FROM students WHERE student_id = '24CSL364'");
        if (rows.length > 0) {
            const s = rows[0];
            console.log("Student:", s.student_id);
            console.log("Year:", `'${s.year}'`, "Length:", b(s.year));
            console.log("Dept:", `'${s.department}'`, "Length:", b(s.department));
            console.log("Section:", `'${s.section}'`, "Length:", b(s.section));
        }
    } catch (e) { console.error(e); }
    finally { await conn.end(); }
}

function b(s) { return s ? s.length : 0; }
dumpBytes();
