
require('dotenv').config();
const mysql = require('mysql2/promise');

const courses = [
    { id: 'CS304', name: 'Full Stack Development', dept: 'Computer Science' },
    { id: 'CS305', name: 'Design and Analysis of Algorithms', dept: 'Computer Science' },
    { id: 'CS306', name: 'Database Management Systems Laboratory', dept: 'Computer Science' },
    { id: 'CS307', name: 'Full Stack Development Laboratory', dept: 'Computer Science' },
    { id: 'CS308', name: 'Personal & Professional Factor', dept: 'Computer Science' },
    { id: 'CS309', name: 'Personal & Professional Factor Laboratory', dept: 'Computer Science' },
    { id: 'CS310', name: 'Personality Skills Training I', dept: 'Computer Science' },
    { id: 'CS311', name: 'Microprocessors', dept: 'Computer Science' },
    { id: 'CS312', name: 'Data Mining and Warehousing', dept: 'Computer Science' },
    { id: 'CS313', name: 'Computer Science Laboratory', dept: 'Computer Science' },
    { id: 'CS314', name: 'Skill and Personality Development', dept: 'Computer Science' },
    { id: 'CS315', name: 'Counseling', dept: 'Computer Science' },
    { id: 'CS316', name: 'Library', dept: 'Computer Science' }
];

async function seed() {
    const pool = mysql.createPool({
        host: process.env.DB_HOST || 'localhost',
        user: process.env.DB_USER || 'root',
        password: process.env.DB_PASSWORD || '',
        database: process.env.DB_NAME || 'attendance_system',
        waitForConnections: true,
        connectionLimit: 10,
        queueLimit: 0
    });

    try {
        const connection = await pool.getConnection();
        console.log('Connected to database.');

        for (const course of courses) {
            try {
                // Check if exists
                const [rows] = await connection.execute('SELECT course_id FROM courses WHERE course_id = ?', [course.id]);
                if (rows.length === 0) {
                    await connection.execute(
                        'INSERT INTO courses (course_id, course_name, department, credits, is_active) VALUES (?, ?, ?, ?, ?)',
                        [course.id, course.name, course.dept, 3, true]
                    );
                    console.log(`Inserted: ${course.name} (${course.id})`);
                } else {
                    console.log(`Skipped: ${course.name} (${course.id}) - Already exists`);
                }
            } catch (err) {
                console.error(`Error processing ${course.id}:`, err.message);
            }
        }

        connection.release();
    } catch (err) {
        console.error('Database connection failed:', err);
    } finally {
        await pool.end();
        console.log('Done.');
    }
}

seed();
