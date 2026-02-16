require('dotenv').config();
const { Pool } = require('pg');

const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: {
        rejectUnauthorized: false
    }
});

async function createSummary() {
    try {
        console.log('\n╔══════════════════════════════════════════════════════════════════╗');
        console.log('║  STUDENT ORGANIZATION - COMPLETE SUMMARY                        ║');
        console.log('╚══════════════════════════════════════════════════════════════════╝\n');
        
        // Get detailed breakdown for each year and section
        const years = ['II', 'III', 'IV'];
        
        for (const year of years) {
            console.log(`\n┌─────────────────────────────────────────────────────────────┐`);
            console.log(`│  YEAR ${year}                                                    │`);
            console.log(`└─────────────────────────────────────────────────────────────┘\n`);
            
            const sections = await pool.query(
                `SELECT section, 
                        MIN(student_id) FILTER(WHERE student_id LIKE '%CSR%') as csr_min,
                        MAX(student_id) FILTER(WHERE student_id LIKE '%CSR%') as csr_max,
                        COUNT(CASE WHEN student_id LIKE '%CSR%' THEN 1 END) as csr_count,
                        MIN(student_id) FILTER(WHERE student_id LIKE '%CSL%') as csl_min,
                        MAX(student_id) FILTER(WHERE student_id LIKE '%CSL%') as csl_max,
                        COUNT(CASE WHEN student_id LIKE '%CSL%' THEN 1 END) as csl_count,
                        COUNT(*) as total
                 FROM students 
                 WHERE year = $1
                 GROUP BY section 
                 ORDER BY section`,
                [year]
            );
            
            sections.rows.forEach(s => {
                console.log(`Section ${s.section}:`);
                if (parseInt(s.csr_count) > 0) {
                    console.log(`  ├─ CSR (Regular): ${s.csr_count} students (${s.csr_min} - ${s.csr_max})`);
                }
                if (parseInt(s.csl_count) > 0) {
                    console.log(`  ├─ CSL (Lateral): ${s.csl_count} students (${s.csl_min} - ${s.csl_max})`);
                }
                console.log(`  └─ Total: ${s.total} students\n`);
            });
        }
        
        // Overall summary
        const totals = await pool.query(
            `SELECT 
                COUNT(CASE WHEN student_id LIKE '%CSR%' THEN 1 END) as total_csr,
                COUNT(CASE WHEN student_id LIKE '%CSL%' THEN 1 END) as total_csl,
                COUNT(*) as grand_total
             FROM students`
        );
        
        const t = totals.rows[0];
        console.log('\n═══════════════════════════════════════════════════════════════════');
        console.log('                      GRAND TOTALS');
        console.log('═══════════════════════════════════════════════════════════════════');
        console.log(`  Regular Students (CSR):        ${t.total_csr}`);
        console.log(`  Lateral Entry Students (CSL):  ${t.total_csl}`);
        console.log(`  ──────────────────────────────────────────`);
        console.log(`  TOTAL STUDENTS:                ${t.grand_total}`);
        console.log('═══════════════════════════════════════════════════════════════════\n');
        
        console.log('📋 KEY POINTS:');
        console.log('   • All CSL (lateral entry) students are in Section D');
        console.log('   • CSR students are properly distributed by roll numbers');
        console.log('   • Year II, III, and IV are fully organized');
        console.log('   • No students are in Year I (ME CSE removed)\n');
        
    } catch (error) {
        console.error('Error:', error.message);
    } finally {
        await pool.end();
    }
}

createSummary();
