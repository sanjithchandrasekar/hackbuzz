
const fs = require('fs');
const mysql = require('mysql2/promise');
require('dotenv').config();

const statusFile = 'import_status.txt';
fs.writeFileSync(statusFile, 'RUNNING...');

async function run() {
    try {
        let xlsx;
        try { xlsx = require('xlsx'); } catch (e) { throw new Error('xlsx module missing'); }

        const file = 'D:\\Attendance1\\Nominal Roll-2025-2026_Even_Sem.xls';
        if (!fs.existsSync(file)) throw new Error('Excel file not found');

        const wb = xlsx.readFile(file);
        const sheet = wb.Sheets[wb.SheetNames[0]];
        const data = xlsx.utils.sheet_to_json(sheet, { header: 1 });

        // Header Detection
        let rollIdx = -1, nameIdx = -1, secIdx = -1, deptIdx = -1, yearIdx = -1;
        let startRow = 0;

        for (let i = 0; i < Math.min(20, data.length); i++) {
            const row = (data[i] || []).map(c => String(c).toLowerCase());
            if (rollIdx === -1) rollIdx = row.findIndex(c => c.includes('roll') || c.includes('reg') || c.includes('register'));
            if (nameIdx === -1) nameIdx = row.findIndex(c => c.includes('name') || c.includes('student'));
            if (secIdx === -1) secIdx = row.findIndex(c => c.includes('sec') || c.includes('class'));
        }

        if (rollIdx === -1) {
            rollIdx = 1; nameIdx = 2; secIdx = -1;
            startRow = 5;
        } else {
            startRow = startRow + 1; // Skip header
        }

        const pool = mysql.createPool({
            host: process.env.DB_HOST || 'localhost',
            user: process.env.DB_USER || 'root',
            password: process.env.DB_PASSWORD || '',
            database: process.env.DB_NAME || 'attendance_system',
            waitForConnections: true,
            connectionLimit: 10
        });

        const connection = await pool.getConnection();
        let count = 0;

        try {
            for (let i = startRow; i < data.length; i++) {
                const row = data[i];
                if (!row || row.length === 0) continue;

                const rollNo = String(row[rollIdx] || '').trim();
                const rawName = String(row[nameIdx] || '').trim();
                let section = secIdx !== -1 ? String(row[secIdx] || '').trim() : 'E';

                if (!rollNo || rollNo.length < 5 || !rawName) continue;

                const parts = rawName.split(' ');
                const cleanParts = parts.filter(p => p.trim().length > 0);
                let firstName = cleanParts[0] || rawName;
                let lastName = cleanParts.slice(1).join(' ') || '.';

                let dept = 'CSE';
                if (rollNo.toUpperCase().includes('IT')) dept = 'IT';
                if (rollNo.toUpperCase().includes('EC')) dept = 'ECE';
                if (rollNo.toUpperCase().includes('EE')) dept = 'EEE';

                let year = 'II';

                await connection.execute(`
                    INSERT INTO students (student_id, first_name, last_name, department, year, section, email)
                    VALUES (?, ?, ?, ?, ?, ?, ?)
                    ON DUPLICATE KEY UPDATE 
                        first_name=VALUES(first_name), 
                        last_name=VALUES(last_name),
                        department=VALUES(department),
                        year=VALUES(year),
                        section=VALUES(section)
                `, [rollNo, firstName, lastName, dept, year, section, rollNo + '@student.edu']);
                count++;
            }
        } finally {
            connection.release();
            await pool.end();
        }

        fs.writeFileSync(statusFile, 'SUCCESS: Processed ' + count + ' students');

    } catch (e) {
        fs.writeFileSync(statusFile, 'ERROR: ' + e.message);
        console.error(e);
        process.exit(1);
    }
}

run();
