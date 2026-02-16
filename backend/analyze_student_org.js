require('dotenv').config();
const { Pool } = require('pg');

const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: {
        rejectUnauthorized: false
    }
});

async function analyzeStudentOrganization() {
    try {
        console.log('=== ANALYZING STUDENT ORGANIZATION ===\n');
        
        // 1. Get overall count
        const totalResult = await pool.query('SELECT COUNT(*) as count FROM students');
        console.log(`Total students in database: ${totalResult.rows[0].count}\n`);
        
        // 2. Breakdown by Year
        const yearResult = await pool.query(`
            SELECT year, COUNT(*) as count 
            FROM students 
            GROUP BY year 
            ORDER BY year
        `);
        console.log('Students by Year:');
        yearResult.rows.forEach(r => {
            console.log(`  Year ${r.year}: ${r.count} students`);
        });
        
        // 3. Breakdown by Department
        const deptResult = await pool.query(`
            SELECT department, COUNT(*) as count 
            FROM students 
            GROUP BY department 
            ORDER BY department
        `);
        console.log('\nStudents by Department:');
        deptResult.rows.forEach(r => {
            console.log(`  ${r.department}: ${r.count} students`);
        });
        
        // 4. Detailed breakdown by Year + Section
        const detailResult = await pool.query(`
            SELECT year, department, section, COUNT(*) as count 
            FROM students 
            GROUP BY year, department, section 
            ORDER BY year, section
        `);
        console.log('\nDetailed breakdown (Year/Dept/Section):');
        detailResult.rows.forEach(r => {
            console.log(`  Year ${r.year} - ${r.department} - Section ${r.section}: ${r.count} students`);
        });
        
        // 5. Check for data quality issues
        const issuesResult = await pool.query(`
            SELECT 
                COUNT(*) FILTER (WHERE year IS NULL OR year = '') as missing_year,
                COUNT(*) FILTER (WHERE department IS NULL OR department = '') as missing_dept,
                COUNT(*) FILTER (WHERE section IS NULL OR section = '') as missing_section,
                COUNT(*) FILTER (WHERE first_name IS NULL OR first_name = '') as missing_name
            FROM students
        `);
        console.log('\nData Quality Check:');
        const issues = issuesResult.rows[0];
        console.log(`  Missing Year: ${issues.missing_year}`);
        console.log(`  Missing Department: ${issues.missing_dept}`);
        console.log(`  Missing Section: ${issues.missing_section}`);
        console.log(`  Missing Name: ${issues.missing_name}`);
        
        // 6. Sample students from each section
        console.log('\nSample students from each section:');
        const sampleResult = await pool.query(`
            SELECT DISTINCT ON (year, section) 
                student_id, first_name, last_name, year, department, section
            FROM students
            ORDER BY year, section, student_id
        `);
        sampleResult.rows.forEach(s => {
            console.log(`  ${s.student_id}: ${s.first_name} ${s.last_name} - Year ${s.year}, ${s.department}, Section ${s.section}`);
        });
        
        // 7. Check for duplicate student IDs
        const dupResult = await pool.query(`
            SELECT student_id, COUNT(*) as count 
            FROM students 
            GROUP BY student_id 
            HAVING COUNT(*) > 1
        `);
        if (dupResult.rows.length > 0) {
            console.log('\n⚠️ WARNING: Duplicate student IDs found:');
            dupResult.rows.forEach(r => {
                console.log(`  ${r.student_id}: ${r.count} copies`);
            });
        } else {
            console.log('\n✅ No duplicate student IDs found');
        }
        
        await pool.end();
    } catch (error) {
        console.error('Error:', error.message);
        process.exit(1);
    }
}

analyzeStudentOrganization();
