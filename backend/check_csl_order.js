require('dotenv').config();
const { Pool } = require('pg');

const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: {
        rejectUnauthorized: false
    }
});

async function checkCSLOrder() {
    try {
        console.log('\n=== CHECKING CSL STUDENT ORDER IN SECTION D ===\n');
        
        const years = ['II', 'III', 'IV'];
        
        for (const year of years) {
            console.log(`\n--- YEAR ${year} SECTION D ---`);
            
            // Get all students in Section D
            const result = await pool.query(
                `SELECT student_id, first_name, last_name
                 FROM students 
                 WHERE year = $1 AND section = 'D'
                 ORDER BY student_id`,
                [year]
            );
            
            console.log(`\nAll students (${result.rows.length} total):\n`);
            
            // Group by type
            const csr = [];
            const csl = [];
            
            result.rows.forEach(s => {
                if (s.student_id.includes('CSR')) {
                    csr.push(s);
                } else if (s.student_id.includes('CSL')) {
                    csl.push(s);
                }
            });
            
            console.log(`CSR Students (${csr.length}):`);
            csr.forEach((s, i) => {
                if (i < 5 || i >= csr.length - 5) {
                    console.log(`  ${s.student_id} - ${s.first_name} ${s.last_name}`);
                } else if (i === 5) {
                    console.log(`  ... (${csr.length - 10} more) ...`);
                }
            });
            
            console.log(`\nCSL Students (${csl.length}):`);
            csl.forEach(s => {
                console.log(`  ${s.student_id} - ${s.first_name} ${s.last_name}`);
            });
            
            // Check if they're mixed or separated
            const firstCSL = result.rows.findIndex(s => s.student_id.includes('CSL'));
            const lastCSR = result.rows.map((s, i) => s.student_id.includes('CSR') ? i : -1)
                .filter(i => i !== -1)
                .pop();
            
            if (firstCSL < lastCSR) {
                console.log('\n⚠️  WARNING: CSL and CSR students are MIXED (shuffled)');
                console.log(`   First CSL at position ${firstCSL + 1}, Last CSR at position ${lastCSR + 1}`);
            } else {
                console.log('\n✓ CSL students are properly grouped after CSR students');
            }
        }
        
        console.log('\n\n=== ISSUE ANALYSIS ===');
        console.log('When sorted alphabetically by student_id:');
        console.log('  - CSL roll numbers (359-381) are MIXED with CSR numbers');
        console.log('  - Example: 24CSL367 comes between 24CSR366 and 24CSR368');
        console.log('\nThis causes students to appear "shuffled" in the class list.');
        console.log('\nProper arrangement should be:');
        console.log('  1. All CSR students first (24CSR180-239)');
        console.log('  2. All CSL students after (24CSL359-381)\n');
        
    } catch (error) {
        console.error('Error:', error.message);
    } finally {
        await pool.end();
    }
}

checkCSLOrder();
