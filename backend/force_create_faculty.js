require('dotenv').config();
const mysql = require('mysql2/promise');

async function forceCreate() {
    console.log('Connecting to database...');
    try {
        const connection = await mysql.createConnection({
            host: process.env.DB_HOST || 'localhost',
            user: process.env.DB_USER || 'root',
            password: process.env.DB_PASSWORD || '',
            database: process.env.DB_NAME || 'attendance_system'
        });

        console.log('Executing CREATE TABLE IF NOT EXISTS faculty...');
        await connection.execute(`
            CREATE TABLE IF NOT EXISTS faculty (
                faculty_id VARCHAR(20) PRIMARY KEY,
                name VARCHAR(100) NOT NULL,
                email VARCHAR(100) NOT NULL UNIQUE,
                department VARCHAR(50) NOT NULL,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                INDEX idx_department (department)
            ) ENGINE=InnoDB;
        `);
        console.log('SUCCESS: Faculty table created/verified.');
        await connection.end();
    } catch (err) {
        console.error('FAILURE:', err);
    }
}

forceCreate();
