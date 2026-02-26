const { Pool } = require('pg');

const pool = new Pool({
    connectionString: "postgresql://postgres.udfphsvzhigupkhdagyx:shanjaym909@aws-1-ap-southeast-1.pooler.supabase.com:6543/postgres?pgbouncer=true",
    ssl: { rejectUnauthorized: false }
});

async function check() {
    try {
        console.log("--- Unique Sections in Students ---");
        const { rows: studentSections } = await pool.query("SELECT DISTINCT section FROM students");
        console.table(studentSections);

        console.log("\n--- Unique Sections in Sessions ---");
        const { rows: sessionSections } = await pool.query("SELECT DISTINCT section FROM sessions");
        console.table(sessionSections);

        console.log("\n--- Sample Sessions for FSD ---");
        const { rows: sessions } = await pool.query(
            "SELECT session_id, course_id, section, class_name, created_at FROM sessions WHERE UPPER(course_id) LIKE '%FSD%' OR UPPER(class_name) LIKE '%FSD%' ORDER BY created_at DESC LIMIT 5"
        );
        console.table(sessions);

        console.log("\n--- Shanjay Mohanraj details ---");
        const { rows: st } = await pool.query("SELECT * FROM students WHERE first_name ILIKE '%Shanjay%' OR student_id = '24CSL364'");
        console.table(st.map(s => ({ id: s.student_id, name: s.first_name, year: s.year, dept: s.department, sec: s.section })));

    } catch (err) {
        console.error(err);
    } finally {
        await pool.end();
    }
}

check();
