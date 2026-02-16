require('dotenv').config();
const mysql = require('mysql2/promise');

async function migrateFaculty() {
    const connection = await mysql.createConnection({
        host: process.env.DB_HOST || 'localhost',
        user: process.env.DB_USER || 'root',
        password: process.env.DB_PASSWORD || '',
        database: process.env.DB_NAME || 'attendance_system'
    });

    console.log('Connected to database...');

    try {
        // Check if faculty table exists
        const [tables] = await connection.execute("SHOW TABLES LIKE 'faculty'");

        if (tables.length === 0) {
            console.log('Creating faculty table...');
            await connection.execute(`
                CREATE TABLE faculty (
                    faculty_id VARCHAR(20) PRIMARY KEY,
                    name VARCHAR(100) NOT NULL,
                    email VARCHAR(100) NOT NULL UNIQUE,
                    department VARCHAR(50) NOT NULL,
                    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                    INDEX idx_department (department)
                ) ENGINE=InnoDB;
            `);
            console.log('Faculty table created successfully.');
        } else {
            console.log('Faculty table already exists.');
        }

    } catch (err) {
        console.error('Migration failed:', err);
    } finally {
        await connection.end();
    }
}

migrateFaculty();
