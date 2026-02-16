const http = require('http');
http.get('http://localhost:3001/api/diag/check', (res) => {
    let data = '';
    res.on('data', (chunk) => { data += chunk; });
    res.on('end', () => { console.log('Response received'); });
}).on('error', (e) => { console.error(e); });
