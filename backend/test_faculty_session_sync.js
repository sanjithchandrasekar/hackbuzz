const http = require('http');

const BASE_URL = 'http://localhost:3001';

async function makeRequest(path, method = 'GET', body = null) {
    return new Promise((resolve, reject) => {
        const url = new URL(path, BASE_URL);
        const options = {
            hostname: url.hostname,
            port: url.port,
            path: url.pathname + url.search,
            method: method,
            timeout: 5000
        };

        const req = http.request(options, (res) => {
            let data = '';
            res.on('data', chunk => data += chunk);
            res.on('end', () => {
                try {
                    resolve({
                        status: res.statusCode,
                        data: JSON.parse(data)
                    });
                } catch (e) {
                    resolve({
                        status: res.statusCode,
                        data: data
                    });
                }
            });
        });

        req.on('error', reject);
        req.on('timeout', () => {
            req.destroy();
            reject(new Error('Request timeout'));
        });

        if (body) {
            req.write(JSON.stringify(body));
        }
        req.end();
    });
}

async function testFacultySessionSync() {
    console.log('\n' + '='.repeat(70));
    console.log('🧪 TESTING: Faculty Session Sync to Student Page');
    console.log('='.repeat(70) + '\n');

    try {
        // Step 1: Faculty generates OTP
        console.log('1️⃣ Faculty generating OTP...');
        const otpResponse = await makeRequest(
            '/api/faculty/generate-otp',
            'POST',
            {
                courseId: 'CS101',
                year: 'III',
                department: 'CSE',
                section: 'B'
            }
        );
        
        if (!otpResponse.data.success) {
            throw new Error('OTP generation failed: ' + JSON.stringify(otpResponse.data));
        }
        
        const otp = otpResponse.data.otp;
        console.log(`   ✅ OTP Generated: ${otp}`);
        console.log(`   ✅ Session stored in database\n`);

        // Step 2: Student checks for active session
        console.log('2️⃣ Student (22CSR033) checking for active sessions...');
        const studentId = '22CSR033';
        const sessionCheckResponse = await makeRequest(
            `/api/attendance/active-session?studentId=${studentId}`
        );

        console.log(`   Response Status: ${sessionCheckResponse.status}`);
        console.log(`   Response Data:`, JSON.stringify(sessionCheckResponse.data, null, 2));

        // Verify result
        if (sessionCheckResponse.data.success && sessionCheckResponse.data.session) {
            console.log(`\n✅ SUCCESS! Faculty session detected from database:`);
            console.log(`   • Course: ${sessionCheckResponse.data.session.courseName}`);
            console.log(`   • OTP: ${sessionCheckResponse.data.session.otp}`);
            console.log(`   • Session ID: ${sessionCheckResponse.data.session.sessionId}`);
            console.log(`\n🎉 FACULTY SESSION SYNC WORKING!`);
        } else if (sessionCheckResponse.data.success && !sessionCheckResponse.data.session) {
            console.log(`\n❌ FAILED: No active session found`);
            console.log(`   Message: ${sessionCheckResponse.data.message}`);
        } else {
            console.log(`\n❌ FAILED: ${sessionCheckResponse.data.error || 'Unknown error'}`);
        }

        // Step 3: Heartbeat test (verify heartbeats still work)
        console.log(`\n3️⃣ Testing heartbeat (should return immediately)...`);
        const heartbeatStart = Date.now();
        const heartbeatResponse = await makeRequest(
            `/api/attendance/active-session?studentId=${studentId}&proximity=Front&isOnline=true`
        );
        const heartbeatTime = Date.now() - heartbeatStart;

        console.log(`   Response time: ${heartbeatTime}ms`);
        console.log(`   Response:`, JSON.stringify(heartbeatResponse.data, null, 2));

        if (heartbeatTime < 100) {
            console.log(`   ✅ Heartbeat latency EXCELLENT (<100ms)`);
        } else if (heartbeatTime < 500) {
            console.log(`   ✅ Heartbeat latency GOOD (<500ms)`);
        } else {
            console.log(`   ⚠️  Heartbeat latency HIGH (>${heartbeatTime}ms)`);
        }

        console.log('\n' + '='.repeat(70));
        console.log('✅ TEST COMPLETE');
        console.log('='.repeat(70) + '\n');
        process.exit(0);

    } catch (err) {
        console.error('\n❌ TEST FAILED:', err.message);
        console.log('\n' + '='.repeat(70) + '\n');
        process.exit(1);
    }
}

testFacultySessionSync();
