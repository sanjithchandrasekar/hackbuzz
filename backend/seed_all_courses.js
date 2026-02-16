const mysql = require('mysql2/promise');

async function seedMissingCourses() {
    const conn = await mysql.createConnection({
        host: 'localhost',
        user: 'root',
        password: '1234',
        database: 'attendance_system'
    });

    try {
        const MISSING_COURSES = [
            { course_id: 'CS301', course_name: 'DBMS' },
            { course_id: 'CS302', course_name: 'Data Structures & Algorithms' },
            { course_id: 'CS303', course_name: 'Operating Systems' },
            { course_id: 'CS304', course_name: 'Full Stack Development' },
            { course_id: 'CS305', course_name: 'Design and Analysis of Algorithms' },
            { course_id: 'CS306', course_name: 'Database Management Systems Laboratory' },
            { course_id: 'CS307', course_name: 'Full Stack Development Laboratory' },
            { course_id: 'CS308', course_name: 'Personal & Professional Factor' },
            { course_id: 'CS309', course_name: 'Personal & Professional Factor Laboratory' },
            { course_id: 'CS310', course_name: 'Personality Skills Training I' },
            { course_id: 'CS311', course_name: 'Microprocessors' },
            { course_id: 'CS312', course_name: 'Data Mining and Warehousing' },
            { course_id: 'CS313', course_name: 'Computer Science Laboratory' },
            { course_id: 'CS314', course_name: 'Skill and Personality Development' },
            { course_id: 'CS315', course_name: 'Counseling' },
            { course_id: 'CS316', course_name: 'Library' },
            { course_id: 'CS501', course_name: 'CD' },
            { course_id: 'CS502', course_name: 'Devops' },
            { course_id: 'CS503', course_name: 'ML' },
            { course_id: 'CS504', course_name: 'OE' },
            { course_id: 'CS505', course_name: 'CT Viva' },
            { course_id: 'CS506', course_name: 'CD LAB' },
            { course_id: 'CS507', course_name: 'ML LAB' },
            { course_id: 'CS508', course_name: 'PROJ' },
            { course_id: 'CS509', course_name: 'EVS' },
            { course_id: 'CS510', course_name: 'CT Viva Test' },
            { course_id: 'CS701', course_name: 'SQT' }
        ];

        console.log("Seeding courses...");

        for (const c of MISSING_COURSES) {
            await conn.execute(
                `INSERT INTO courses (course_id, course_name, department, credits, is_active)
                 VALUES (?, ?, 'Computer Science', 3, 1)
                 ON DUPLICATE KEY UPDATE course_name = VALUES(course_name)`,
                [c.course_id, c.course_name]
            );
        }

        console.log("Successfully seeded courses.");

    } catch (e) {
        console.error("Seeding failed:", e);
    } finally {
        await conn.end();
    }
}

seedMissingCourses();
