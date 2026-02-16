// Final verification test
const API_BASE = 'http://localhost:3001/api';

async function verifyFix() {
    try {
        console.log('=== VERIFYING CLASS LIST FIX ===\n');
        
        const testCases = [
            { year: 'II', dept: 'CSE', section: 'E', courseId: 'CS301', description: 'Year II CSE Section E - DBMS' },
            { year: 'II', dept: 'CSE', section: 'A', courseId: 'CS304', description: 'Year II CSE Section A - FSD' },
            { year: 'III', dept: 'CSE', section: 'B', courseId: 'CS501', description: 'Year III CSE Section B - CD' }
        ];
        
        for (const test of testCases) {
            const params = new URLSearchParams({
                year: test.year,
                department: test.dept,
                section: test.section,
                courseId: test.courseId
            });
            
            const response = await fetch(`${API_BASE}/faculty/class-data?${params}`);
            const data = await response.json();
            
            if (data.success && data.students.length > 0) {
                const firstStudent = data.students[0];
                const hasRollNo = firstStudent.rollNo !== undefined && firstStudent.rollNo !== null;
                const status = hasRollNo ? '✅ PASS' : '❌ FAIL';
                
                console.log(`${status} ${test.description}`);
                console.log(`   Students: ${data.students.length}`);
                console.log(`   Sample: ${firstStudent.rollNo || 'MISSING'} - ${firstStudent.name}`);
                console.log();
            } else {
                console.log(`⚠️  ${test.description}`);
                console.log(`   No students found or API error`);
                console.log();
            }
        }
        
        console.log('=== VERIFICATION COMPLETE ===');
        
    } catch (error) {
        console.error('❌ Error:', error.message);
    }
}

verifyFix();
