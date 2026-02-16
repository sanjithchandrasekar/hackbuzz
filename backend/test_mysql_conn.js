const mysql = require('mysql2/promise');
const fs = require('fs');

async function run() {
    const config = {
        host: 'localhost',
        user: 'root', // Try root
        password: '', // Try empty password
        database: 'attendance_system' // Try default name
    };

    let log = '';
    const logFile = 'mysql_test_result.txt';

    try {
        log += `Attempting connection to ${config.host} user=${config.user} db=${config.database}...\n`;
        const conn = await mysql.createConnection(config);
        log += 'Connection SUCCESS!\n';

        const [rows] = await conn.execute('SHOW TABLES');
        log += `Tables found: ${rows.length}\n`;
        rows.forEach(r => log += `- ${Object.values(r)[0]}\n`);

        // Check students count
        try {
            const [sRows] = await conn.execute('SELECT count(*) as count FROM students');
            log += `Student count: ${sRows[0].count}\n`;
        } catch (e) {
            log += `Could not count students: ${e.message}\n`;
        }

        await conn.end();
    } catch (e) {
        log += `Connection FAILED: ${e.message}\n`;
    }

    fs.writeFileSync(logFile, log);
    console.log(log);
}

run();
