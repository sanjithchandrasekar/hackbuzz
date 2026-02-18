const { Pool } = require('pg');
const pool = new Pool({
    connectionString: 'postgresql://postgres.udfphsvzhigupkhdagyx:shanjaym909@aws-1-ap-southeast-1.pooler.supabase.com:6543/postgres?pgbouncer=true',
    ssl: { rejectUnauthorized: false }
});

const TIMETABLES_YEAR_II = {
    'E': { 'Monday-1': 'FSD', 'Monday-2': 'DBMS LAB', 'Monday-3': 'DBMS LAB', 'Monday-4': 'DBMS LAB', 'Monday-5': 'SPD', 'Monday-6': 'COUNS', 'Monday-7': 'LIB', 'Tuesday-1': 'DAA', 'Tuesday-2': 'PPF', 'Tuesday-3': 'PST - I', 'Tuesday-4': 'PST - I', 'Tuesday-5': 'PPF', 'Tuesday-6': 'DBMS', 'Tuesday-7': 'DAA', 'Wednesday-1': 'OS', 'Wednesday-2': 'PPF LAB', 'Wednesday-3': 'PPF LAB', 'Wednesday-4': 'PPF LAB', 'Wednesday-5': 'PST - I', 'Wednesday-6': 'PST - I', 'Wednesday-7': 'OS', 'Thursday-1': 'DBMS', 'Thursday-2': 'CS LAB', 'Thursday-3': 'CS LAB', 'Thursday-4': 'CS LAB', 'Thursday-5': 'OS', 'Thursday-6': 'FSD', 'Thursday-7': 'DAA', 'Friday-1': 'OS', 'Friday-2': 'DAA', 'Friday-3': 'FSD', 'Friday-4': 'DBMS', 'Friday-5': 'DBMS LAB', 'Friday-6': 'DBMS LAB', 'Friday-7': 'DBMS LAB', 'Saturday-1': 'FSD', 'Saturday-2': 'DBMS', 'Saturday-3': 'PPF', 'Saturday-4': 'DAA', 'Saturday-5': 'MP', 'Saturday-6': 'DMP', 'Saturday-7': 'DMP' }
};

async function seedSchedule() {
    try {
        console.log('Seeding schedules for Section E...');
        const { rows: students } = await pool.query("SELECT student_id FROM students WHERE UPPER(year) = 'II' AND UPPER(section) = 'E'");

        let count = 0;
        const timetable = TIMETABLES_YEAR_II['E'];

        for (const student of students) {
            for (const key in timetable) {
                const [day, periodStr] = key.split('-');
                const period = parseInt(periodStr);
                const courseName = timetable[key];

                await pool.query(`
                    INSERT INTO student_weekly_schedule (student_id, day, period, course_id, course_name)
                    VALUES ($1, $2, $3, $4, $5)
                    ON CONFLICT (student_id, day, period) DO UPDATE SET course_name = EXCLUDED.course_name
                `, [student.student_id, day, period, courseName, courseName]);
            }
            count++;
        }
        console.log(`Updated schedules for ${count} students.`);
        process.exit(0);
    } catch (err) {
        console.error('Schedule seed error:', err);
        process.exit(1);
    }
}
seedSchedule();
