const mysql = require('mysql2/promise');

async function ensureFSD() {
    const conn = await mysql.createConnection({
        host: 'localhost',
        user: 'root',
        password: '1234',
        database: 'attendance_system'
    });

    try {
        console.log("Ensuring enrollment for FSD (CS304)...");
        const courseId = 'CS304';
        const year = 'II';
        const dept = 'CSE';
        const section = 'E';

        // 1. Double check course exists
        const [course] = await conn.execute("SELECT * FROM courses WHERE course_id = ?", [courseId]);
        if (course.length === 0) {
            console.log("Course CS304 still missing! Seeding again...");
            await conn.execute("INSERT INTO courses (course_id, course_name, department, credits, is_active) VALUES (?, 'Full Stack Development', 'Computer Science', 3, 1)", [courseId]);
        }

        // 2. Enrol students
        const [res] = await conn.execute(
            `INSERT IGNORE INTO student_enrollment (student_id, course_id, total_sessions, attended_sessions, attendance_percentage)
             SELECT student_id, ?, 0, 0, 0
             FROM students
             WHERE TRIM(UPPER(year)) = TRIM(UPPER(?)) 
               AND TRIM(UPPER(department)) = TRIM(UPPER(?)) 
               AND TRIM(UPPER(section)) = TRIM(UPPER(?))`,
            [courseId, year, dept, section]
        );
        console.log(`Enrolled ${res.affectedRows} students for ${courseId}`);

        // 3. Set a sample session so they can see it working
        // If they "started" a session, let's at least give them 1 session recorded.
        const [upd] = await conn.execute(
            `UPDATE student_enrollment se
             JOIN students s ON se.student_id = s.student_id
             SET se.total_sessions = 1,
                 se.attendance_percentage = (se.attended_sessions / 1.0) * 100
             WHERE se.course_id = ? 
               AND TRIM(UPPER(s.year)) = TRIM(UPPER(?)) 
               AND TRIM(UPPER(s.department)) = TRIM(UPPER(?)) 
               AND TRIM(UPPER(s.section)) = TRIM(UPPER(?))`,
            [courseId, year, dept, section]
        );
        console.log(`Initialized ${upd.affectedRows} students to 1 total session.`);

    } catch (e) {
        console.error(e);
    } finally {
        await conn.end();
    }
}
ensureFSD();
