/**
 * Add CSL students to Year II CSE Section A and remove duplicates
 */

const { Pool } = require('pg');
require('dotenv').config();

const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: { rejectUnauthorized: false }
});

const newStudents = [
    { student_id: '24CSL359', first_name: 'AMUTHAN ABISHEK', last_name: 'NIRANJAN A', year: 'II', department: 'CSE', section: 'A' },
    { student_id: '24CSL360', first_name: 'ARIKARASUDHAN', last_name: 'R', year: 'II', department: 'CSE', section: 'A' },
    { student_id: '24CSL361', first_name: 'ARULKUMARAN', last_name: 'S', year: 'II', department: 'CSE', section: 'A' },
    { student_id: '24CSL362', first_name: 'ATITYA RAM', last_name: 'S', year: 'II', department: 'CSE', section: 'A' },
    { student_id: '24CSL370', first_name: 'MEGALA', last_name: 'G', year: 'II', department: 'CSE', section: 'A' }
];

async function addStudents() {
    console.log('=== Adding CSL Students to Year II CSE Section A ===\n');

    try {
        // First, check current state
        console.log('Checking existing students...');
        for (const student of newStudents) {
            const { rows } = await pool.query(
                'SELECT student_id, first_name, last_name, year, department, section FROM students WHERE student_id = $1',
                [student.student_id]
            );
            
            if (rows.length > 0) {
                const existing = rows[0];
                const fullName = `${existing.first_name} ${existing.last_name}`;
                console.log(`✓ ${student.student_id} already exists: ${fullName} (${existing.year}-${existing.department}-${existing.section})`);
                
                // Update if section is different
                if (existing.section !== student.section) {
                    await pool.query(
                        'UPDATE students SET section = $1 WHERE student_id = $2',
                        [student.section, student.student_id]
                    );
                    console.log(`  → Updated section from ${existing.section} to ${student.section}`);
                }
            } else {
                console.log(`✗ ${student.student_id} does not exist - will be added`);
            }
        }

        console.log('\n--- Adding/Updating Students ---\n');

        for (const student of newStudents) {
            const result = await pool.query(
                `INSERT INTO students (student_id, first_name, last_name, year, department, section, email, phone)
                 VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
                 ON CONFLICT (student_id) 
                 DO UPDATE SET 
                    first_name = EXCLUDED.first_name,
                    last_name = EXCLUDED.last_name,
                    year = EXCLUDED.year,
                    department = EXCLUDED.department,
                    section = EXCLUDED.section,
                    updated_at = CURRENT_TIMESTAMP
                 RETURNING student_id, first_name, last_name, section`,
                [
                    student.student_id,
                    student.first_name,
                    student.last_name,
                    student.year,
                    student.department,
                    student.section,
                    `${student.student_id.toLowerCase()}@student.edu`,
                    '0000000000'
                ]
            );
            
            const fullName = `${result.rows[0].first_name} ${result.rows[0].last_name}`;
            console.log(`✓ ${result.rows[0].student_id} - ${fullName} (Section ${result.rows[0].section})`);
        }

        // Remove duplicates (if any exist with same name but different student_id)
        console.log('\n--- Checking for Duplicates ---\n');
        
        for (const student of newStudents) {
            const fullName = `${student.first_name} ${student.last_name}`;
            const { rows: duplicates } = await pool.query(
                `SELECT student_id, first_name, last_name, year, department, section 
                 FROM students 
                 WHERE (UPPER(first_name) = UPPER($1) AND UPPER(last_name) = UPPER($2))
                   AND student_id != $3
                   AND year = $4
                   AND department = $5`,
                [student.first_name, student.last_name, student.student_id, student.year, student.department]
            );
            
            if (duplicates.length > 0) {
                console.log(`⚠ Found ${duplicates.length} duplicate(s) for ${fullName}:`);
                for (const dup of duplicates) {
                    const dupName = `${dup.first_name} ${dup.last_name}`;
                    console.log(`  → ${dup.student_id} - ${dupName} (${dup.year}-${dup.department}-${dup.section})`);
                    
                    // Delete the duplicate
                    await pool.query('DELETE FROM students WHERE student_id = $1', [dup.student_id]);
                    console.log(`  ✓ Deleted duplicate: ${dup.student_id}`);
                }
            }
        }

        // Final verification
        console.log('\n--- Final Verification ---\n');
        
        const { rows: finalList } = await pool.query(
            `SELECT student_id, first_name, last_name, year, department, section 
             FROM students 
             WHERE student_id = ANY($1)
             ORDER BY student_id`,
            [newStudents.map(s => s.student_id)]
        );
        
        console.log('Students now in database:');
        finalList.forEach(s => {
            const fullName = `${s.first_name} ${s.last_name}`;
            console.log(`  ${s.student_id} - ${fullName} (${s.year}-${s.department}-${s.section})`);
        });

        // Count Year II CSE Section A students
        const { rows: countRows } = await pool.query(
            `SELECT COUNT(*) as count 
             FROM students 
             WHERE year = 'II' AND department = 'CSE' AND section = 'A'`
        );
        
        console.log(`\n✓ Total students in Year II CSE Section A: ${countRows[0].count}`);
        
        console.log('\n=== Operation Successful ===');

    } catch (error) {
        console.error('Error:', error.message);
        throw error;
    } finally {
        await pool.end();
    }
}

addStudents();
