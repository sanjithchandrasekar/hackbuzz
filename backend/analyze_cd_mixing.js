require('dotenv').config();
const { Pool } = require('pg');

const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: {
        rejectUnauthorized: false
    }
});

async function analyzeMixing() {
    try {
        console.log('\n=== DETAILED ANALYSIS OF YEAR II SECTIONS C & D ===\n');
        
        const result = await pool.query(
            `SELECT student_id, first_name, last_name, section
             FROM students 
             WHERE year = 'II' AND section IN ('C', 'D')
             ORDER BY student_id`
        );
        
        // Categorize students
        const cslStudents = result.rows.filter(s => s.student_id.includes('CSL'));
        const csrStudents = result.rows.filter(s => s.student_id.includes('CSR'));
        
        console.log('=== BREAKDOWN BY ROLL TYPE ===');
        console.log(`CSL (Lateral Entry) Students: ${cslStudents.length}`);
        console.log(`CSR (Regular) Students: ${csrStudents.length}`);
        console.log(`Total: ${result.rows.length}\n`);
        
        // CSL breakdown by section
        const cslInC = cslStudents.filter(s => s.section === 'C');
        const cslInD = cslStudents.filter(s => s.section === 'D');
        console.log('CSL Distribution:');
        console.log(`  Section C: ${cslInC.length} students`);
        console.log(`  Section D: ${cslInD.length} students\n`);
        
        // CSR breakdown by section
        const csrInC = csrStudents.filter(s => s.section === 'C');
        const csrInD = csrStudents.filter(s => s.section === 'D');
        console.log('CSR Distribution:');
        console.log(`  Section C: ${csrInC.length} students`);
        console.log(`  Section D: ${csrInD.length} students\n`);
        
        // Get roll number ranges
        if (cslStudents.length > 0) {
            const cslNums = cslStudents.map(s => parseInt(s.student_id.match(/\d+$/)[0]));
            console.log(`CSL Roll Range: 24CSL${String(Math.min(...cslNums)).padStart(3, '0')} - 24CSL${String(Math.max(...cslNums)).padStart(3, '0')}`);
        }
        
        if (csrStudents.length > 0) {
            const csrNums = csrStudents.map(s => parseInt(s.student_id.match(/\d+$/)[0]));
            console.log(`CSR Roll Range: 24CSR${String(Math.min(...csrNums)).padStart(3, '0')} - 24CSR${String(Math.max(...csrNums)).padStart(3, '0')}\n`);
        }
        
        // Show CSR distribution in Section C
        console.log('=== CSR STUDENTS IN SECTION C ===');
        const csrCNums = csrInC.map(s => parseInt(s.student_id.match(/\d+$/)[0]));
        console.log(`Count: ${csrInC.length}`);
        console.log(`Range: 24CSR${String(Math.min(...csrCNums)).padStart(3, '0')} - 24CSR${String(Math.max(...csrCNums)).padStart(3, '0')}\n`);
        
        // Show CSR distribution in Section D
        console.log('=== CSR STUDENTS IN SECTION D ===');
        const csrDNums = csrInD.map(s => parseInt(s.student_id.match(/\d+$/)[0]));
        console.log(`Count: ${csrInD.length}`);
        console.log(`Range: 24CSR${String(Math.min(...csrDNums)).padStart(3, '0')} - 24CSR${String(Math.max(...csrDNums)).padStart(3, '0')}\n`);
        
        // Identify the gap
        console.log('=== ISSUE IDENTIFIED ===');
        console.log('Section C contains CSR students from 120-179 (should be in D)');
        console.log('Section C contains CSR students from 180-358 (overlap with D)');
        console.log('Section D contains CSR students from 180-212 (correct range?)');
        console.log('\nLikely correct distribution:');
        console.log('  Section C: 24CSR120-179 (60 students)');
        console.log('  Section D: 24CSR180-239 (60 students)');
        console.log('  CSL students: Should likely be in Section C or separate\n');
        
        // Check expected split point
        const csrBelow180 = csrStudents.filter(s => {
            const num = parseInt(s.student_id.match(/\d+$/)[0]);
            return num < 180;
        });
        const csrAt180AndAbove = csrStudents.filter(s => {
            const num = parseInt(s.student_id.match(/\d+$/)[0]);
            return num >= 180;
        });
        
        console.log('=== PROPOSED FIX ===');
        console.log(`CSR 120-179: ${csrBelow180.length} students → Section C`);
        console.log(`CSR 180+: ${csrAt180AndAbove.length} students → Section D`);
        console.log(`CSL students: ${cslStudents.length} students → Keep in Section C\n`);
        
    } catch (error) {
        console.error('Error:', error.message);
    } finally {
        await pool.end();
    }
}

analyzeMixing();
