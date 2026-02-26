const { Pool } = require('pg');

const pool = new Pool({
    // Use direct connection (no pgbouncer, port 5432)
    connectionString: "postgresql://postgres.udfphsvzhigupkhdagyx:shanjaym909@db.udfphsvzhigupkhdagyx.supabase.co:5432/postgres",
    ssl: { rejectUnauthorized: false }
});

async function check() {
    try {
        console.log("\n--- Unique Sections in Students ---");
        const { rows: studentSections } = await pool.query("SELECT DISTINCT section FROM students");
        console.table(studentSections);

        console.log("\n--- Unique Sections in Sessions ---");
        const { rows: sessionSections } = await pool.query("SELECT DISTINCT section FROM sessions");
        console.table(sessionSections);

        console.log("\n--- Sample Sessions for FSD ---");
        const { rows: sessions } = await pool.query(
            "SELECT session_id, course_id, section, class_name, created_at FROM sessions WHERE UPPER(course_id) LIKE '%FSD%' OR UPPER(class_name) LIKE '%FSD%' ORDER BY created_at DESC LIMIT 10"
        );
        console.table(sessions);

    } catch (err) {
        console.error("Connection failed:", err.message);
    } finally {
        await pool.end();
    }
}

check();
