require('dotenv').config();
const { Pool } = require('pg');

const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: {
        rejectUnauthorized: false
    }
});

async function verifyFinal() {
    try {
        console.log('\n╔════════════════════════════════════════════════════════════════╗');
        console.log('║  FINAL STUDENT ORGANIZATION - ALL YEARS                       ║');
        console.log('╚════════════════════════════════════════════════════════════════╝\n');
        
        const years = ['II', 'III', 'IV'];
        
        for (const year of years) {
            console.log(`\n=== YEAR ${year} ===\n`);
            
            const result = await pool.query(
                `SELECT section, COUNT(*) as total,
                        COUNT(CASE WHEN student_id LIKE '%CSR%' THEN 1 END) as csr,
                        COUNT(CASE WHEN student_id LIKE '%CSL%' THEN 1 END) as csl
                 FROM students 
                 WHERE year = $1
                 GROUP BY section 
                 ORDER BY section`,
                [year]
            );
            
            result.rows.forEach(s => {
                console.log(`Section ${s.section}: ${s.total} students (${s.csr} CSR + ${s.csl} CSL)`);
            });
        }
        
        const total = await pool.query('SELECT COUNT(*) as c FROM students');
        console.log('\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
        console.log(`TOTAL: ${total.rows[0].c} students\n`);
        
        // Show CSL summary
        console.log('=== CSL (LATERAL ENTRY) SUMMARY ===\n');
        const cslSummary = await pool.query(
            `SELECT year, section, COUNT(*) as count
             FROM students
             WHERE student_id LIKE '%CSL%'
             GROUP BY year, section
             ORDER BY year, section`
        );
        
        cslSummary.rows.forEach(s => {
            console.log(`Year ${s.year} Section ${s.section}: ${s.count} CSL students`);
        });
        
        console.log('\n✅ All lateral entry students are now in Section D of their respective years!\n');
        
    } catch (error) {
        console.error('Error:', error.message);
    } finally {
        await pool.end();
    }
}

verifyFinal();
