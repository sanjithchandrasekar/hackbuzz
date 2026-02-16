const fs = require('fs');
const path = require('path');

const serverPath = path.join(__dirname, 'src', 'server.js');
let content = fs.readFileSync(serverPath, 'utf8');

// Handle line endings
const lines = content.split(/\r?\n/);

console.log(`Total lines: ${lines.length}`);
console.log(`Line 2663: ${lines[2662]}`); // 0-indexed

// Verify we are at the right place
if (!lines[2662].includes('async function seedStudentWeeklySchedule() {')) {
    console.error('Line 2663 does not match expected function start.');
    console.error('Actual:', lines[2662]);
    process.exit(1);
}

const newFunctionLines = `async function seedStudentWeeklySchedule() {
    console.log('[SEED] Seeding Student Weekly Schedules from Master Timetables (Optimized V2)...');
    try {
        const { rows: students } = await pool.query('SELECT student_id, year, section FROM students');
        
        const client = await pool.connect();
        try {
            await client.query('BEGIN');
            
            // 1. Prepare all rows in memory
            const allRows = [];
            let studentsProcessed = 0;

            for (const student of students) {
                const year = (student.year || '').toString().toUpperCase();
                let section = (student.section || '').toString().toUpperCase();
                
                // Normalize section logic
                if (section.length > 1 && section.includes('-')) section = section.split('-').pop();
                else if (section.length > 1) { const m = section.match(/[A-Z]$/); if (m) section = m[0]; }
                
                let timetable = null;
                const isYearIV = (year === 'IV' || year === '4' || year.includes('IV'));
                const isYearIII = (year === 'III' || year === '3' || year.includes('III'));
                const isYearII = (year === 'II' || year === '2' || year.includes('II'));

                if (isYearIV) timetable = TIMETABLES_YEAR_IV[section];
                else if (isYearIII) timetable = TIMETABLES_YEAR_III[section];
                else if (isYearII) timetable = TIMETABLES_YEAR_II[section];
                
                if (timetable) {
                    for (const key in timetable) {
                        const [day, periodStr] = key.split('-');
                        const period = parseInt(periodStr);
                        const courseName = timetable[key];
                        // Add to batch list
                        allRows.push([student.student_id, day, period, courseName, courseName]);
                    }
                    studentsProcessed++;
                }
            }

            // 2. Execute Batch Inserts (Chunk size: 500 rows)
            const BATCH_SIZE = 500;
            console.log(\`[SEED] Found \${allRows.length} schedule entries to insert for \${studentsProcessed} students.\`);
            
            for (let i = 0; i < allRows.length; i += BATCH_SIZE) {
                const batch = allRows.slice(i, i + BATCH_SIZE);
                
                // Construct parameterized query: ($1,$2,$3,$4,$5), ($6,$7,$8,$9,$10), ...
                const valueClauses = [];
                const values = [];
                let paramIndex = 1;

                batch.forEach(row => {
                    valueClauses.push(\`(\$\${paramIndex}, \$\${paramIndex+1}, \$\${paramIndex+2}, \$\${paramIndex+3}, \$\${paramIndex+4})\`);
                    values.push(...row);
                    paramIndex += 5;
                });

                const queryText = \`
                    INSERT INTO student_weekly_schedule (student_id, day, period, course_id, course_name)
                    VALUES \${valueClauses.join(', ')}
                    ON CONFLICT (student_id, day, period) DO UPDATE SET course_name = EXCLUDED.course_name
                \`;

                await client.query(queryText, values);
            }

            await client.query('COMMIT');
            console.log(\`[SEED] Successfully populated schedules.\`);
        } catch (e) {
            await client.query('ROLLBACK');
            throw e;
        } finally {
            client.release();
        }
    } catch (e) {
        console.error('[SEED] Schedule Error:', e);
    }
}`.split('\n');

// Replace lines 2663 to 2717 (inclusive)
// 0-indexed: 2662 to 2716
// Array splice: start, deleteCount, ...items
// deleteCount = 2716 - 2662 + 1 = 55
lines.splice(2662, 55, ...newFunctionLines);

const newContent = lines.join('\r\n'); // Use Windows line endings
fs.writeFileSync(serverPath, newContent);
console.log("Successfully patched server.js with line-based approach.");
