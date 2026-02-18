const https = require('https');
const url = 'https://attendance-system-frontend-azure.vercel.app/api/health?q=SELECT year, department, section, count(*) FROM students GROUP BY 1,2,3 ORDER BY 1,2,3';

https.get(url, res => {
    let data = '';
    res.on('data', chunk => { data += chunk; });
    res.on('end', () => {
        console.log('STATUS:', res.statusCode);
        console.log('BODY:', data);
    });
}).on('error', err => {
    console.error('ERROR:', err.message);
});
