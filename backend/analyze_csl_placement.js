require('dotenv').config();
const { Pool } = require('pg');

const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: {
        rejectUnauthorized: false
    }
});

async function analyzeCSLPlacement() {
    try {
        console.log('\n=== CSL LATERAL ENTRY PLACEMENT ANALYSIS ===\n');
        
        // Check each year's CSL and section sizes
        const years = ['II', 'III', 'IV'];
        
        for (const year of years) {
            console.log(`\n--- YEAR ${year} ---`);
            
            // Get section sizes
            const sectionSizes = await pool.query(
                `SELECT section, 
                        COUNT(*) as total,
                        COUNT(CASE WHEN student_id LIKE '%CSR%' THEN 1 END) as csr_count,
                        COUNT(CASE WHEN student_id LIKE '%CSL%' THEN 1 END) as csl_count
                 FROM students 
                 WHERE year = $1
                 GROUP BY section 
                 ORDER BY section`,
                [year]
            );
            
            console.log('Current distribution:');
            sectionSizes.rows.forEach(s => {
                console.log(`  Section ${s.section}: ${s.total} total (${s.csr_count} CSR + ${s.csl_count} CSL)`);
            });
            
            // Get CSL count
            const cslCount = await pool.query(
                `SELECT COUNT(*) as count FROM students WHERE year = $1 AND student_id LIKE '%CSL%'`,
                [year]
            );
            
            const totalCSL = parseInt(cslCount.rows[0].count);
            console.log(`\nTotal CSL students: ${totalCSL}`);
            
            // Check which section has fewest total students or no CSL
            const sectionsWithoutCSL = sectionSizes.rows.filter(s => parseInt(s.csl_count) === 0);
            
            if (sectionsWithoutCSL.length > 0) {
                console.log(`\nSections without CSL students: ${sectionsWithoutCSL.map(s => s.section).join(', ')}`);
                
                // Recommend moving all CSL to Section D
                const sectionD = sectionSizes.rows.find(s => s.section === 'D');
                if (sectionD) {
                    const newSize = parseInt(sectionD.total) + totalCSL;
                    console.log(`\nRECOMMENDATION: Move all ${totalCSL} CSL students to Section D`);
                    console.log(`  Section D would have: ${sectionD.csr_count} CSR + ${totalCSL} CSL = ${newSize} total`);
                }
            }
        }
        
        console.log('\n\n=== PROPOSED FIX ===');
        console.log('Move all CSL (lateral entry) students to Section D for each year');
        console.log('This will:');
        console.log('  1. Keep lateral entry students together in one section');
        console.log('  2. Make class management easier for faculty');
        console.log('  3. Provide a dedicated section for lateral entry students\n');
        
    } catch (error) {
        console.error('Error:', error.message);
    } finally {
        await pool.end();
    }
}

analyzeCSLPlacement();
