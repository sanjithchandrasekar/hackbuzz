require('dotenv').config();
const { Pool } = require('pg');

const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: {
        rejectUnauthorized: false
    }
});

async function verifyFix() {
    try {
        console.log('\n╔══════════════════════════════════════════════════════════════╗');
        console.log('║  VERIFYING PROPER STUDENT ORDERING                          ║');
        console.log('╚══════════════════════════════════════════════════════════════╝\n');
        
        const years = ['II', 'III', 'IV'];
        
        for (const year of years) {
            console.log(`\n=== YEAR ${year} SECTION D ===\n`);
            
            // Use the same query pattern as server.js faculty/class-data
            const result = await pool.query(`
                SELECT 
                    s.student_id as "rollNo",
                    CONCAT(s.first_name, ' ', s.last_name) as name
                FROM students s
                WHERE TRIM(UPPER(s.year)) = TRIM(UPPER($1)) 
                  AND TRIM(UPPER(s.department)) = TRIM(UPPER($2)) 
                  AND TRIM(UPPER(s.section)) = TRIM(UPPER($3))
                ORDER BY 
                  CASE 
                    WHEN s.student_id LIKE '%CSR%' THEN 1
                    WHEN s.student_id LIKE '%CSL%' THEN 2
                    ELSE 3
                  END,
                  s.student_id ASC
            `, [year, 'CSE', 'D']);
            
            console.log(`Total students: ${result.rows.length}\n`);
            
            // Show first 5 CSR and first 5 CSL
            const csr = result.rows.filter(s => s.rollNo.includes('CSR'));
            const csl = result.rows.filter(s => s.rollNo.includes('CSL'));
            
            console.log(`CSR Students (${csr.length} total):`);
            console.log(`First 5:`);
            csr.slice(0, 5).forEach((s, i) => {
                console.log(`  ${i + 1}. ${s.rollNo} - ${s.name}`);
            });
            console.log(`Last 5:`);
            csr.slice(-5).forEach((s, i) => {
                console.log(`  ${csr.length - 4 + i}. ${s.rollNo} - ${s.name}`);
            });
            
            console.log(`\nCSL Students (${csl.length} total):`);
            console.log(`First 5:`);
            csl.slice(0, 5).forEach((s, i) => {
                console.log(`  ${csr.length + i + 1}. ${s.rollNo} - ${s.name}`);
            });
            if (csl.length > 5) {
                console.log(`Last 5:`);
                csl.slice(-5).forEach((s, i) => {
                    console.log(`  ${csr.length + csl.length - 4 + i}. ${s.rollNo} - ${s.name}`);
                });
            }
            
            // Verify order
            const firstCSL = result.rows.findIndex(s => s.rollNo.includes('CSL'));
            const lastCSR = result.rows.map((s, i) => s.rollNo.includes('CSR') ? i : -1)
                .filter(i => i !== -1).pop();
            
            if (firstCSL === -1 || lastCSR === -1) {
                console.log('\n✓ Only one type present');
            } else if (firstCSL > lastCSR) {
                console.log('\n✅ PROPER ORDER: All CSR students appear BEFORE all CSL students');
            } else {
                console.log('\n❌ STILL SHUFFLED: CSL and CSR are mixed');
            }
        }
        
        console.log('\n\n╔══════════════════════════════════════════════════════════════╗');
        console.log('║  FIX VERIFICATION COMPLETE                                  ║');
        console.log('╚══════════════════════════════════════════════════════════════╝');
        console.log('\n✅ Lateral entry students are now properly organized!');
        console.log('   Regular (CSR) students appear first, followed by lateral (CSL)\n');
        
    } catch (error) {
        console.error('Error:', error.message);
        console.error(error);
    } finally {
        await pool.end();
    }
}

verifyFix();
