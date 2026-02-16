const fs = require('fs');
const path = require('path');

const serverPath = path.join(__dirname, 'src', 'server.js');
let content = fs.readFileSync(serverPath, 'utf8');

console.log("File length:", content.length);

const startMarker = "async function seedStudentWeeklySchedule() {";
const endMarker = "/**\r\n * ONE-TIME SEEDING: CSE II-A"; // Try Windows style

let startIndex = content.indexOf(startMarker);
let endIndex = content.indexOf(endMarker);

if (startIndex === -1) {
    console.log("Start marker not found. Trying regex...");
    const match = content.match(/async function seedStudentWeeklySchedule\(\)\s*\{/);
    if (match) {
        startIndex = match.index;
        console.log("Found via regex at:", startIndex);
    }
}

if (endIndex === -1) {
    console.log("End marker not found. Trying flexible newline...");
    // Try matching the comment start
    const match = content.match(/\/\*\*[\r\n\s]*\* ONE-TIME SEEDING: CSE II-A/);
    if (match) {
        endIndex = match.index;
        console.log("Found via regex at:", endIndex);
    }
}

if (startIndex === -1 || endIndex === -1) {
    console.error("Could not find function boundaries");
    console.log("Start Index:", startIndex);
    console.log("End Index:", endIndex);

    // Debug context
    const approxLoc = content.indexOf("seedStudentWeeklySchedule");
    console.log("Context around function name:", content.substring(approxLoc, approxLoc + 100));

    process.exit(1);
}

const newFunction = `async function seedStudentWeeklySchedule() {
    console.log('[SEED] Seeding Student Weekly Schedules from Master Timetables (Optimized)...');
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
}`;

const before = content.substring(0, startIndex);
const after = content.substring(endIndex);

const newContent = before + newFunction + "\n\n" + after;
fs.writeFileSync(serverPath, newContent);
console.log("Successfully patched server.js");
