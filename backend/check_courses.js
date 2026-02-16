require('dotenv').config();
const { Pool } = require('pg');

const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: {
        rejectUnauthorized: false
    }
});

async function checkCourses() {
    try {
        console.log('Checking courses for Year II CSE...');
        
        // Get all courses
        const result = await pool.query(`
            SELECT course_id, course_name, department 
            FROM courses 
            WHERE is_active = true 
            ORDER BY course_id
        `);
        
        console.log(`\nTotal courses: ${result.rows.length}\n`);
        
        console.log('All courses:');
        result.rows.forEach(c => {
            console.log(`  ${c.course_id}: ${c.course_name} (${c.department || 'N/A'})`);
        });
        
        // Check for DBMS specifically
        const dbmsResult = await pool.query(`
            SELECT * FROM courses WHERE course_name ILIKE '%DBMS%' OR course_id LIKE '%301%'
        `);
        
        console.log(`\n\nDBMS courses found: ${dbmsResult.rows.length}`);
        dbmsResult.rows.forEach(c => {
            console.log(`  ${c.course_id}: ${c.course_name}`);
        });
        
        await pool.end();
    } catch (error) {
        console.error('Error:', error.message);
        process.exit(1);
    }
}

checkCourses();
