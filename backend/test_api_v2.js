const http = require('http');

http.get('http://localhost:3001/api/faculty/class-data?year=II&department=CSE&section=E&courseId=CS304', (res) => {
    let rawData = '';
    res.on('data', (chunk) => { rawData += chunk; });
    res.on('end', () => {
        try {
            const parsedData = JSON.parse(rawData);
            const s = parsedData.students.find(s => s.rollNo === '24CSR244');
            console.log("Student 24CSR244 data from API:", s);
        } catch (e) {
            console.error(e.message);
        }
    });
}).on('error', (e) => {
    console.error(`Got error: ${e.message}`);
});
