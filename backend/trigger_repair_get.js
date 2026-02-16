const http = require('http');

http.get('http://localhost:3001/api/admin/repair-stats', (res) => {
    let data = '';
    res.on('data', (chunk) => { data += chunk; });
    res.on('end', () => {
        console.log('REPAIR_RESPONSE:', data);
        process.exit(0);
    });
}).on('error', (e) => {
    console.error(`Error: ${e.message}`);
    process.exit(1);
});
