require('dotenv').config();
const { Pool } = require('pg');

const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: {
        rejectUnauthorized: false
    }
});

async function fixCSLPlacement() {
    try {
        console.log('\n╔═══════════════════════════════════════════════════════════╗');
        console.log('║  FIXING CSL LATERAL ENTRY STUDENT PLACEMENT              ║');
        console.log('╚═══════════════════════════════════════════════════════════╝\n');
        
        const years = ['II', 'III', 'IV'];
        let totalMoved = 0;
        
        for (const year of years) {
            console.log(`\n--- YEAR ${year} ---`);
            
            // Show before state
            const before = await pool.query(
                `SELECT section, 
                        COUNT(CASE WHEN student_id LIKE '%CSL%' THEN 1 END) as csl_count
                 FROM students 
                 WHERE year = $1
                 GROUP BY section 
                 HAVING COUNT(CASE WHEN student_id LIKE '%CSL%' THEN 1 END) > 0
                 ORDER BY section`,
                [year]
            );
            
            console.log('Current CSL distribution:');
            before.rows.forEach(s => {
                console.log(`  Section ${s.section}: ${s.csl_count} CSL students`);
            });
            
            // Move all CSL students to Section D
            const moveResult = await pool.query(
                `UPDATE students 
                 SET section = 'D' 
                 WHERE year = $1 
                   AND student_id LIKE '%CSL%'
                   AND section != 'D'
                 RETURNING student_id`,
                [year]
            );
            
            console.log(`\n✓ Moved ${moveResult.rowCount} CSL students to Section D`);
            totalMoved += moveResult.rowCount;
            
            // Show after state
            const after = await pool.query(
                `SELECT section, COUNT(*) as total,
                        COUNT(CASE WHEN student_id LIKE '%CSR%' THEN 1 END) as csr_count,
                        COUNT(CASE WHEN student_id LIKE '%CSL%' THEN 1 END) as csl_count
                 FROM students 
                 WHERE year = $1 AND section = 'D'
                 GROUP BY section`,
                [year]
            );
            
            if (after.rows.length > 0) {
                const d = after.rows[0];
                console.log(`\nSection D now has:`);
                console.log(`  CSR: ${d.csr_count} students`);
                console.log(`  CSL: ${d.csl_count} students (lateral entry)`);
                console.log(`  Total: ${d.total} students`);
            }
        }
        
        console.log('\n\n╔═══════════════════════════════════════════════════════════╗');
        console.log('║  FIX COMPLETED SUCCESSFULLY                              ║');
        console.log('╚═══════════════════════════════════════════════════════════╝');
        console.log(`\nTotal ${totalMoved} CSL students moved to their respective Section D`);
        console.log('\nAll lateral entry students are now properly organized in Section D');
        console.log('for easier class management and attendance tracking.\n');
        
    } catch (error) {
        console.error('Error:', error.message);
        console.error(error);
    } finally {
        await pool.end();
    }
}

fixCSLPlacement();
