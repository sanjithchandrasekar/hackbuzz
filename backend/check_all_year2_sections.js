require('dotenv').config();
const { Pool } = require('pg');

const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: {
        rejectUnauthorized: false
    }
});

async function checkAllSections() {
    try {
        console.log('\n=== YEAR II CSR DISTRIBUTION ACROSS ALL SECTIONS ===\n');
        
        const result = await pool.query(
            `SELECT section, 
                    MIN(student_id) as min_roll, 
                    MAX(student_id) as max_roll, 
                    COUNT(*) as count 
             FROM students 
             WHERE year = 'II' AND student_id LIKE '24CSR%' 
             GROUP BY section 
             ORDER BY section`
        );
        
        result.rows.forEach(row => {
            console.log(`Section ${row.section}: ${row.count} students (${row.min_roll} - ${row.max_roll})`);
        });
        
        const total = result.rows.reduce((sum, row) => sum + parseInt(row.count), 0);
        console.log(`\nTotal CSR students: ${total}\n`);
        
        // Also check CSL distribution
        const cslResult = await pool.query(
            `SELECT section, 
                    MIN(student_id) as min_roll, 
                    MAX(student_id) as max_roll, 
                    COUNT(*) as count 
             FROM students 
             WHERE year = 'II' AND student_id LIKE '24CSL%' 
             GROUP BY section 
             ORDER BY section`
        );
        
        if (cslResult.rows.length > 0) {
            console.log('=== YEAR II CSL (LATERAL) DISTRIBUTION ===\n');
            cslResult.rows.forEach(row => {
                console.log(`Section ${row.section}: ${row.count} students (${row.min_roll} - ${row.max_roll})`);
            });
        }
        
    } catch (error) {
        console.error('Error:', error.message);
    } finally {
        await pool.end();
    }
}

checkAllSections();
