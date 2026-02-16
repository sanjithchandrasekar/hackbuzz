require('dotenv').config();
const { Pool } = require('pg');

const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: {
        rejectUnauthorized: false
    }
});

async function checkStudentsForClass() {
    try {
        const year = 'II';
        const dept = 'CSE';
        const section = 'E';
        
        console.log(`Checking students for Year ${year}, ${dept}, Section ${section}...\n`);
        
        // Test with different query variations
        
        // 1. Exact match
        const result1 = await pool.query(
            `SELECT student_id, first_name, last_name, year, department, section 
             FROM students 
             WHERE year = $1 AND department = $2 AND section = $3`,
            [year, dept, section]
        );
        console.log(`Query 1 (Exact match): ${result1.rows.length} students`);
        
        // 2. UPPER case match
        const result2 = await pool.query(
            `SELECT student_id, first_name, last_name, year, department, section 
             FROM students 
             WHERE UPPER(year) = UPPER($1) AND UPPER(department) = UPPER($2) AND UPPER(section) = UPPER($3)`,
            [year, dept, section]
        );
        console.log(`Query 2 (UPPER match): ${result2.rows.length} students`);
        
        // 3. TRIM + UPPER match
        const result3 = await pool.query(
            `SELECT student_id, first_name, last_name, year, department, section 
             FROM students 
             WHERE TRIM(UPPER(year)) = TRIM(UPPER($1)) 
               AND TRIM(UPPER(department)) = TRIM(UPPER($2)) 
               AND TRIM(UPPER(section)) = TRIM(UPPER($3))`,
            [year, dept, section]
        );
        console.log(`Query 3 (TRIM + UPPER match): ${result3.rows.length} students`);
        
        // 4. Show all Year II CSE students with their sections
        const result4 = await pool.query(
            `SELECT DISTINCT section, year, department, COUNT(*) as count
             FROM students 
             WHERE TRIM(UPPER(year)) = TRIM(UPPER($1)) 
               AND TRIM(UPPER(department)) = TRIM(UPPER($2))
             GROUP BY section, year, department
             ORDER BY section`,
            [year, dept]
        );
        console.log(`\nAll Year II CSE sections:`);
        result4.rows.forEach(r => {
            console.log(`  Section '${r.section}' (Year: '${r.year}', Dept: '${r.department}'): ${r.count} students`);
        });
        
        // 5. Show sample students from any section E
        const result5 = await pool.query(
            `SELECT student_id, first_name, last_name, year, department, section 
             FROM students 
             WHERE section ILIKE '%E%'
             LIMIT 10`
        );
        console.log(`\nSample students with section containing 'E':`);
        result5.rows.forEach(s => {
            console.log(`  ${s.student_id}: ${s.first_name} ${s.last_name} - Year: '${s.year}', Dept: '${s.department}', Section: '${s.section}'`);
        });
        
        await pool.end();
    } catch (error) {
        console.error('Error:', error.message);
        process.exit(1);
    }
}

checkStudentsForClass();
