const http = require('http');

const BASE_URL = 'http://localhost:3001';
const TESTS = 20; // Send 20 heartbeats
const TIMEOUT_MS = 2000; // 2 second timeout per request

let results = [];
let completed = 0;

function sendHeartbeat(studentId, proximity) {
    return new Promise((resolve) => {
        const query = `/api/attendance/active-session?studentId=${studentId}&proximity=${proximity}&isOnline=true`;
        const url = BASE_URL + query;
        
        const startTime = Date.now();
        
        const req = http.get(url, { timeout: TIMEOUT_MS }, (res) => {
            const responseTime = Date.now() - startTime;
            let data = '';
            
            res.on('data', chunk => data += chunk);
            res.on('end', () => {
                try {
                    const parsed = JSON.parse(data);
                    results.push({
                        success: res.statusCode === 200,
                        status: res.statusCode,
                        responseTime,
                        student: studentId,
                        proximity
                    });
                    resolve();
                } catch (e) {
                    results.push({
                        success: false,
                        error: e.message,
                        responseTime,
                        student: studentId,
                        status: res.statusCode
                    });
                    resolve();
                }
            });
        });

        req.on('error', (err) => {
            const responseTime = Date.now() - startTime;
            results.push({
                success: false,
                error: err.message,
                responseTime,
                student: studentId
            });
            resolve();
        });

        req.on('timeout', () => {
            req.destroy();
            const responseTime = Date.now() - startTime;
            results.push({
                success: false,
                error: 'timeout',
                responseTime,
                student: studentId
            });
            resolve();
        });
    });
}

async function runTests() {
    console.log(`\n🔥 LATENCY TEST: Sending ${TESTS} heartbeats...\n`);
    
    const studentIds = ['22CSR033', '22CSR034', '22CSR035', '22CSR036', '22CSR037'];
    const proximities = ['Front', 'Back', 'Side', 'Edge'];
    
    for (let i = 0; i < TESTS; i++) {
        const studentId = studentIds[i % studentIds.length];
        const proximity = proximities[i % proximities.length];
        
        await sendHeartbeat(studentId, proximity);
        completed++;
        
        // Print progress
        if ((i + 1) % 5 === 0) {
            console.log(`✓ Sent ${i + 1}/${TESTS} heartbeats...`);
        }
    }
    
    // Analyze results
    console.log('\n' + '='.repeat(60));
    console.log('📊 LATENCY TEST RESULTS');
    console.log('='.repeat(60) + '\n');
    
    const responseTimes = results.map(r => r.responseTime);
    const successCount = results.filter(r => r.success).length;
    const avgTime = responseTimes.reduce((a, b) => a + b) / responseTimes.length;
    const minTime = Math.min(...responseTimes);
    const maxTime = Math.max(...responseTimes);
    const p95Time = responseTimes.sort((a, b) => a - b)[Math.floor(responseTimes.length * 0.95)];
    
    console.log(`✓ Success Rate: ${successCount}/${TESTS} (${Math.round(successCount/TESTS*100)}%)`);
    console.log(`⏱️  Response Times:`);
    console.log(`   • Average: ${avgTime.toFixed(2)}ms`);
    console.log(`   • Min: ${minTime}ms`);
    console.log(`   • Max: ${maxTime}ms`);
    console.log(`   • P95: ${p95Time}ms`);
    console.log(`\n${TIMEOUT_MS}ms Timeout: YES`);
    
    // Check requirement
    const allUnder500ms = responseTimes.every(t => t < 500);
    const allUnder100ms = responseTimes.every(t => t < 100);
    
    console.log('\n' + '='.repeat(60));
    if (allUnder100ms) {
        console.log('🚀 EXCELLENT: All responses < 100ms (ULTRA FAST)');
    } else if (allUnder500ms) {
        console.log('✅ TARGET MET: All responses < 500ms');
    } else {
        const over500 = results.filter(r => r.responseTime >= 500).length;
        console.log(`⚠️  MISSED TARGET: ${over500} responses >= 500ms`);
    }
    console.log('='.repeat(60) + '\n');
    
    // Show slowest requests
    console.log('🐢 Slowest Requests:');
    results
        .sort((a, b) => b.responseTime - a.responseTime)
        .slice(0, 5)
        .forEach((r, i) => {
            console.log(`   ${i+1}. ${r.student} (${r.proximity}): ${r.responseTime}ms`);
        });
    
    console.log('\n✅ Test Complete!\n');
    process.exit(successCount === TESTS ? 0 : 1);
}

runTests().catch(err => {
    console.error('Test failed:', err);
    process.exit(1);
});
