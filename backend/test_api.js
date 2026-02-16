const fetch = require('node-fetch');

async function testApi() {
    try {
        const url = 'http://localhost:3001/api/faculty/class-data?year=II&department=CSE&section=E&courseId=CS304';
        const res = await fetch(url);
        const data = await res.json();

        const s = data.students.find(s => s.rollNo === '24CSR244');
        console.log("Student 24CSR244 data from API:", s);
        console.log("Full data sample:", data.students.slice(0, 3));
    } catch (e) {
        console.error(e);
    }
}
testApi();
