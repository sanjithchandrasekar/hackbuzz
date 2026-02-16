require('dotenv').config();
const { Pool } = require('pg');

const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: {
        rejectUnauthorized: false
    }
});

// Course mappings by year
const YEAR_COURSES = {
    'II': ['CS301', 'CS303', 'CS304', 'CS305', 'CS306', 'CS308', 'CS309', 'CS310', 'CS311', 'CS312', 'CS313', 'CS314', 'CS315', 'CS316'],
    'III': ['CS501', 'CS502', 'CS503', 'CS504', 'CS505', 'CS506', 'CS507', 'CS508', 'CS509', 'CS510'],
    'IV': ['CS701', 'CS702', 'CS703']
};

async function bulkEnrollStudents() {
    try {
        console.log('=== BULK ENROLLING STUDENTS ===\n');
        
        for (const [year, courseIds] of Object.entries(YEAR_COURSES)) {
            console.log(`Processing Year ${year}...`);
            
            for (const courseId of courseIds) {
                // Bulk insert using a single query
                const result = await pool.query(`
                    INSERT INTO student_enrollment (student_id, course_id, enrollment_date, academic_year, semester, status, total_sessions, attended_sessions, attendance_percentage)
                    SELECT 
                        s.student_id,
                        $1 as course_id,
                        CURRENT_DATE,
                        '2025-2026',
                        'Even',
                        'active',
                        0,
                        0,
                        0
                    FROM students s
                    WHERE s.year = $2
                    ON CONFLICT (student_id, course_id) DO NOTHING
                    RETURNING student_id
                `, [courseId, year]);
                
                console.log(`  ✅ ${courseId}: ${result.rowCount} students enrolled`);
            }
        }
        
        console.log('\n=== FINAL REPORT ===\n');
        
        const reportResult = await pool.query(`
            SELECT 
                s.year,
                s.section,
                COUNT(DISTINCT s.student_id) as students,
                COUNT(se.enrollment_id) as enrollments,
                ROUND(COUNT(se.enrollment_id)::numeric / NULLIF(COUNT(DISTINCT s.student_id), 0), 0) as courses_per_student
            FROM students s
            LEFT JOIN student_enrollment se ON s.student_id = se.student_id
            WHERE s.year IN ('II', 'III', 'IV')
            GROUP BY s.year, s.section
            ORDER BY s.year, s.section
        `);
        
        console.log('Enrollment by Class Section:');
        console.log('Year | Sec | Students | Enrollments | Courses/Student');
        console.log('-----|-----|----------|-------------|----------------');
        reportResult.rows.forEach(r => {
            console.log(`  ${r.year.padEnd(2)}  |  ${r.section}  |   ${String(r.students).padStart(3)}    |    ${String(r.enrollments).padStart(4)}     |       ${r.courses_per_student}`);
        });
        
        await pool.end();
        console.log('\n✅ Bulk enrollment complete!');
    } catch (error) {
        console.error('Error:', error.message);
        process.exit(1);
    }
}

bulkEnrollStudents();
