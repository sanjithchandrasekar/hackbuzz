// Test the exact API call that the frontend makes
const API_BASE = 'http://localhost:3001/api';

async function testClassDataAPI() {
    try {
        const year = 'II';
        const dept = 'CSE';
        const section = 'E';
        const courseId = 'CS301'; // DBMS
        
        console.log(`Testing /api/faculty/class-data with:`);
        console.log(`  Year: ${year}`);
        console.log(`  Department: ${dept}`);
        console.log(`  Section: ${section}`);
        console.log(`  Course ID: ${courseId}\n`);
        
        const params = new URLSearchParams({
            year,
            department: dept,
            section,
            courseId
        });
        
        const url = `${API_BASE}/faculty/class-data?${params}`;
        console.log(`Full URL: ${url}\n`);
        
        const response = await fetch(url);
        const data = await response.json();
        
        if (!data.success) {
            console.error('❌ API call failed!');
            console.error('Error:', data.error);
            return;
        }
        
        console.log(`✅ API call successful!`);
        console.log(`Students returned: ${data.students.length}\n`);
        
        if (data.students.length > 0) {
            console.log('First student raw data:', JSON.stringify(data.students[0], null, 2));
            console.log('\nFirst 5 students:');
            data.students.slice(0, 5).forEach(s => {
                console.log(`  ${s.rollNo || s.rollno}: ${s.name} - ${s.attended}/${s.total} (${s.percentage}%)`);
            });
            
            // Find DHANUPRAVEEN G
            const dhanupraveen = data.students.find(s => s.name.includes('DHANUPRAVEEN'));
            if (dhanupraveen) {
                console.log(`\nFound DHANUPRAVEEN:`);
                console.log(`  ${dhanupraveen.rollNo}: ${dhanupraveen.name}`);
                console.log(`  Attendance: ${dhanupraveen.attended}/${dhanupraveen.total} (${dhanupraveen.percentage}%)`);
            }
        } else {
            console.log('⚠️ No students returned!');
        }
        
    } catch (error) {
        console.error('❌ Error:', error.message);
    }
}

testClassDataAPI();
