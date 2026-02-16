require('dotenv').config();
const { Pool } = require('pg');

const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: {
        rejectUnauthorized: false
    }
});

async function checkSections() {
    try {
        console.log('\n=== YEAR II SECTION C & D ANALYSIS ===\n');
        
        // Get all students from sections C and D
        const result = await pool.query(
            `SELECT student_id, first_name, last_name, year, section, department
             FROM students 
             WHERE year = 'II' AND section IN ('C', 'D')
             ORDER BY section, student_id`
        );
        
        console.log(`Total students: ${result.rows.length}\n`);
        
        // Group by section
        const sectionC = result.rows.filter(s => s.section === 'C');
        const sectionD = result.rows.filter(s => s.section === 'D');
        
        console.log(`Section C: ${sectionC.length} students`);
        console.log(`Section D: ${sectionD.length} students\n`);
        
        // Analyze roll number patterns
        console.log('=== SECTION C ROLL NUMBERS ===');
        const cRollRanges = analyzeRollNumbers(sectionC);
        console.log(cRollRanges);
        
        console.log('\n=== SECTION D ROLL NUMBERS ===');
        const dRollRanges = analyzeRollNumbers(sectionD);
        console.log(dRollRanges);
        
        // Show first 10 and last 10 from each section
        console.log('\n=== SECTION C STUDENTS (first 10) ===');
        sectionC.slice(0, 10).forEach(s => {
            console.log(`${s.student_id} - ${s.first_name} ${s.last_name}`);
        });
        
        console.log('\n=== SECTION C STUDENTS (last 10) ===');
        sectionC.slice(-10).forEach(s => {
            console.log(`${s.student_id} - ${s.first_name} ${s.last_name}`);
        });
        
        console.log('\n=== SECTION D STUDENTS (all) ===');
        sectionD.forEach(s => {
            console.log(`${s.student_id} - ${s.first_name} ${s.last_name}`);
        });
        
    } catch (error) {
        console.error('Error:', error.message);
    } finally {
        await pool.end();
    }
}

function analyzeRollNumbers(students) {
    if (students.length === 0) return 'No students';
    
    const rollNums = students.map(s => {
        // Extract numeric part from roll number (e.g., 24CSR001 -> 1)
        const match = s.student_id.match(/\d+$/);
        return match ? parseInt(match[0]) : 0;
    });
    
    const min = Math.min(...rollNums);
    const max = Math.max(...rollNums);
    const prefix = students[0].student_id.replace(/\d+$/, '');
    
    return `Roll range: ${prefix}${String(min).padStart(3, '0')} to ${prefix}${String(max).padStart(3, '0')}`;
}

checkSections();
