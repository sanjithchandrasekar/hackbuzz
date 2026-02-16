const http = require('http');

const options = {
    hostname: 'localhost',
    port: 3001,
    path: '/api/admin/repair-stats',
    method: 'POST',
};

const req = http.request(options, (res) => {
    let data = '';
    res.on('data', (chunk) => { data += chunk; });
    res.on('end', () => {
        console.log('REPAIR_RESPONSE:', data);
        process.exit(0);
    });
});

req.on('error', (e) => {
    console.error(`Problem with request: ${e.message}`);
    process.exit(1);
});

req.end();
