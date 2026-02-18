const http = require('http');

const data = JSON.stringify({
    courseId: 'CS101',
    year: 'III',
    department: 'CSE',
    section: 'B'
});

const options = {
    hostname: 'localhost',
    port: 3001,
    path: '/api/faculty/generate-otp',
    method: 'POST',
    headers: {
        'Content-Type': 'application/json',
        'Content-Length': data.length
    }
};

const req = http.request(options, (res) => {
    let body = '';
    res.on('data', d => body += d);
    res.on('end', () => {
        console.log('Status:', res.statusCode);
        console.log('Response:', JSON.parse(body));
        process.exit(0);
    });
});

req.on('error', (err) => {
    console.error('Error:', err.message);
    process.exit(1);
});

req.write(data);
req.end();
