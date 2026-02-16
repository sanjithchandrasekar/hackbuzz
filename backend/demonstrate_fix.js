require('dotenv').config();
const { Pool } = require('pg');

const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: {
        rejectUnauthorized: false
    }
});

async function demonstrateFix() {
    try {
        console.log('\n╔══════════════════════════════════════════════════════════════╗');
        console.log('║  DEMONSTRATING PROPER vs SHUFFLED ORDERING                  ║');
        console.log('╚══════════════════════════════════════════════════════════════╝\n');
        
        const year = 'II';
        const section = 'D';
        
        console.log('❌ CURRENT (SHUFFLED) - Simple ORDER BY student_id:\n');
        
        const shuffled = await pool.query(
            `SELECT student_id
             FROM students 
             WHERE year = $1 AND section = $2
             ORDER BY student_id
             LIMIT 10`,
            [year, section]
        );
        
        shuffled.rows.forEach((s, i) => {
            const type = s.student_id.includes('CSL') ? '(Lateral)' : '(Regular)';
            console.log(`  ${i + 1}. ${s.student_id} ${type}`);
        });
        console.log('  ... (CSL students appear FIRST because L < R alphabetically)');
        
        console.log('\n✅ PROPER - ORDER BY with CSR first, then CSL:\n');
        
        const proper = await pool.query(
            `SELECT student_id
             FROM students 
             WHERE year = $1 AND section = $2
             ORDER BY 
               CASE 
                 WHEN student_id LIKE '%CSR%' THEN 1
                 WHEN student_id LIKE '%CSL%' THEN 2
                 ELSE 3
               END,
               student_id
             LIMIT 10`,
            [year, section]
        );
        
        proper.rows.forEach((s, i) => {
            const type = s.student_id.includes('CSL') ? '(Lateral)' : '(Regular)';
            console.log(`  ${i + 1}. ${s.student_id} ${type}`);
        });
        console.log('  ... (CSR students appear FIRST as expected)');
        
        console.log('\n\n=== FIX REQUIRED ===');
        console.log('Update all database queries to use proper ORDER BY:');
        console.log('');
        console.log('  ORDER BY ');
        console.log('    CASE ');
        console.log("      WHEN student_id LIKE '%CSR%' THEN 1");
        console.log("      WHEN student_id LIKE '%CSL%' THEN 2");
        console.log('      ELSE 3');
        console.log('    END,');
        console.log('    student_id');
        console.log('');
        console.log('This ensures regular students (CSR) always appear before');
        console.log('lateral entry students (CSL) in class lists.\n');
        
    } catch (error) {
        console.error('Error:', error.message);
    } finally {
        await pool.end();
    }
}

demonstrateFix();
