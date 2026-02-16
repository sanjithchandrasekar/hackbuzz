const fetch = require('node-fetch');

async function test() {
    const url = 'http://localhost:3001/api/faculty/class-data?year=II&department=CSE&section=E&courseId=CS304';
    console.log('Fetching:', url);
    const res = await fetch(url);
    const data = await res.json();

    if (data.success) {
        const student = data.students.find(s => s.rollNo === '24CSR244');
        console.log('Student 24CSR244:', student);
    } else {
        console.log('Error:', data.error);
    }
}

test();
