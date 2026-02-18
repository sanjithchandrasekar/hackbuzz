const https = require('https');

const PRODUCTION_URL = 'https://attendance-backend-theta.vercel.app';
const TESTS = 10; // 10 test heartbeats
const TIMEOUT_MS = 5000;

let results = [];

function sendHeartbeat(studentId, proximity) {
    return new Promise((resolve) => {
        const query = `/api/attendance/active-session?studentId=${studentId}&proximity=${proximity}&isOnline=true`;
        const url = PRODUCTION_URL + query;
        
        const startTime = Date.now();
        
        const req = https.get(url, { timeout: TIMEOUT_MS }, (res) => {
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
    console.log(`\n🌍 VERCEL PRODUCTION TEST: Sending ${TESTS} heartbeats...\n`);
    
    const studentIds = ['22CSR033', '22CSR034', '22CSR035'];
    const proximities = ['Front', 'Back', 'Side'];
    
    for (let i = 0; i < TESTS; i++) {
        const studentId = studentIds[i % studentIds.length];
        const proximity = proximities[i % proximities.length];
        
        await sendHeartbeat(studentId, proximity);
        
        if ((i + 1) % 5 === 0) {
            console.log(`✓ Sent ${i + 1}/${TESTS} heartbeats...`);
        }
    }
    
    console.log('\n' + '='.repeat(60));
    console.log('📊 VERCEL PRODUCTION LATENCY TEST');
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
    
    const allUnder500ms = responseTimes.every(t => t < 500);
    const allUnder1000ms = responseTimes.every(t => t < 1000);
    
    console.log('\n' + '='.repeat(60));
    if (allUnder500ms) {
        console.log('✅ TARGET MET: All responses < 500ms');
    } else if (allUnder1000ms) {
        console.log('⚠️  WARNING: Some responses > 500ms but < 1000ms');
        const over500 = results.filter(r => r.responseTime >= 500).length;
        console.log(`   ${over500} requests reached cold function startup`);
    } else {
        console.log('❌ COLD START DETECTED: >1s response time');
        const over1000 = results.filter(r => r.responseTime >= 1000).length;
        console.log(`   ${over1000} requests took >1s (likely serverless cold start)`);
    }
    console.log('='.repeat(60) + '\n');
    
    console.log('🐢 Slowest Requests:');
    results
        .sort((a, b) => b.responseTime - a.responseTime)
        .slice(0, 5)
        .forEach((r, i) => {
            console.log(`   ${i+1}. ${r.student} (${r.proximity}): ${r.responseTime}ms`);
        });
    
    console.log('\n✅ Production Test Complete!\n');
    process.exit(successCount === TESTS ? 0 : 1);
}

console.log('⏳ Waiting for Vercel deployment to be ready...');
runTests().catch(err => {
    console.error('Test failed:', err.message);
    process.exit(1);
});
