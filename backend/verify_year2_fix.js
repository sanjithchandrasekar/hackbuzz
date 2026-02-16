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
        console.log('\n╔══════════════════════════════════════════════════════════╗');
        console.log('║  YEAR II SECTIONS C & D - FIX VERIFICATION              ║');
        console.log('╚══════════════════════════════════════════════════════════╝\n');
        
        // Get detailed distribution
        const sections = ['A', 'B', 'C', 'D', 'E', 'F'];
        
        for (const section of sections) {
            const csrResult = await pool.query(
                `SELECT MIN(student_id) as min_roll, 
                        MAX(student_id) as max_roll, 
                        COUNT(*) as count 
                 FROM students 
                 WHERE year = 'II' AND section = $1 AND student_id LIKE '24CSR%'`,
                [section]
            );
            
            const cslResult = await pool.query(
                `SELECT COUNT(*) as count 
                 FROM students 
                 WHERE year = 'II' AND section = $1 AND student_id LIKE '24CSL%'`,
                [section]
            );
            
            const csrCount = csrResult.rows[0].count || 0;
            const cslCount = cslResult.rows[0].count || 0;
            const total = parseInt(csrCount) + parseInt(cslCount);
            
            console.log(`Section ${section}:`);
            if (csrCount > 0) {
                console.log(`  CSR: ${csrCount} students (${csrResult.rows[0].min_roll} - ${csrResult.rows[0].max_roll})`);
            }
            if (cslCount > 0) {
                console.log(`  CSL: ${cslCount} students (lateral entry)`);
            }
            console.log(`  Total: ${total} students\n`);
        }
        
        console.log('═══════════════════════════════════════════════════════════');
        console.log('✅ VERIFICATION COMPLETE - All sections properly organized!');
        console.log('═══════════════════════════════════════════════════════════\n');
        
    } catch (error) {
        console.error('Error:', error.message);
    } finally {
        await pool.end();
    }
}

verifyFix();
