require('dotenv').config();
const { Pool } = require('pg');

const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: {
        rejectUnauthorized: false
    }
});

async function findMisplacedStudents() {
    try {
        console.log('\n=== FINDING MISPLACED STUDENTS ===\n');
        
        // Check students 213-239 (should be in D)
        const range1 = await pool.query(
            `SELECT student_id, section 
             FROM students 
             WHERE year = 'II' 
               AND student_id >= '24CSR213' 
               AND student_id <= '24CSR239'
             ORDER BY student_id`
        );
        
        console.log('Students 24CSR213-239 (should be in Section D):');
        if (range1.rows.length === 0) {
            console.log('  None found\n');
        } else {
            const bySection = {};
            range1.rows.forEach(r => {
                if (!bySection[r.section]) bySection[r.section] = [];
                bySection[r.section].push(r.student_id);
            });
            Object.keys(bySection).forEach(sec => {
                console.log(`  Section ${sec}: ${bySection[sec].length} students`);
            });
            console.log();
        }
        
        // Check students 333-358 (should be in F)
        const range2 = await pool.query(
            `SELECT student_id, section 
             FROM students 
             WHERE year = 'II' 
               AND student_id >= '24CSR333' 
               AND student_id <= '24CSR358'
             ORDER BY student_id`
        );
        
        console.log('Students 24CSR333-358 (should be in Section F):');
        if (range2.rows.length === 0) {
            console.log('  None found\n');
        } else {
            const bySection = {};
            range2.rows.forEach(r => {
                if (!bySection[r.section]) bySection[r.section] = [];
                bySection[r.section].push(r.student_id);
            });
            Object.keys(bySection).forEach(sec => {
                console.log(`  Section ${sec}: ${bySection[sec].length} students (${bySection[sec][0]} - ${bySection[sec][bySection[sec].length-1]})`);
            });
            console.log();
        }
        
        // Show what needs to be moved
        console.log('=== REQUIRED MOVES ===\n');
        
        const moves = [];
        
        // Students 213-239 from C to D
        range1.rows.forEach(r => {
            if (r.section === 'C') {
                moves.push({ id: r.student_id, from: 'C', to: 'D' });
            }
        });
        
        // Students 333-358 from C to F
        range2.rows.forEach(r => {
            if (r.section === 'C') {
                moves.push({ id: r.student_id, from: 'C', to: 'F' });
            }
        });
        
        if (moves.length === 0) {
            console.log('No moves needed (students already in correct sections or missing)\n');
        } else {
            console.log(`Total students to move: ${moves.length}\n`);
            
            const byMove = {};
            moves.forEach(m => {
                const key = `${m.from} → ${m.to}`;
                if (!byMove[key]) byMove[key] = 0;
                byMove[key]++;
            });
            
            Object.keys(byMove).forEach(move => {
                console.log(`  ${move}: ${byMove[move]} students`);
            });
            console.log();
        }
        
        // Show exact students to move
        console.log('=== STUDENTS TO MOVE ===\n');
        moves.forEach(m => {
            console.log(`${m.id}: Section ${m.from} → Section ${m.to}`);
        });
        
    } catch (error) {
        console.error('Error:', error.message);
    } finally {
        await pool.end();
    }
}

findMisplacedStudents();
