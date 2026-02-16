// Test Faculty Dashboard Course Loading
const API_BASE = 'http://localhost:3001/api';

async function testFacultyCourses() {
    try {
        console.log('Testing /api/courses endpoint...\n');
        
        const response = await fetch(`${API_BASE}/courses`);
        const data = await response.json();
        
        if (!data.success) {
            console.error('❌ Failed to fetch courses');
            console.error('Error:', data.error);
            return;
        }
        
        console.log(`✅ Successfully fetched ${data.courses.length} courses\n`);
        
        // Filter Year II CSE courses
        const yearIICourses = data.courses.filter(c => 
            ['CS301', 'CS303', 'CS304', 'CS305', 'CS306', 'CS308', 'CS309', 
             'CS310', 'CS311', 'CS312', 'CS313', 'CS314', 'CS315', 'CS316'].includes(c.course_id)
        );
        
        console.log('Year II CSE Courses:');
        yearIICourses.forEach(c => {
            console.log(`  ${c.course_id}: ${c.course_name}`);
        });
        
        // Check for DBMS
        const dbms = data.courses.find(c => c.course_id === 'CS301');
        if (dbms) {
            console.log('\n✅ DBMS course found!');
            console.log(`   Course ID: ${dbms.course_id}`);
            console.log(`   Course Name: ${dbms.course_name}`);
            console.log(`   Department: ${dbms.department}`);
            console.log(`   Credits: ${dbms.credits}`);
        } else {
            console.log('\n❌ DBMS course not found!');
        }
        
    } catch (error) {
        console.error('❌ Error:', error.message);
    }
}

testFacultyCourses();
