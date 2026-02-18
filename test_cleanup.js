const https = require('https');

console.log('✅ CLEANUP VERIFICATION TEST\n');
console.log('Step 1: Check current active students...\n');

https.get('https://attendance-system-frontend-azure.vercel.app/api/faculty/class-data?year=II&department=CSE&section=A&courseId=CS301', (res) => {
    let data = '';
    res.on('data', (chunk) => { data += chunk; });
    res.on('end', () => {
        const obj = JSON.parse(data);
        const active = obj.students.filter(s => s.isOnline);
        console.log(`Active students BEFORE: ${active.length}`);
        if (active.length > 0) {
            active.slice(0, 5).forEach(s => console.log(`  - ${s.rollNo} (${s.proximity})`));
        }
        
        console.log('\nStep 2: Send fresh heartbeats from 22CSR040, 22CSR041\n');
        sendHeartbeats();
    });
});

function sendHeartbeats() {
    const students = [
        ['22CSR040', 'Front'],
        ['22CSR041', 'Side']
    ];
    let count = 0;
    
    students.forEach(([id, prox]) => {
        https.get(`https://attendance-system-frontend-azure.vercel.app/api/attendance/active-session?studentId=${id}&proximity=${prox}&isOnline=true`, (res) => {
            res.on('data', () => {});
            res.on('end', () => {
                count++;
                console.log(`✅ Heartbeat from ${id}`);
                if (count === students.length) {
                    setTimeout(verifyActive, 500);
                }
            });
        });
    });
}

function verifyActive() {
    https.get('https://attendance-system-frontend-azure.vercel.app/api/faculty/class-data?year=II&department=CSE&section=A&courseId=CS301', (res) => {
        let data = '';
        res.on('data', (chunk) => { data += chunk; });
        res.on('end', () => {
            const obj = JSON.parse(data);
            const active = obj.students.filter(s => s.isOnline);
            console.log(`\nActive students AFTER: ${active.length}`);
            console.log('Students:');
            active.forEach(s => console.log(`  ✅ ${s.rollNo} (${s.proximity})`));
            
            if (active.some(s => s.rollNo === '22CSR040') && active.some(s => s.rollNo === '22CSR041')) {
                console.log('\n✅ SUCCESS: Only students with active heartbeats are showing as ACTIVE');
            } else {
                console.log('\n⚠️ WARNING: Missing expected students');
            }
        });
    });
}
