require('dotenv').config();
const mysql = require('mysql2/promise');

async function migrate() {
    const connection = await mysql.createConnection({
        host: process.env.DB_HOST || 'localhost',
        user: process.env.DB_USER || 'root',
        password: process.env.DB_PASSWORD || '',
        database: process.env.DB_NAME || 'attendance_system'
    });

    console.log('Connected to database...');

    try {
        // Check if columns exist
        const [columns] = await connection.execute("SHOW COLUMNS FROM students LIKE 'department'");

        if (columns.length === 0) {
            console.log('Adding new columns to students table...');
            await connection.execute("ALTER TABLE students ADD COLUMN department VARCHAR(50)");
            await connection.execute("ALTER TABLE students ADD COLUMN year VARCHAR(10)");
            await connection.execute("ALTER TABLE students ADD COLUMN class_name VARCHAR(50)");
            await connection.execute("ALTER TABLE students ADD COLUMN section VARCHAR(10)");
            console.log('Columns added successfully.');
        } else {
            console.log('Columns already exist.');
        }

    } catch (err) {
        console.error('Migration failed:', err);
    } finally {
        await connection.end();
    }
}

migrate();
