
const fs = require('fs');
const path = require('path');
const xlsx = require('xlsx');
const { Pool } = require('pg');
const dotenv = require('dotenv');

// Load env from current directory
dotenv.config({ path: path.join(__dirname, '.env'), override: true });

const FILE_PATH = 'D:\\Attendance1\\Nominal Roll-2025-2026_Even_Sem.xls';

async function runMismatchFix(client) {
    console.log('[MIGRATE] Running data fix for Year/Dept mismatches...');
    await client.query(`
        UPDATE students 
        SET year = CASE 
            WHEN student_id LIKE '23%' THEN 'III'
            WHEN student_id LIKE '24%' THEN 'II'
            WHEN student_id LIKE '22%' THEN 'IV'
            WHEN student_id LIKE '25%' THEN 'I'
            ELSE year 
        END,
        department = CASE
            WHEN student_id LIKE '%CSR%' OR student_id LIKE '%CS%' THEN 'CSE'
            WHEN student_id LIKE '%IT%' THEN 'IT'
            WHEN student_id LIKE '%EC%' THEN 'ECE'
            WHEN student_id LIKE '%EE%' THEN 'EEE'
            WHEN student_id LIKE '%ME%' THEN 'MECH'
            ELSE department
        END
    `);
}

async function processSheet(client, sheet, sheetName) {
    console.log(`\n--- Processing Sheet: ${sheetName} ---`);
    const data = xlsx.utils.sheet_to_json(sheet, { header: 1 });
    console.log(`Total Rows: ${data.length}`);

    if (data.length < 2) return 0;

    // --- DETECTION FOR MULTIPLE SIDE-BY-SIDE TABLES ---
    const rollPattern = /\d{2}[A-Z]+\d+/;
    const pairs = []; // {rollIdx, nameIdx}

    // Scan for all columns that have roll-like data
    const rollHits = new Array(100).fill(0);
    const nameHits = new Array(100).fill(0);

    for (let i = 0; i < Math.min(100, data.length); i++) {
        const row = data[i] || [];
        for (let c = 0; c < row.length; c++) {
            const val = String(row[c] || '').trim();
            if (val.match(rollPattern)) rollHits[c]++;
            else if (val.length > 5 && !val.match(/\d/) && !val.includes('@')) nameHits[c]++;
        }
    }

    // Identify ALL columns with significant roll hits (> 5% of scanned rows)
    const minHits = Math.max(2, Math.min(20, data.length) * 0.1);
    for (let c = 0; c < rollHits.length; c++) {
        if (rollHits[c] >= minHits) {
            // Found a Roll column. Now find its Name column (usually the next one)
            let nameIdx = -1;
            for (let next = c + 1; next < Math.min(c + 5, rollHits.length); next++) {
                if (nameHits[next] >= minHits) {
                    nameIdx = next;
                    break;
                }
            }
            if (nameIdx !== -1) {
                pairs.push({ rollIdx: c, nameIdx });
                // Skip the next few columns to avoid re-detecting the same table
                c = nameIdx;
            }
        }
    }

    if (pairs.length === 0) {
        console.log(`[ABORT] No tables detected in ${sheetName}.`);
        return 0;
    }

    console.log(`[DETECTED] Found ${pairs.length} tables in this sheet.`);
    pairs.forEach((p, idx) => console.log(`  Table ${idx + 1}: RollCol=${p.rollIdx}, NameCol=${p.nameIdx}`));

    let totalInserted = 0;

    for (const pair of pairs) {
        let insertedInTable = 0;
        let failed = 0;

        for (let i = 0; i < data.length; i++) {
            const row = data[i] || [];
            const rawRoll = String(row[pair.rollIdx] || '').trim();
            const rawName = String(row[pair.nameIdx] || '').trim();

            if (!rawRoll.match(rollPattern)) continue;
            if (!rawName || rawName.length < 2) continue;

            try {
                let dept = 'CSE';
                if (rawRoll.toUpperCase().includes('IT')) dept = 'IT';
                else if (rawRoll.toUpperCase().includes('EC')) dept = 'ECE';
                else if (rawRoll.toUpperCase().includes('EE')) dept = 'EEE';
                else if (rawRoll.toUpperCase().includes('ME')) dept = 'MECH';

                let year = 'II';
                if (rawRoll.startsWith('23')) year = 'III';
                else if (rawRoll.startsWith('24')) year = 'II';
                else if (rawRoll.startsWith('22')) year = 'IV';
                else if (rawRoll.startsWith('25')) year = 'I';

                let section = 'A';
                const sName = sheetName.toUpperCase();
                if (sName.includes('SEC-A') || sName.includes(' A')) section = 'A';
                else if (sName.includes('SEC-B') || sName.includes(' B')) section = 'B';
                else if (sName.includes('SEC-C') || sName.includes(' C')) section = 'C';
                else if (sName.includes('SEC-D') || sName.includes(' D')) section = 'D';
                else if (sName.includes('SEC-E') || sName.includes(' E')) section = 'E';
                else if (sName.includes('SEC-F') || sName.includes(' F')) section = 'F';

                const nameParts = rawName.split(' ').filter(p => p.trim());
                let firstName = nameParts[0] || rawName;
                let lastName = nameParts.slice(1).join(' ') || '.';

                if (firstName.length > 50) firstName = firstName.substring(0, 50);
                if (lastName.length > 100) lastName = lastName.substring(0, 100);

                const email = `${rawRoll.toLowerCase()}@student.edu`;

                const query = `
                    INSERT INTO students (student_id, first_name, last_name, department, year, section, email, is_active)
                    VALUES ($1, $2, $3, $4, $5, $6, $7, true)
                    ON CONFLICT (student_id) DO UPDATE 
                    SET first_name = EXCLUDED.first_name,
                        last_name = EXCLUDED.last_name,
                        year = EXCLUDED.year,
                        department = EXCLUDED.department,
                        section = CASE WHEN students.section IS NULL OR students.section = '' THEN EXCLUDED.section ELSE students.section END
                `;

                await client.query(query, [rawRoll.substring(0, 20), firstName, lastName, dept, year, section, email.substring(0, 100)]);
                insertedInTable++;
                totalInserted++;

            } catch (err) {
                failed++;
                if (failed <= 3) console.error(`  [Error Table ${pairs.indexOf(pair) + 1}] Row ${i}: ${err.message}`);
            }
        }
        console.log(`  Processed ${insertedInTable} students from Table ${pairs.indexOf(pair) + 1}.`);
    }

    console.log(`Total for ${sheetName}: ${totalInserted} students.`);
    return totalInserted;
}

async function run() {
    console.log('\n--- STARTING MULTI-TABLE MIGRATION: EXCEL -> SUPABASE ---');

    if (!fs.existsSync(FILE_PATH)) {
        console.error(`File not found: ${FILE_PATH}`);
        process.exit(1);
    }

    const pool = new Pool({
        connectionString: process.env.DATABASE_URL,
        ssl: { rejectUnauthorized: false }
    });

    let client;
    try {
        const wb = xlsx.readFile(FILE_PATH);
        client = await pool.connect();
        let total = 0;

        await client.query('BEGIN');
        for (const sheetName of wb.SheetNames) {
            const count = await processSheet(client, wb.Sheets[sheetName], sheetName);
            total += count;
        }

        console.log(`\n--- FINAL SUMMARY ---`);
        console.log(`Total Students Migrated: ${total}`);
        await runMismatchFix(client);
        await client.query('COMMIT');
        console.log('MIGRATION COMPLETED SUCCESSFULLY!');

    } catch (e) {
        if (client) await client.query('ROLLBACK');
        console.error('CRITICAL MIGRATION FAILURE');
        console.error(e);
    } finally {
        if (client) client.release();
        await pool.end();
    }
}

run();
