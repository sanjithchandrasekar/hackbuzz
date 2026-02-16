// Test Student Login and Dashboard API
// Node.js v18+ has native fetch

const API_BASE = 'http://localhost:3001/api';
const TEST_STUDENT = '24CSR001';

async function testAPIs() {
    try {
        console.log('Testing Student Login API...');
        console.log(`Using test student: ${TEST_STUDENT}\n`);
        
        // Test Login
        const loginResponse = await fetch(`${API_BASE}/student/login`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ rollNumber: TEST_STUDENT })
        });
        
        const loginData = await loginResponse.json();
        console.log('Login Response:', JSON.stringify(loginData, null, 2));
        
        if (!loginData.success) {
            console.error('❌ Login failed!');
            return;
        }
        
        console.log('✅ Login successful!\n');
        
        // Test Dashboard
        const studentId = loginData.student.studentId;
        console.log(`Testing Dashboard API for student: ${studentId}...`);
        
        const dashboardResponse = await fetch(`${API_BASE}/student/${studentId}/dashboard`);
        const dashboardData = await dashboardResponse.json();
        
        console.log('Dashboard Response:', JSON.stringify(dashboardData, null, 2));
        
        if (!dashboardData.success) {
            console.error('❌ Dashboard failed!');
            if (dashboardData.error) {
                console.error('Error:', dashboardData.error);
            }
            return;
        }
        
        console.log('✅ Dashboard loaded successfully!');
        console.log(`Student: ${dashboardData.student.name}`);
        console.log(`Overall Attendance: ${dashboardData.overallAttendance}%`);
        console.log(`Courses: ${dashboardData.courses.length}`);
        
    } catch (error) {
        console.error('❌ Error:', error.message);
    }
}

testAPIs();
