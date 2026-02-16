require('dotenv').config();
const { Pool } = require('pg');

const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: {
        rejectUnauthorized: false
    }
});

async function checkStudents() {
    try {
        console.log('Checking students table...');
        
        // Count total students
        const countResult = await pool.query('SELECT COUNT(*) as count FROM students');
        console.log(`Total students: ${countResult.rows[0].count}`);
        
        // Get sample students
        const studentsResult = await pool.query('SELECT student_id, first_name, last_name, department, year, section FROM students LIMIT 5');
        console.log('\nSample students:');
        studentsResult.rows.forEach(s => {
            console.log(`- ${s.student_id}: ${s.first_name} ${s.last_name} (${s.department}, Year ${s.year}, Section ${s.section})`);
        });
        
        await pool.end();
    } catch (error) {
        console.error('Error:', error.message);
        process.exit(1);
    }
}

checkStudents();
