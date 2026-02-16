require('dotenv').config();
const { Pool } = require('pg');

const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: {
        rejectUnauthorized: false
    }
});

async function checkCSL() {
    try {
        console.log('\n=== LATERAL ENTRY (CSL) STUDENTS ANALYSIS ===\n');
        
        // Get all CSL students
        const result = await pool.query(
            `SELECT student_id, first_name, last_name, year, section
             FROM students 
             WHERE student_id LIKE '%CSL%'
             ORDER BY student_id`
        );
        
        console.log(`Total CSL students: ${result.rows.length}\n`);
        
        // Group by year
        const byYear = {};
        result.rows.forEach(s => {
            if (!byYear[s.year]) byYear[s.year] = [];
            byYear[s.year].push(s);
        });
        
        Object.keys(byYear).sort().forEach(year => {
            console.log(`\n=== YEAR ${year} CSL STUDENTS ===`);
            const students = byYear[year];
            
            // Group by section
            const bySection = {};
            students.forEach(s => {
                if (!bySection[s.section]) bySection[s.section] = [];
                bySection[s.section].push(s);
            });
            
            console.log(`\nDistribution across sections:`);
            Object.keys(bySection).sort().forEach(section => {
                const sectionStudents = bySection[section];
                const rollNums = sectionStudents.map(s => s.student_id).join(', ');
                console.log(`  Section ${section}: ${sectionStudents.length} students`);
                console.log(`    Roll numbers: ${rollNums}`);
            });
            
            // Show all students
            console.log(`\nAll Year ${year} CSL students:`);
            students.forEach(s => {
                console.log(`  ${s.student_id} - ${s.first_name} ${s.last_name} (Section ${s.section})`);
            });
        });
        
        // Check roll number ranges
        console.log('\n\n=== CSL ROLL NUMBER ANALYSIS ===\n');
        
        const year2CSL = result.rows.filter(s => s.year === 'II');
        if (year2CSL.length > 0) {
            const rollNums = year2CSL.map(s => parseInt(s.student_id.match(/\d+$/)[0]));
            const minRoll = Math.min(...rollNums);
            const maxRoll = Math.max(...rollNums);
            
            console.log(`Year II CSL Range: 24CSL${String(minRoll).padStart(3, '0')} - 24CSL${String(maxRoll).padStart(3, '0')}`);
            console.log(`Expected range covers: ${maxRoll - minRoll + 1} numbers`);
            console.log(`Actual students: ${year2CSL.length}`);
            
            // Check for gaps
            const present = new Set(rollNums);
            const missing = [];
            for (let i = minRoll; i <= maxRoll; i++) {
                if (!present.has(i)) {
                    missing.push(i);
                }
            }
            
            if (missing.length > 0) {
                console.log(`\nMissing roll numbers: ${missing.map(n => `24CSL${String(n).padStart(3, '0')}`).join(', ')}`);
            }
            
            console.log(`\nCurrent distribution:`);
            const distribution = {};
            year2CSL.forEach(s => {
                if (!distribution[s.section]) distribution[s.section] = 0;
                distribution[s.section]++;
            });
            Object.keys(distribution).sort().forEach(sec => {
                console.log(`  Section ${sec}: ${distribution[sec]} CSL students`);
            });
        }
        
    } catch (error) {
        console.error('Error:', error.message);
    } finally {
        await pool.end();
    }
}

checkCSL();
