require('dotenv').config();
const { Pool } = require('pg');

const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: {
        rejectUnauthorized: false
    }
});

async function checkDuplicates() {
    try {
        // Check if students 180-212 appear in both sections
        const result = await pool.query(
            `SELECT student_id, section, COUNT(*) as count
             FROM students 
             WHERE year = 'II' 
               AND student_id LIKE '24CSR%'
               AND student_id >= '24CSR180'
               AND student_id <= '24CSR212'
             GROUP BY student_id, section
             ORDER BY student_id`
        );
        
        console.log('\n=== CHECKING FOR DUPLICATES (24CSR180-212) ===\n');
        
        const duplicates = [];
        const byRoll = {};
        
        result.rows.forEach(row => {
            if (!byRoll[row.student_id]) {
                byRoll[row.student_id] = [];
            }
            byRoll[row.student_id].push(row.section);
        });
        
        Object.keys(byRoll).forEach(rollNo => {
            if (byRoll[rollNo].length > 1) {
                duplicates.push(rollNo);
                console.log(`DUPLICATE: ${rollNo} appears in sections: ${byRoll[rollNo].join(', ')}`);
            }
        });
        
        if (duplicates.length === 0) {
            console.log('No duplicates found. Students are just misplaced.\n');
            
            // Show where CSR180-212 actually are
            console.log('=== WHERE ARE CSR180-212? ===');
            result.rows.forEach(row => {
                console.log(`${row.student_id}: Section ${row.section}`);
            });
        }
        
        // Now check the full picture for all CSR students in C and D
        console.log('\n=== FULL CSR DISTRIBUTION ===\n');
        const fullResult = await pool.query(
            `SELECT student_id, section
             FROM students 
             WHERE year = 'II' 
               AND student_id LIKE '24CSR%'
             ORDER BY student_id`
        );
        
        let inC = 0, inD = 0;
        fullResult.rows.forEach(row => {
            if (row.section === 'C') inC++;
            if (row.section === 'D') inD++;
        });
        
        console.log(`Section C: ${inC} CSR students`);
        console.log(`Section D: ${inD} CSR students`);
        console.log(`Total CSR: ${fullResult.rows.length}\n`);
        
        // Determine proper split
        console.log('=== RECOMMENDED FIX ===');
        console.log('Move students 24CSR180 and above from Section C to Section D\n');
        
        const toMove = fullResult.rows.filter(r => {
            const num = parseInt(r.student_id.match(/\d+$/)[0]);
            return r.section === 'C' && num >= 180;
        });
        
        console.log(`Students to move: ${toMove.length}`);
        console.log(`Result would be:`);
        console.log(`  Section C: ${inC - toMove.length} CSR + 9 CSL = ${inC - toMove.length + 9}`);
        console.log(`  Section D: ${inD + toMove.length} CSR = ${inD + toMove.length}\n`);
        
    } catch (error) {
        console.error('Error:', error.message);
    } finally {
        await pool.end();
    }
}

checkDuplicates();
