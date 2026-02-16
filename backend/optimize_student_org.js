require('dotenv').config();
const { Pool } = require('pg');

const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: {
        rejectUnauthorized: false
    }
});

async function optimizeStudentOrganization() {
    try {
        console.log('=== OPTIMIZING STUDENT ORGANIZATION ===\n');
        
        // 1. Add indexes for better query performance
        console.log('Adding database indexes for faster queries...');
        
        await pool.query(`
            CREATE INDEX IF NOT EXISTS idx_students_year_section 
            ON students(year, section)
        `);
        console.log('✅ Created index: idx_students_year_section');
        
        await pool.query(`
            CREATE INDEX IF NOT EXISTS idx_students_dept_year_section 
            ON students(department, year, section)
        `);
        console.log('✅ Created index: idx_students_dept_year_section');
        
        await pool.query(`
            CREATE INDEX IF NOT EXISTS idx_students_section 
            ON students(section)
        `);
        console.log('✅ Created index: idx_students_section');
        
        // 2. Create a view for easy class list retrieval
        console.log('\nCreating database view for class lists...');
        
        await pool.query(`
            CREATE OR REPLACE VIEW vw_class_organization AS
            SELECT 
                year,
                department,
                section,
                COUNT(*) as student_count,
                ARRAY_AGG(student_id ORDER BY student_id) as student_ids,
                MIN(student_id) as first_student,
                MAX(student_id) as last_student
            FROM students
            GROUP BY year, department, section
            ORDER BY year, section
        `);
        console.log('✅ Created view: vw_class_organization');
        
        // 3. Test the view
        console.log('\n=== CLASS ORGANIZATION SUMMARY ===\n');
        const viewResult = await pool.query('SELECT * FROM vw_class_organization ORDER BY year, section');
        
        viewResult.rows.forEach(row => {
            console.log(`Year ${row.year} - ${row.department} - Section ${row.section}`);
            console.log(`  Total Students: ${row.student_count}`);
            console.log(`  Student IDs: ${row.first_student} to ${row.last_student}`);
            console.log();
        });
        
        // 4. Verify enrollment table organization
        console.log('=== ENROLLMENT ORGANIZATION CHECK ===\n');
        const enrollResult = await pool.query(`
            SELECT 
                s.year,
                s.section,
                COUNT(DISTINCT se.student_id) as enrolled_students,
                COUNT(DISTINCT se.course_id) as unique_courses
            FROM students s
            LEFT JOIN student_enrollment se ON s.student_id = se.student_id
            GROUP BY s.year, s.section
            ORDER BY s.year, s.section
        `);
        
        enrollResult.rows.forEach(row => {
            console.log(`Year ${row.year} Section ${row.section}:`);
            console.log(`  Enrolled: ${row.enrolled_students} students`);
            console.log(`  Courses: ${row.unique_courses}`);
            console.log();
        });
        
        console.log('✅ OPTIMIZATION COMPLETE!\n');
        console.log('Students are properly organized by:');
        console.log('  1. Year (I, II, III, IV)');
        console.log('  2. Department (CSE)');
        console.log('  3. Section (A, B, C, D, E, F)');
        console.log('\nDatabase is indexed and optimized for fast queries.');
        
        await pool.end();
    } catch (error) {
        console.error('Error:', error.message);
        process.exit(1);
    }
}

optimizeStudentOrganization();
