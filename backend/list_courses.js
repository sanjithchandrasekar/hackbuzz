
const mysql = require('mysql2/promise');
require('dotenv').config();

const config = {
    host: process.env.DB_HOST || 'localhost',
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
    database: process.env.DB_NAME || 'attendance_system'
};

console.log('Connecting with config:', { ...config, password: '***' });

(async () => {
    try {
        const conn = await mysql.createConnection(config);
        const [rows] = await conn.execute('SELECT * FROM courses');
        console.log('COURSES FOUND:', rows.length);
        rows.forEach(r => console.log(`${r.course_id}: ${r.course_name}`));
        await conn.end();
    } catch (err) {
        console.error('ERROR:', err.message);
    }
})();
