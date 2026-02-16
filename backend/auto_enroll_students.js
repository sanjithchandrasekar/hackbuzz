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
    'II': [
        'CS301', // DBMS
        'CS303', // OS
        'CS304', // FSD
        'CS305', // DAA
        'CS306', // DBMS LAB
        'CS308', // PPF
        'CS309', // PPF LAB
        'CS310', // PST - I
        'CS311', // MP
        'CS312', // DMP
        'CS313', // CS LAB
        'CS314', // SPD
        'CS315', // COUNS
        'CS316'  // LIB
    ],
    'III': [
        'CS501', // CD
        'CS502', // Devops
        'CS503', // ML
        'CS504', // OE
        'CS505', // CT Viva
        'CS506', // CD LAB
        'CS507', // ML LAB
        'CS508', // PROJ
        'CS509', // EVS
        'CS510'  // CT Viva Test
    ],
    'IV': [
        'CS701', // SQT
        'CS702', // CN
        'CS703'  // AI
    ]
};

async function autoEnrollStudents() {
    try {
        console.log('=== AUTO-ENROLLING STUDENTS IN COURSES ===\n');
        
        let totalEnrolled = 0;
        
        for (const [year, courseIds] of Object.entries(YEAR_COURSES)) {
            console.log(`\nProcessing Year ${year} students...`);
            
            // Get all students for this year
            const studentsResult = await pool.query(
                'SELECT student_id, section FROM students WHERE year = $1',
                [year]
            );
            
            console.log(`  Found ${studentsResult.rows.length} students`);
            
            for (const courseId of courseIds) {
                // Check if course exists
                const courseCheck = await pool.query(
                    'SELECT course_name FROM courses WHERE course_id = $1',
                    [courseId]
                );
                
                if (courseCheck.rows.length === 0) {
                    console.log(`  ⚠️ Course ${courseId} not found, skipping...`);
                    continue;
                }
                
                const courseName = courseCheck.rows[0].course_name;
                
                // Enroll all students in this course
                let enrolled = 0;
                for (const student of studentsResult.rows) {
                    try {
                        await pool.query(
                            `INSERT INTO student_enrollment (student_id, course_id, enrollment_date, academic_year, semester, status, total_sessions, attended_sessions, attendance_percentage)
                             VALUES ($1, $2, CURRENT_DATE, '2025-2026', 'Even', 'active', 0, 0, 0)
                             ON CONFLICT (student_id, course_id) DO NOTHING`,
                            [student.student_id, courseId]
                        );
                        enrolled++;
                    } catch (err) {
                        // Skip if already enrolled
                    }
                }
                
                console.log(`  ✅ Enrolled ${enrolled} students in ${courseId} (${courseName})`);
                totalEnrolled += enrolled;
            }
        }
        
        console.log(`\n=== ENROLLMENT COMPLETE ===`);
        console.log(`Total enrollments created: ${totalEnrolled}\n`);
        
        // Verify enrollment by section
        console.log('=== VERIFICATION BY SECTION ===\n');
        const verifyResult = await pool.query(`
            SELECT 
                s.year,
                s.section,
                COUNT(DISTINCT s.student_id) as total_students,
                COUNT(DISTINCT se.student_id) as enrolled_students,
                COUNT(se.enrollment_id) as total_enrollments,
                ROUND(COUNT(se.enrollment_id)::numeric / NULLIF(COUNT(DISTINCT s.student_id), 0), 1) as avg_courses_per_student
            FROM students s
            LEFT JOIN student_enrollment se ON s.student_id = se.student_id
            GROUP BY s.year, s.section
            ORDER BY s.year, s.section
        `);
        
        verifyResult.rows.forEach(row => {
            console.log(`Year ${row.year} Section ${row.section}:`);
            console.log(`  Total Students: ${row.total_students}`);
            console.log(`  Enrolled Students: ${row.enrolled_students}`);
            console.log(`  Total Enrollments: ${row.total_enrollments}`);
            console.log(`  Avg Courses/Student: ${row.avg_courses_per_student}`);
            console.log();
        });
        
        await pool.end();
    } catch (error) {
        console.error('Error:', error.message);
        process.exit(1);
    }
}

autoEnrollStudents();
