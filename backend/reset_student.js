const fs = require('fs');
const path = require('path');

const logFile = path.join(__dirname, 'reset_debug.log');
function log(msg) {
    fs.appendFileSync(logFile, msg + '\n');
    console.log(msg);
}

log('Script started at ' + new Date().toISOString());

try {
    const mysql = require('mysql2/promise');
    log('Loaded mysql2');

    require('dotenv').config();
    log('Loaded dotenv');

    const dbConfig = {
        host: process.env.DB_HOST || 'localhost',
        user: process.env.DB_USER || 'root',
        password: process.env.DB_PASSWORD || '',
        database: process.env.DB_NAME || 'attendance_system'
    };

    const studentId = (process.argv[2] ? process.argv[2] : '24CSR277').toUpperCase();
    log(`Target Student: ${studentId}`);

    async function run() {
        let connection;
        try {
            log('Connecting to database...');
            connection = await mysql.createConnection(dbConfig);
            log('Connected successfully.');

            // 1. Delete Enrollments
            const [enrollRes] = await connection.execute(
                'DELETE FROM student_enrollment WHERE student_id = ?',
                [studentId]
            );
            log(`Deleted ${enrollRes.affectedRows} enrollments.`);

            // 2. Delete Schedule
            const [schedRes] = await connection.execute(
                'DELETE FROM student_weekly_schedule WHERE student_id = ?',
                [studentId]
            );
            log(`Deleted ${schedRes.affectedRows} schedule slots.`);

            log('Reset Complete.');
            process.exit(0);

        } catch (err) {
            log(`ERROR: ${err.message}`);
            process.exit(1);
        } finally {
            if (connection) await connection.end();
        }
    }

    run();

} catch (e) {
    log(`CRITICAL ERROR: ${e.message}`);
    process.exit(1);
}
