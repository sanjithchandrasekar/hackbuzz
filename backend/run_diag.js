const http = require('http');

const url = 'http://localhost:3001/api/diag/check';
console.log('Fetching:', url);

http.get(url, (res) => {
    let data = '';
    res.on('data', (chunk) => { data += chunk; });
    res.on('end', () => {
        try {
            const obj = JSON.parse(data);
            console.log('DIAG_RESULT:', JSON.stringify(obj, null, 2));
        } catch (e) {
            console.log('RAW_DATA:', data);
        }
        process.exit(0);
    });
}).on('error', (e) => {
    console.error('Error:', e.message);
    process.exit(1);
});
