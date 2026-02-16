require('dotenv').config();
const { Pool } = require('pg');

const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: {
        rejectUnauthorized: false
    }
});

async function fixSections() {
    try {
        console.log('\n=== FIXING YEAR II SECTIONS C & D ===\n');
        
        // Show current state
        console.log('CURRENT STATE:');
        const before = await pool.query(
            `SELECT section, COUNT(*) as count 
             FROM students 
             WHERE year = 'II' AND section IN ('C', 'D', 'F')
             GROUP BY section 
             ORDER BY section`
        );
        before.rows.forEach(r => {
            console.log(`  Section ${r.section}: ${r.count} students`);
        });
        console.log();
        
        // Move students 213-239 from C to D
        console.log('Moving 24CSR213-239 from Section C to Section D...');
        const move1 = await pool.query(
            `UPDATE students 
             SET section = 'D' 
             WHERE year = 'II' 
               AND section = 'C'
               AND student_id >= '24CSR213' 
               AND student_id <= '24CSR239'`
        );
        console.log(`✓ Moved ${move1.rowCount} students to Section D\n`);
        
        // Move students 333-358 from C to F
        console.log('Moving 24CSR333-358 from Section C to Section F...');
        const move2 = await pool.query(
            `UPDATE students 
             SET section = 'F' 
             WHERE year = 'II' 
               AND section = 'C'
               AND student_id >= '24CSR333' 
               AND student_id <= '24CSR358'`
        );
        console.log(`✓ Moved ${move2.rowCount} students to Section F\n`);
        
        // Show new state
        console.log('NEW STATE:');
        const after = await pool.query(
            `SELECT section, COUNT(*) as count 
             FROM students 
             WHERE year = 'II' AND section IN ('C', 'D', 'F')
             GROUP BY section 
             ORDER BY section`
        );
        after.rows.forEach(r => {
            console.log(`  Section ${r.section}: ${r.count} students`);
        });
        console.log();
        
        // Verify CSR distribution
        console.log('=== VERIFICATION - CSR DISTRIBUTION ===\n');
        const verify = await pool.query(
            `SELECT section, 
                    MIN(student_id) as min_roll, 
                    MAX(student_id) as max_roll, 
                    COUNT(*) as count 
             FROM students 
             WHERE year = 'II' AND student_id LIKE '24CSR%' 
             GROUP BY section 
             ORDER BY section`
        );
        verify.rows.forEach(r => {
            console.log(`Section ${r.section}: ${r.count} CSR students (${r.min_roll} - ${r.max_roll})`);
        });
        
        console.log('\n✅ Year II Sections C, D, and F have been properly separated!\n');
        
    } catch (error) {
        console.error('Error:', error.message);
        console.error(error);
    } finally {
        await pool.end();
    }
}

fixSections();
