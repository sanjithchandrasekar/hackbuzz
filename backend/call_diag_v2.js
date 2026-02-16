const http = require('http');
const req = http.get('http://localhost:3001/api/diag/check', (res) => {
    let data = '';
    res.on('data', (chunk) => { data += chunk; });
    res.on('end', () => {
        console.log('Response:', data);
        process.exit(0);
    });
});
req.on('error', (e) => {
    console.error('Error:', e.message);
    process.exit(1);
});
setTimeout(() => { console.log('Timeout'); process.exit(1); }, 10000);
