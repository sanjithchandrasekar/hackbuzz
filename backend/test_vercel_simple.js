const https = require('https');

https.get('https://attendance-backend-theta.vercel.app/api/attendance/active-session?studentId=22CSR033&proximity=Front&isOnline=true', (res) => {
  console.log('Status:', res.statusCode);
  console.log('Headers:', res.headers);
  let data = '';
  res.on('data', chunk => data += chunk);
  res.on('end', () => {
    console.log('Raw response:', data.substring(0, 300));
    try {
      const parsed = JSON.parse(data);
      console.log('Parsed JSON:', JSON.stringify(parsed, null, 2));
    } catch (e) {
      console.log('JSON parse error:', e.message);
    }
    process.exit(0);
  });
}).on('error', err => {
  console.error('Request error:', err.message);
  process.exit(1);
}).setTimeout(5000);
