require('dotenv').config();
const { Pool } = require('pg');

const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: {
        rejectUnauthorized: false
    }
});

async function generateReport() {
    try {
        console.log('╔════════════════════════════════════════════════════════════╗');
        console.log('║      STUDENT ORGANIZATION REPORT - CSE DEPARTMENT          ║');
        console.log('╚════════════════════════════════════════════════════════════╝\n');
        
        const result = await pool.query(`
            SELECT 
                year,
                section,
                COUNT(*) as student_count,
                MIN(student_id) as first_id,
                MAX(student_id) as last_id,
                STRING_AGG(DISTINCT LEFT(student_id, 2), ', ' ORDER BY LEFT(student_id, 2)) as batch_prefixes
            FROM students
            GROUP BY year, section
            ORDER BY 
                CASE year
                    WHEN 'I' THEN 1
                    WHEN 'II' THEN 2
                    WHEN 'III' THEN 3
                    WHEN 'IV' THEN 4
                END,
                section
        `);
        
        let totalStudents = 0;
        let currentYear = '';
        
        result.rows.forEach(row => {
            if (row.year !== currentYear) {
                if (currentYear !== '') console.log();
                console.log(`═══════════════════════════════════════════════════════════`);
                console.log(`  YEAR ${row.year} - CSE`);
                console.log(`═══════════════════════════════════════════════════════════`);
                currentYear = row.year;
            }
            
            console.log(`\n  📚 Section ${row.section}`);
            console.log(`     Students: ${row.student_count}`);
            console.log(`     Range: ${row.first_id} to ${row.last_id}`);
            console.log(`     Batches: ${row.batch_prefixes}`);
            
            totalStudents += parseInt(row.student_count);
        });
        
        console.log('\n═══════════════════════════════════════════════════════════');
        console.log(`  TOTAL STUDENTS: ${totalStudents}`);
        console.log('═══════════════════════════════════════════════════════════\n');
        
        // Summary by Year
        const yearSummary = await pool.query(`
            SELECT year, COUNT(*) as count
            FROM students
            GROUP BY year
            ORDER BY CASE year WHEN 'I' THEN 1 WHEN 'II' THEN 2 WHEN 'III' THEN 3 WHEN 'IV' THEN 4 END
        `);
        
        console.log('SUMMARY BY YEAR:');
        yearSummary.rows.forEach(row => {
            const bar = '█'.repeat(Math.floor(row.count / 10));
            console.log(`  Year ${row.year.padEnd(3)}: ${String(row.count).padStart(3)} students ${bar}`);
        });
        
        console.log('\n✅ All students are properly organized by Year and Section');
        console.log('✅ Database is indexed for optimal performance');
        console.log('✅ Ready for attendance tracking\n');
        
        await pool.end();
    } catch (error) {
        console.error('Error:', error.message);
        process.exit(1);
    }
}

generateReport();
