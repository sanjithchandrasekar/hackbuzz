require('dotenv').config();
const { Pool } = require('pg');

const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: {
        rejectUnauthorized: false
    }
});

async function testActualQuery() {
    try {
        console.log('\n=== TESTING ACTUAL CLASS LIST QUERY ===\n');
        console.log('This simulates what faculty sees when viewing Section D students\n');
        
        // This is how the faculty page would fetch students
        const year = 'II';
        const section = 'D';
        
        const result = await pool.query(
            `SELECT student_id as "rollNo", 
                    first_name as "firstName", 
                    last_name as "lastName"
             FROM students 
             WHERE year = $1 AND section = $2
             ORDER BY student_id`,
            [year, section]
        );
        
        console.log(`Year ${year} Section ${section} - Class List (${result.rows.length} students):\n`);
        
        result.rows.forEach((s, i) => {
            const type = s.rollNo.includes('CSL') ? '[CSL]' : '[CSR]';
            console.log(`${String(i + 1).padStart(3)}. ${s.rollNo} ${type} - ${s.firstName} ${s.lastName}`);
        });
        
        // Check for the shuffle pattern
        console.log('\n\n=== CHECKING FOR SHUFFLE PATTERN ===\n');
        
        let shuffled = false;
        let lastType = null;
        let switches = 0;
        
        result.rows.forEach((s, i) => {
            const currentType = s.rollNo.includes('CSL') ? 'CSL' : 'CSR';
            if (lastType && currentType !== lastType) {
                switches++;
                if (switches > 1) {
                    shuffled = true;
                }
            }
            lastType = currentType;
        });
        
        if (shuffled) {
            console.log('❌ SHUFFLED: CSR and CSL students alternate multiple times');
        } else if (switches === 1) {
            console.log('✓ Properly grouped: All CSR students, then all CSL students');
        } else {
            console.log('✓ Only one type of student in this section');
        }
        
        console.log(`\nType switches detected: ${switches}`);
        
        // Analyze the ordering
        console.log('\n=== ROLL NUMBER ANALYSIS ===\n');
        
        const csrStudents = result.rows.filter(s => s.rollNo.includes('CSR'));
        const cslStudents = result.rows.filter(s => s.rollNo.includes('CSL'));
        
        if (csrStudents.length > 0) {
            console.log(`CSR Students: ${csrStudents[0].rollNo} to ${csrStudents[csrStudents.length - 1].rollNo}`);
        }
        
        if (cslStudents.length > 0) {
            console.log(`CSL Students: ${cslStudents[0].rollNo} to ${cslStudents[cslStudents.length - 1].rollNo}`);
        }
        
        // Check if CSL numbers fall within CSR range
        if (csrStudents.length > 0 && cslStudents.length > 0) {
            const csrMin = parseInt(csrStudents[0].rollNo.match(/\d+$/)[0]);
            const csrMax = parseInt(csrStudents[csrStudents.length - 1].rollNo.match(/\d+$/)[0]);
            const cslMin = parseInt(cslStudents[0].rollNo.match(/\d+$/)[0]);
            const cslMax = parseInt(cslStudents[cslStudents.length - 1].rollNo.match(/\d+$/)[0]);
            
            console.log(`\nNumeric ranges:`);
            console.log(`  CSR: ${csrMin} - ${csrMax}`);
            console.log(`  CSL: ${cslMin} - ${cslMax}`);
            
            if (cslMin < csrMax) {
                console.log(`\n⚠️  CSL range (${cslMin}-${cslMax}) OVERLAPS with CSR range (${csrMin}-${csrMax})`);
                console.log(`   This causes alphabetical sorting to SHUFFLE them together!`);
                console.log(`\n   Example:`);
                console.log(`     24CSR360, 24CSL360 would be mixed when sorted`);
                console.log(`     24CSR365, 24CSL365 would be mixed when sorted`);
            }
        }
        
    } catch (error) {
        console.error('Error:', error.message);
    } finally {
        await pool.end();
    }
}

testActualQuery();
