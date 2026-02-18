const { Pool } = require('pg');
const pool = new Pool({
    connectionString: 'postgresql://postgres.udfphsvzhigupkhdagyx:shanjaym909@aws-1-ap-southeast-1.pooler.supabase.com:6543/postgres?pgbouncer=true',
    ssl: { rejectUnauthorized: false }
});

function normalizeSection(section) {
    let norm = (section || '').toUpperCase();
    if (norm.length > 1 && norm.includes('-')) norm = norm.split('-').pop();
    else if (norm.length > 1) { const m = norm.match(/[A-Z]$/); if (m) norm = m[0]; }
    return norm;
}

async function test() {
    try {
        const queryParams = { department: 'CSE', year: 'II', section: 'E' };
        let query = 'SELECT student_id, first_name, last_name, email, department, year, class_name, section FROM students WHERE 1=1';
        const params = [];

        if (queryParams.department) {
            params.push(queryParams.department);
            query += ` AND UPPER(department) = UPPER($${params.length})`;
        }
        if (queryParams.year) {
            params.push(queryParams.year);
            query += ` AND UPPER(year) = UPPER($${params.length})`;
        }
        if (queryParams.section) {
            const normSection = normalizeSection(queryParams.section);
            params.push(normSection);
            query += ` AND (UPPER(section) = UPPER($${params.length}) OR UPPER(class_name) LIKE '%' || UPPER($${params.length}) || '%')`;
        }

        query += ' ORDER BY student_id';
        console.log('Query:', query);
        console.log('Params:', params);

        const result = await pool.query(query, params);
        console.log('Results count:', result.rowCount);
        if (result.rowCount > 0) {
            console.log('First student:', result.rows[0].first_name);
        }
        process.exit(0);
    } catch (err) {
        console.error(err);
        process.exit(1);
    }
}
test();
