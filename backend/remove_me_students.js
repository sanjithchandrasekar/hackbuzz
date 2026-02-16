require('dotenv').config();
const { Pool } = require('pg');

const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: {
        rejectUnauthorized: false
    }
});

// Students to remove from the nominal rolls in the images
const studentsToRemove = [
    // 2025 Batch - ME CSE (Year I)
    '25MSR001', '25MSR002', '25MSR003', '25MSR004', '25MSR005', '25MSR006',
    '25MSR007', '25MSR008', '25MSR009', '25MSR010', '25MSR011', '25MSR012',
    
    // 2024 Batch - ME CSE (Year II)
    '24MSR001', '24MSR002', '24MSR004', '24MSR005', '24MSR006', '24MSR007',
    '24MSR008', '24MSR010'
];

async function removeStudents() {
    try {
        console.log('=== REMOVING ME CSE STUDENTS ===\n');
        
        // Check which students exist
        const checkResult = await pool.query(
            `SELECT student_id, first_name, last_name, year, section 
             FROM students 
             WHERE student_id = ANY($1)
             ORDER BY student_id`,
            [studentsToRemove]
        );
        
        console.log(`Found ${checkResult.rows.length} students to remove:\n`);
        checkResult.rows.forEach(s => {
            console.log(`  ${s.student_id}: ${s.first_name} ${s.last_name} (Year ${s.year}, Section ${s.section})`);
        });
        
        if (checkResult.rows.length === 0) {
            console.log('\n❌ No students found to remove!');
            await pool.end();
            return;
        }
        
        console.log('\n--- Starting Deletion ---\n');
        
        // 1. Delete from student_enrollment first (foreign key)
        const enrollResult = await pool.query(
            'DELETE FROM student_enrollment WHERE student_id = ANY($1) RETURNING student_id',
            [studentsToRemove]
        );
        console.log(`✅ Deleted ${enrollResult.rowCount} enrollment records`);
        
        // 2. Delete from student_weekly_schedule
        const scheduleResult = await pool.query(
            'DELETE FROM student_weekly_schedule WHERE student_id = ANY($1) RETURNING student_id',
            [studentsToRemove]
        );
        console.log(`✅ Deleted ${scheduleResult.rowCount} schedule records`);
        
        // 3. Delete from attendance_logs
        const attendanceResult = await pool.query(
            'DELETE FROM attendance_logs WHERE student_id = ANY($1) RETURNING log_id',
            [studentsToRemove]
        );
        console.log(`✅ Deleted ${attendanceResult.rowCount} attendance records`);
        
        // 4. Delete from device_registry
        const deviceResult = await pool.query(
            'DELETE FROM device_registry WHERE current_student_id = ANY($1) RETURNING device_fingerprint',
            [studentsToRemove]
        );
        console.log(`✅ Deleted ${deviceResult.rowCount} device registrations`);
        
        // 5. Finally, delete from students table
        const studentResult = await pool.query(
            'DELETE FROM students WHERE student_id = ANY($1) RETURNING student_id, first_name, last_name',
            [studentsToRemove]
        );
        
        console.log(`\n✅ Successfully removed ${studentResult.rowCount} students:\n`);
        studentResult.rows.forEach(s => {
            console.log(`  ❌ ${s.student_id}: ${s.first_name} ${s.last_name}`);
        });
        
        // Verify deletion
        console.log('\n--- Verification ---\n');
        const verifyResult = await pool.query(
            'SELECT COUNT(*) as count FROM students WHERE student_id = ANY($1)',
            [studentsToRemove]
        );
        
        if (verifyResult.rows[0].count === 0) {
            console.log('✅ All ME CSE students successfully removed from database!');
        } else {
            console.log(`⚠️ Warning: ${verifyResult.rows[0].count} students still remain`);
        }
        
        // Show updated totals
        const totalResult = await pool.query(`
            SELECT year, COUNT(*) as count 
            FROM students 
            GROUP BY year 
            ORDER BY year
        `);
        
        console.log('\n=== UPDATED STUDENT COUNTS ===\n');
        totalResult.rows.forEach(r => {
            console.log(`  Year ${r.year}: ${r.count} students`);
        });
        
        const grandTotal = await pool.query('SELECT COUNT(*) as count FROM students');
        console.log(`\n  TOTAL: ${grandTotal.rows[0].count} students\n`);
        
        await pool.end();
    } catch (error) {
        console.error('❌ Error:', error.message);
        process.exit(1);
    }
}

removeStudents();
