import { Pool } from 'pg';

const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: { rejectUnauthorized: false }
});

function setCors(res) {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
}

function normalizeSection(section) {
    let norm = (section || '').toUpperCase();
    if (norm.length > 1 && norm.includes('-')) norm = norm.split('-').pop();
    else if (norm.length > 1) { const m = norm.match(/[A-Z]$/); if (m) norm = m[0]; }
    return norm;
}

const TIMETABLES_YEAR_II = {
    'A': { 'Monday-1': 'OS', 'Monday-2': 'CS LAB', 'Monday-3': 'CS LAB', 'Monday-4': 'CS LAB', 'Monday-5': 'SPD', 'Monday-6': 'COUNS', 'Monday-7': 'LIB', 'Tuesday-1': 'PST - I', 'Tuesday-2': 'PST - I', 'Tuesday-3': 'OS', 'Tuesday-4': 'DAA', 'Tuesday-5': 'PPF LAB', 'Tuesday-6': 'PPF LAB', 'Tuesday-7': 'PPF LAB', 'Wednesday-1': 'DBMS', 'Wednesday-2': 'FSD', 'Wednesday-3': 'PST - I', 'Wednesday-4': 'PST - I', 'Wednesday-5': 'DAA', 'Wednesday-6': 'FSD', 'Wednesday-7': 'DAA', 'Thursday-1': 'PPF', 'Thursday-2': 'DBMS LAB', 'Thursday-3': 'DBMS LAB', 'Thursday-4': 'DBMS LAB', 'Thursday-5': 'OS', 'Thursday-6': 'DBMS', 'Thursday-7': 'FSD', 'Friday-1': 'DAA', 'Friday-2': 'DBMS LAB', 'Friday-3': 'DBMS LAB', 'Friday-4': 'DBMS LAB', 'Friday-5': 'PPF', 'Friday-6': 'OS', 'Friday-7': 'DBMS', 'Saturday-1': 'FSD', 'Saturday-2': 'PPF', 'Saturday-3': 'DBMS', 'Saturday-4': 'DAA', 'Saturday-5': 'MP', 'Saturday-6': 'DMP', 'Saturday-7': 'DMP' },
    'B': { 'Monday-1': 'DBMS', 'Monday-2': 'DAA', 'Monday-3': 'OS', 'Monday-4': 'PPF', 'Monday-5': 'SPD', 'Monday-6': 'COUNS', 'Monday-7': 'LIB', 'Tuesday-1': 'DAA', 'Tuesday-2': 'FSD', 'Tuesday-3': 'PST - I', 'Tuesday-4': 'PST - I', 'Tuesday-5': 'DBMS', 'Tuesday-6': 'FSD', 'Tuesday-7': 'PPF', 'Wednesday-1': 'OS', 'Wednesday-2': 'DBMS LAB', 'Wednesday-3': 'DBMS LAB', 'Wednesday-4': 'DBMS LAB', 'Wednesday-5': 'PST - I', 'Wednesday-6': 'PST - I', 'Wednesday-7': 'PST - I', 'Thursday-1': 'FSD', 'Thursday-2': 'OS', 'Thursday-3': 'DBMS', 'Thursday-4': 'OS', 'Thursday-5': 'DBMS LAB', 'Thursday-6': 'DBMS LAB', 'Thursday-7': 'DBMS LAB', 'Friday-1': 'DAA', 'Friday-2': 'CS LAB', 'Friday-3': 'CS LAB', 'Friday-4': 'CS LAB', 'Friday-5': 'PPF LAB', 'Friday-6': 'PPF LAB', 'Friday-7': 'PPF LAB', 'Saturday-1': 'PPF', 'Saturday-2': 'FSD', 'Saturday-3': 'DAA', 'Saturday-4': 'DBMS', 'Saturday-5': 'MP', 'Saturday-6': 'DMP', 'Saturday-7': 'DMP' },
    'C': { 'Monday-1': 'DAA', 'Monday-2': 'PPF', 'Monday-3': 'OS', 'Monday-4': 'DBMS', 'Monday-5': 'SPD', 'Monday-6': 'COUNS', 'Monday-7': 'LIB', 'Tuesday-1': 'OS', 'Tuesday-2': 'DBMS LAB', 'Tuesday-3': 'DBMS LAB', 'Tuesday-4': 'DBMS LAB', 'Tuesday-5': 'PST - I', 'Tuesday-6': 'PST - I', 'Tuesday-7': 'DBMS', 'Wednesday-1': 'PST - I', 'Wednesday-2': 'PST - I', 'Wednesday-3': 'DAA', 'Wednesday-4': 'FSD', 'Wednesday-5': 'PPF LAB', 'Wednesday-6': 'PPF LAB', 'Wednesday-7': 'PPF LAB', 'Thursday-1': 'FSD', 'Thursday-2': 'DBMS LAB', 'Thursday-3': 'DBMS LAB', 'Thursday-4': 'DBMS LAB', 'Thursday-5': 'OS', 'Thursday-6': 'DBMS', 'Thursday-7': 'DAA', 'Friday-1': 'OS', 'Friday-2': 'CS LAB', 'Friday-3': 'CS LAB', 'Friday-4': 'CS LAB', 'Friday-5': 'DAA', 'Friday-6': 'FSD', 'Friday-7': 'PPF', 'Saturday-1': 'PPF', 'Saturday-2': 'DAA', 'Saturday-3': 'DBMS', 'Saturday-4': 'FSD', 'Saturday-5': 'MP', 'Saturday-6': 'DMP', 'Saturday-7': 'DMP' },
    'D': { 'Monday-1': 'FSD', 'Monday-2': 'DBMS LAB', 'Monday-3': 'DBMS LAB', 'Monday-4': 'DBMS LAB', 'Monday-5': 'SPD', 'Monday-6': 'COUNS', 'Monday-7': 'LIB', 'Tuesday-1': 'PST - I', 'Tuesday-2': 'PST - I', 'Tuesday-3': 'OS', 'Tuesday-4': 'DBMS', 'Tuesday-5': 'DAA', 'Tuesday-6': 'OS', 'Tuesday-7': 'PPF', 'Wednesday-1': 'DAA', 'Wednesday-2': 'OS', 'Wednesday-3': 'PST - I', 'Wednesday-4': 'PST - I', 'Wednesday-5': 'DBMS', 'Wednesday-6': 'DAA', 'Wednesday-7': 'FSD', 'Thursday-1': 'PPF', 'Thursday-2': 'FSD', 'Thursday-3': 'DAA', 'Thursday-4': 'OS', 'Thursday-5': 'CS LAB', 'Thursday-6': 'CS LAB', 'Thursday-7': 'CS LAB', 'Friday-1': 'DBMS', 'Friday-2': 'PPF LAB', 'Friday-3': 'PPF LAB', 'Friday-4': 'PPF LAB', 'Friday-5': 'DBMS LAB', 'Friday-6': 'DBMS LAB', 'Friday-7': 'DBMS LAB', 'Saturday-1': 'PPF', 'Saturday-2': 'DAA', 'Saturday-3': 'FSD', 'Saturday-4': 'DBMS', 'Saturday-5': 'MP', 'Saturday-6': 'DMP', 'Saturday-7': 'DMP' },
    'E': { 'Monday-1': 'FSD', 'Monday-2': 'DBMS LAB', 'Monday-3': 'DBMS LAB', 'Monday-4': 'DBMS LAB', 'Monday-5': 'SPD', 'Monday-6': 'COUNS', 'Monday-7': 'LIB', 'Tuesday-1': 'DAA', 'Tuesday-2': 'PPF', 'Tuesday-3': 'PST - I', 'Tuesday-4': 'PST - I', 'Tuesday-5': 'PPF', 'Tuesday-6': 'DBMS', 'Tuesday-7': 'DAA', 'Wednesday-1': 'OS', 'Wednesday-2': 'PPF LAB', 'Wednesday-3': 'PPF LAB', 'Wednesday-4': 'PPF LAB', 'Wednesday-5': 'PST - I', 'Wednesday-6': 'PST - I', 'Wednesday-7': 'OS', 'Thursday-1': 'DBMS', 'Thursday-2': 'CS LAB', 'Thursday-3': 'CS LAB', 'Thursday-4': 'CS LAB', 'Thursday-5': 'OS', 'Thursday-6': 'FSD', 'Thursday-7': 'DAA', 'Friday-1': 'OS', 'Friday-2': 'DAA', 'Friday-3': 'FSD', 'Friday-4': 'DBMS', 'Friday-5': 'DBMS LAB', 'Friday-6': 'DBMS LAB', 'Friday-7': 'DBMS LAB', 'Saturday-1': 'FSD', 'Saturday-2': 'DBMS', 'Saturday-3': 'PPF', 'Saturday-4': 'DAA', 'Saturday-5': 'MP', 'Saturday-6': 'DMP', 'Saturday-7': 'DMP' },
    'F': { 'Monday-1': 'OS', 'Monday-2': 'CS LAB', 'Monday-3': 'CS LAB', 'Monday-4': 'CS LAB', 'Monday-5': 'SPD', 'Monday-6': 'COUNS', 'Monday-7': 'LIB', 'Tuesday-1': 'PST - I', 'Tuesday-2': 'PST - I', 'Tuesday-3': 'OS', 'Tuesday-4': 'DAA', 'Tuesday-5': 'PPF LAB', 'Tuesday-6': 'PPF LAB', 'Tuesday-7': 'PPF LAB', 'Wednesday-1': 'DBMS', 'Wednesday-2': 'FSD', 'Wednesday-3': 'PST - I', 'Wednesday-4': 'PST - I', 'Wednesday-5': 'DAA', 'Wednesday-6': 'FSD', 'Wednesday-7': 'DAA', 'Thursday-1': 'PPF', 'Thursday-2': 'DBMS LAB', 'Thursday-3': 'DBMS LAB', 'Thursday-4': 'DBMS LAB', 'Thursday-5': 'OS', 'Thursday-6': 'DBMS', 'Thursday-7': 'FSD', 'Friday-1': 'DAA', 'Friday-2': 'DBMS LAB', 'Friday-3': 'DBMS LAB', 'Friday-4': 'DBMS LAB', 'Friday-5': 'PPF', 'Friday-6': 'OS', 'Friday-7': 'DBMS', 'Saturday-1': 'FSD', 'Saturday-2': 'PPF', 'Saturday-3': 'DBMS', 'Saturday-4': 'DAA', 'Saturday-5': 'MP', 'Saturday-6': 'DMP', 'Saturday-7': 'DMP' }
};

const TIMETABLES_YEAR_III = {
    'A': { 'Monday-1': 'CD', 'Monday-2': 'CD', 'Monday-3': 'OE', 'Monday-4': 'OE', 'Monday-5': 'SPD', 'Monday-6': 'COUNS', 'Monday-7': 'LIB', 'Tuesday-1': 'Devops', 'Tuesday-2': 'ML', 'Tuesday-3': 'CT Viva', 'Tuesday-4': 'Devops', 'Tuesday-5': 'CD LAB', 'Tuesday-6': 'CD LAB', 'Tuesday-7': 'CD LAB', 'Wednesday-1': 'ML', 'Wednesday-2': 'ML', 'Wednesday-3': 'CD', 'Wednesday-4': 'Devops', 'Wednesday-5': 'PROJ', 'Wednesday-6': 'CT Viva', 'Wednesday-7': 'CT Viva', 'Thursday-1': 'ML', 'Thursday-2': 'CD', 'Thursday-3': 'OE', 'Thursday-4': 'OE', 'Thursday-5': 'ML LAB', 'Thursday-6': 'ML LAB', 'Thursday-7': 'ML LAB', 'Friday-1': 'Devops', 'Friday-2': 'Devops', 'Friday-3': 'ML', 'Friday-4': 'CD', 'Friday-5': 'PROJ', 'Friday-6': 'PROJ', 'Friday-7': 'CT Viva Test', 'Saturday-1': 'EVS', 'Saturday-2': 'PROJ', 'Saturday-3': 'PROJ', 'Saturday-4': 'PROJ', 'Saturday-5': 'PROJ', 'Saturday-6': 'PROJ', 'Saturday-7': 'PROJ' },
    'B': { 'Monday-1': 'ML', 'Monday-2': 'Devops', 'Monday-3': 'OE', 'Monday-4': 'OE', 'Monday-5': 'SPD', 'Monday-6': 'COUNS', 'Monday-7': 'LIB', 'Tuesday-1': 'CD', 'Tuesday-2': 'CD', 'Tuesday-3': 'Devops', 'Tuesday-4': 'ML', 'Tuesday-5': 'CD LAB', 'Tuesday-6': 'CD LAB', 'Tuesday-7': 'CD LAB', 'Wednesday-1': 'ML', 'Wednesday-2': 'ML', 'Wednesday-3': 'CD', 'Wednesday-4': 'CT Viva', 'Wednesday-5': 'ML LAB', 'Wednesday-6': 'ML LAB', 'Wednesday-7': 'ML LAB', 'Thursday-1': 'Devops', 'Thursday-2': 'ML', 'Thursday-3': 'OE', 'Thursday-4': 'OE', 'Thursday-5': 'PROJ', 'Thursday-6': 'CT Viva', 'Thursday-7': 'CT Viva', 'Friday-1': 'CD', 'Friday-2': 'Devops', 'Friday-3': 'CD', 'Friday-4': 'Devops', 'Friday-5': 'PROJ', 'Friday-6': 'PROJ', 'Friday-7': 'CT Viva Test', 'Saturday-1': 'EVS', 'Saturday-2': 'PROJ', 'Saturday-3': 'PROJ', 'Saturday-4': 'PROJ', 'Saturday-5': 'PROJ', 'Saturday-6': 'PROJ', 'Saturday-7': 'PROJ' },
    'C': { 'Monday-1': 'Devops', 'Monday-2': 'CD', 'Monday-3': 'OE', 'Monday-4': 'OE', 'Monday-5': 'SPD', 'Monday-6': 'COUNS', 'Monday-7': 'LIB', 'Tuesday-1': 'CD', 'Tuesday-2': 'ML', 'Tuesday-3': 'ML', 'Tuesday-4': 'Devops', 'Tuesday-5': 'CD LAB', 'Tuesday-6': 'CD LAB', 'Tuesday-7': 'CD LAB', 'Wednesday-1': 'Devops', 'Wednesday-2': 'Devops', 'Wednesday-3': 'ML', 'Wednesday-4': 'CD', 'Wednesday-5': 'ML LAB', 'Wednesday-6': 'ML LAB', 'Wednesday-7': 'ML LAB', 'Thursday-1': 'ML', 'Thursday-2': 'CD', 'Thursday-3': 'OE', 'Thursday-4': 'OE', 'Thursday-5': 'PROJ', 'Thursday-6': 'CT Viva', 'Thursday-7': 'CT Viva', 'Friday-1': 'ML', 'Friday-2': 'Devops', 'Friday-3': 'CT Viva', 'Friday-4': 'CD', 'Friday-5': 'PROJ', 'Friday-6': 'PROJ', 'Friday-7': 'CT Viva Test', 'Saturday-1': 'EVS', 'Saturday-2': 'PROJ', 'Saturday-3': 'PROJ', 'Saturday-4': 'PROJ', 'Saturday-5': 'PROJ', 'Saturday-6': 'PROJ', 'Saturday-7': 'PROJ' },
    'D': { 'Monday-1': 'ML', 'Monday-2': 'CD', 'Monday-3': 'OE', 'Monday-4': 'OE', 'Monday-5': 'SPD', 'Monday-6': 'COUNS', 'Monday-7': 'LIB', 'Tuesday-1': 'CD', 'Tuesday-2': 'ML', 'Tuesday-3': 'Devops', 'Tuesday-4': 'Devops', 'Tuesday-5': 'PROJ', 'Tuesday-6': 'CT Viva', 'Tuesday-7': 'CT Viva', 'Wednesday-1': 'Devops', 'Wednesday-2': 'CT Viva', 'Wednesday-3': 'CD', 'Wednesday-4': 'ML', 'Wednesday-5': 'CD LAB', 'Wednesday-6': 'CD LAB', 'Wednesday-7': 'CD LAB', 'Thursday-1': 'ML', 'Thursday-2': 'ML', 'Thursday-3': 'OE', 'Thursday-4': 'OE', 'Thursday-5': 'ML LAB', 'Thursday-6': 'ML LAB', 'Thursday-7': 'ML LAB', 'Friday-1': 'Devops', 'Friday-2': 'Devops', 'Friday-3': 'CD', 'Friday-4': 'CD', 'Friday-5': 'PROJ', 'Friday-6': 'PROJ', 'Friday-7': 'CT Viva Test' }
};

const TIMETABLES_YEAR_IV = {
    'A': { 'Monday-1': 'SQT', 'Monday-2': 'SQT', 'Monday-3': 'OE', 'Monday-4': 'OE', 'Monday-5': 'PROJ', 'Monday-6': 'PROJ', 'Monday-7': 'PROJ', 'Tuesday-1': 'OE', 'Tuesday-2': 'OE', 'Tuesday-3': 'SQT', 'Tuesday-4': 'SQT', 'Tuesday-5': 'PROJ', 'Tuesday-6': 'PROJ', 'Tuesday-7': 'PROJ', 'Wednesday-1': 'SQT', 'Wednesday-2': 'SQT', 'Wednesday-3': 'OE', 'Wednesday-4': 'OE', 'Wednesday-5': 'PROJ', 'Wednesday-6': 'PROJ', 'Wednesday-7': 'PROJ', 'Thursday-1': 'OE', 'Thursday-2': 'OE', 'Thursday-3': 'SQT', 'Thursday-4': 'SQT', 'Thursday-5': 'PROJ', 'Thursday-6': 'PROJ', 'Thursday-7': 'PROJ', 'Friday-1': 'SQT', 'Friday-2': 'SQT', 'Friday-3': 'OE', 'Friday-4': 'OE', 'Friday-5': 'PROJ', 'Friday-6': 'PROJ', 'Friday-7': 'PROJ', 'Saturday-1': 'PROJ', 'Saturday-2': 'PROJ', 'Saturday-3': 'PROJ', 'Saturday-4': 'PROJ', 'Saturday-5': 'PROJ', 'Saturday-6': 'PROJ', 'Saturday-7': 'PROJ' },
    'B': { 'Monday-1': 'SQT', 'Monday-2': 'SQT', 'Monday-3': 'OE', 'Monday-4': 'OE', 'Monday-5': 'PROJ', 'Monday-6': 'PROJ', 'Monday-7': 'PROJ', 'Tuesday-1': 'OE', 'Tuesday-2': 'OE', 'Tuesday-3': 'SQT', 'Tuesday-4': 'SQT', 'Tuesday-5': 'PROJ', 'Tuesday-6': 'PROJ', 'Tuesday-7': 'PROJ', 'Wednesday-1': 'SQT', 'Wednesday-2': 'SQT', 'Wednesday-3': 'OE', 'Wednesday-4': 'OE', 'Wednesday-5': 'PROJ', 'Wednesday-6': 'PROJ', 'Wednesday-7': 'PROJ', 'Thursday-1': 'OE', 'Thursday-2': 'OE', 'Thursday-3': 'SQT', 'Thursday-4': 'SQT', 'Thursday-5': 'PROJ', 'Thursday-6': 'PROJ', 'Thursday-7': 'PROJ', 'Friday-1': 'SQT', 'Friday-2': 'SQT', 'Friday-3': 'OE', 'Friday-4': 'OE', 'Friday-5': 'PROJ', 'Friday-6': 'PROJ', 'Friday-7': 'PROJ', 'Saturday-1': 'PROJ', 'Saturday-2': 'PROJ', 'Saturday-3': 'PROJ', 'Saturday-4': 'PROJ', 'Saturday-5': 'PROJ', 'Saturday-6': 'PROJ', 'Saturday-7': 'PROJ' },
    'C': { 'Monday-1': 'SQT', 'Monday-2': 'SQT', 'Monday-3': 'OE', 'Monday-4': 'OE', 'Monday-5': 'PROJ', 'Monday-6': 'PROJ', 'Monday-7': 'PROJ', 'Tuesday-1': 'OE', 'Tuesday-2': 'OE', 'Tuesday-3': 'SQT', 'Tuesday-4': 'SQT', 'Tuesday-5': 'PROJ', 'Tuesday-6': 'PROJ', 'Tuesday-7': 'PROJ', 'Wednesday-1': 'SQT', 'Wednesday-2': 'SQT', 'Wednesday-3': 'OE', 'Wednesday-4': 'OE', 'Wednesday-5': 'PROJ', 'Wednesday-6': 'PROJ', 'Wednesday-7': 'PROJ', 'Thursday-1': 'OE', 'Thursday-2': 'OE', 'Thursday-3': 'SQT', 'Thursday-4': 'SQT', 'Thursday-5': 'PROJ', 'Thursday-6': 'PROJ', 'Thursday-7': 'PROJ', 'Friday-1': 'SQT', 'Friday-2': 'SQT', 'Friday-3': 'OE', 'Friday-4': 'OE', 'Friday-5': 'PROJ', 'Friday-6': 'PROJ', 'Friday-7': 'PROJ', 'Saturday-1': 'PROJ', 'Saturday-2': 'PROJ', 'Saturday-3': 'PROJ', 'Saturday-4': 'PROJ', 'Saturday-5': 'PROJ', 'Saturday-6': 'PROJ', 'Saturday-7': 'PROJ' },
    'D': { 'Monday-1': 'SQT', 'Monday-2': 'SQT', 'Monday-3': 'OE', 'Monday-4': 'OE', 'Monday-5': 'PROJ', 'Monday-6': 'PROJ', 'Monday-7': 'PROJ', 'Tuesday-1': 'OE', 'Tuesday-2': 'OE', 'Tuesday-3': 'SQT', 'Tuesday-4': 'SQT', 'Tuesday-5': 'PROJ', 'Tuesday-6': 'PROJ', 'Tuesday-7': 'PROJ', 'Wednesday-1': 'SQT', 'Wednesday-2': 'SQT', 'Wednesday-3': 'OE', 'Wednesday-4': 'OE', 'Wednesday-5': 'PROJ', 'Wednesday-6': 'PROJ', 'Wednesday-7': 'PROJ', 'Thursday-1': 'OE', 'Thursday-2': 'OE', 'Thursday-3': 'SQT', 'Thursday-4': 'SQT', 'Thursday-5': 'PROJ', 'Thursday-6': 'PROJ', 'Thursday-7': 'PROJ', 'Friday-1': 'SQT', 'Friday-2': 'SQT', 'Friday-3': 'OE', 'Friday-4': 'OE', 'Friday-5': 'PROJ', 'Friday-6': 'PROJ', 'Friday-7': 'PROJ' }
};

function getSubPath(url) {
    const match = url.match(/\/api\/faculty\/(.+?)(\?|$)/);
    return match ? match[1].split('/') : [];
}

async function handleSubjects(req, res) {
    try {
        const { year, department, section } = req.query;

        if (!year || !department || !section) {
            return res.json({ success: true, subjects: [] });
        }

        const normSection = normalizeSection(section);
        const yearStr = (year || '').toString().toUpperCase();

        // Use a Map to deduplicate subjects by course_name (normalized) to align with USER perception
        const subjectMap = new Map();

        const addSubject = (id, name) => {
            if (!id && !name) return;
            const finalId = id || name;
            const finalName = name || id;

            // Deduplicate by NAME to avoid visual duplicates in the dropdown
            const key = finalName.toUpperCase().trim();
            const existing = subjectMap.get(key);

            if (!existing) {
                subjectMap.set(key, { course_id: finalId, course_name: finalName });
            } else {
                // If we have a collision, prefer the entry with a "real" ID (where ID != Name)
                // This upgrades a fallback entry (DBMS, DBMS) to a DB entry (CS123, DBMS)
                const isNewBetter = (finalId !== finalName) && (existing.course_id === existing.course_name);
                if (isNewBetter) {
                    subjectMap.set(key, { course_id: finalId, course_name: finalName });
                }
            }
        };

        // 1. Try DATABASE Enrollment for this specific section
        try {
            const { rows: enrollRows } = await pool.query(
                `SELECT DISTINCT c.course_id, c.course_name
                 FROM student_enrollment se
                 JOIN students s ON se.student_id = s.student_id
                 JOIN courses c ON se.course_id = c.course_id
                 WHERE (TRIM(UPPER(s.year)) = TRIM(UPPER($1)) OR s.year ILIKE $1)
                   AND (TRIM(UPPER(s.department)) = TRIM(UPPER($2)) OR s.department ILIKE $2)
                   AND (TRIM(UPPER(s.section)) = TRIM(UPPER($3)) OR s.section ILIKE '%' || $3 || '%' OR s.class_name ILIKE '%' || $3 || '%')`,
                [year, department, normSection]
            );
            enrollRows.forEach(r => addSubject(r.course_id, r.course_name));
        } catch (err) { console.error('Error fetching enrollment subjects:', err.message); }

        // 2. Try DATABASE Weekly Schedule
        try {
            const { rows: schRows } = await pool.query(
                `SELECT DISTINCT sws.course_id, sws.course_name
                 FROM student_weekly_schedule sws
                 JOIN students s ON sws.student_id = s.student_id
                 WHERE (TRIM(UPPER(s.year)) = TRIM(UPPER($1)) OR s.year ILIKE $1)
                   AND (TRIM(UPPER(s.department)) = TRIM(UPPER($2)) OR s.department ILIKE $2)
                   AND (TRIM(UPPER(s.section)) = TRIM(UPPER($3)) OR s.section ILIKE '%' || $3 || '%' OR s.class_name ILIKE '%' || $3 || '%')`,
                [year, department, normSection]
            );
            schRows.forEach(r => addSubject(r.course_id, r.course_name));
        } catch (err) { console.error('Error fetching schedule subjects:', err.message); }

        // 3. Try DATABASE: Get courses from ANY section of same year/department (Fallback for common subjects)
        try {
            const { rows: deptYearRows } = await pool.query(
                `SELECT DISTINCT c.course_id, c.course_name
                 FROM student_enrollment se
                 JOIN students s ON se.student_id = s.student_id
                 JOIN courses c ON se.course_id = c.course_id
                 WHERE (TRIM(UPPER(s.year)) = TRIM(UPPER($1)) OR s.year ILIKE $1)
                   AND (TRIM(UPPER(s.department)) = TRIM(UPPER($2)) OR s.department ILIKE $2)`,
                [year, department]
            );
            deptYearRows.forEach(r => addSubject(r.course_id, r.course_name));
        } catch (err) { console.error('Error fetching dept subjects:', err.message); }

        // 4. Hardcoded Fallback
        let timetable = null;
        if (yearStr.includes('IV') || yearStr === '4') timetable = TIMETABLES_YEAR_IV[normSection];
        else if (yearStr.includes('III') || yearStr === '3') timetable = TIMETABLES_YEAR_III[normSection];
        else if (yearStr.includes('II') || yearStr === '2') timetable = TIMETABLES_YEAR_II[normSection];

        if (timetable) {
            const uniqueNames = [...new Set(Object.values(timetable))].sort();

            // Dynamic resolution: Check if these names match any existing courses
            try {
                const { rows: resolvedCourses } = await pool.query(
                    'SELECT course_id, course_name FROM courses WHERE UPPER(course_name) = ANY($1::text[]) OR UPPER(course_id) = ANY($1::text[])',
                    [uniqueNames.map(n => n.toUpperCase())]
                );

                const resolvedMap = new Map();
                resolvedCourses.forEach(c => {
                    resolvedMap.set(c.course_name.toUpperCase(), c);
                    resolvedMap.set(c.course_id.toUpperCase(), c);
                });

                uniqueNames.forEach(name => {
                    const resolved = resolvedMap.get(name.toUpperCase());
                    if (resolved) {
                        addSubject(resolved.course_id, resolved.course_name);
                    } else {
                        addSubject(name, name);
                    }
                });
            } catch (err) {
                // If resolution fails, just add raw names
                uniqueNames.forEach(name => addSubject(name, name));
            }
        }

        const sortedSubjects = Array.from(subjectMap.values()).sort((a, b) =>
            a.course_name.localeCompare(b.course_name)
        );

        return res.json({ success: true, subjects: sortedSubjects });

    } catch (error) {
        console.error('Faculty subjects error:', error);
        res.status(500).json({ error: error.message });
    }
}

async function handleGenerateOtp(req, res) {
    try {
        const { facultyId, year, department, section } = req.body;
        const courseId = req.body.courseId ? req.body.courseId.trim().toUpperCase() : null;

        if (!courseId || !year || !section) {
            return res.status(400).json({ success: false, error: 'courseId, year, and section are required' });
        }

        const otp = Math.floor(100000 + Math.random() * 900000).toString();
        const strictDuration = 10;
        const expiresAt = new Date(Date.now() + strictDuration * 1000);

        // Step 1: ENSURE COURSE EXISTS (this prevents FK constraint violation)
        try {
            const { rows: courseCheck } = await pool.query(
                'SELECT course_id FROM courses WHERE course_id = $1',
                [courseId]
            );

            if (courseCheck.length === 0) {
                console.log(`[OTP] Auto-creating missing course: ${courseId}`);
                await pool.query(
                    'INSERT INTO courses (course_id, course_name, department, credits, is_active) VALUES ($1, $2, $3, 3, true)',
                    [courseId, courseId, department || 'CSE']
                );
            }
        } catch (courseErr) {
            console.error('[OTP] Course validation/creation failed:', courseErr.message);
            return res.status(400).json({ success: false, error: 'Failed to validate course' });
        }

        // Use RETURNING to get the new session_id for idempotency
        let newSessionId = null;
        try {
            const sessRes = await pool.query(
                'INSERT INTO sessions (faculty_id, course_id, class_name, section, otp, expires_at) VALUES ($1, $2, $3, $4, $5, $6) RETURNING session_id',
                [facultyId || 'FAC001', courseId, className, section, otp, expiresAt]
            );
            newSessionId = sessRes.rows[0]?.session_id;
            console.log(`[OTP] Created session ${newSessionId} for ${className} - ${section}`);
        } catch (sessErr) {
            console.error('[OTP] Session creation failed:', sessErr.message);
            return res.status(500).json({ success: false, error: 'Failed to start session' });
        }

        // Step 2: AUTO-ENROLL STUDENTS
        try {
            const { rowCount } = await pool.query(
                `INSERT INTO student_enrollment (student_id, course_id, total_sessions, attended_sessions, attendance_percentage, enrollment_date, semester, academic_year)
                 SELECT student_id, $1, 0, 0, 0, NOW(), '1', '2025-2026'
                 FROM students
                 WHERE TRIM(UPPER(year)) = TRIM(UPPER($2))
                   AND TRIM(UPPER(department)) = TRIM(UPPER($3))
                   AND TRIM(UPPER(section)) = TRIM(UPPER($4))
                 ON CONFLICT (student_id, course_id, semester) DO NOTHING`,
                [courseId, year, department, section]
            );
            console.log(`[OTP] Auto-enrolled ${rowCount} students for ${courseId}`);
        } catch (enrollErr) {
            console.error('[OTP] Enrollment failed:', enrollErr.message);
            console.log('[OTP] Continuing despite enrollment error');
        }

        // Add tracking column if not exists
        try {
            await pool.query(`ALTER TABLE student_enrollment ADD COLUMN IF NOT EXISTS last_session_incremented INTEGER DEFAULT NULL`);
        } catch (_) { /* column may already exist */ }

        // Step 3: Increment total_sessions ONLY once per unique session_id
        try {
            const { rowCount } = await pool.query(
                `UPDATE student_enrollment se
                 SET total_sessions = total_sessions + 1,
                     attendance_percentage = (attended_sessions::numeric / NULLIF(total_sessions + 1, 0)) * 100,
                     last_session_incremented = $5
                 FROM students s
                 WHERE se.student_id = s.student_id
                   AND TRIM(UPPER(se.course_id)) = TRIM(UPPER($1))
                   AND TRIM(UPPER(s.year)) = TRIM(UPPER($2))
                   AND TRIM(UPPER(s.department)) = TRIM(UPPER($3))
                   AND TRIM(UPPER(s.section)) = TRIM(UPPER($4))
                   AND (se.last_session_incremented IS NULL OR se.last_session_incremented != $5)`,
                [courseId, year, department, section, newSessionId]
            );
            console.log(`[OTP] Incremented total_sessions by 1 for session ${newSessionId} (${rowCount} rows)`);
        } catch (syncErr) {
            console.error('[OTP] Sync failed:', syncErr.message);
        }

        // Step 4: RETURN OTP (even if some steps failed, OTP is generated)
        res.json({ success: true, otp, duration: strictDuration, expiresAt: expiresAt.toISOString() });

    } catch (error) {
        console.error('Generate OTP error:', error);
        if (!res.headersSent) {
            res.status(500).json({ success: false, error: error.message });
        }
    }
}

async function handleClassData(req, res) {
    try {
        const { department, year, section, courseId } = req.query;

        if (!year || !section) {
            return res.status(400).json({ success: false, error: 'Year and Section are required' });
        }

        const dept = (department || 'CSE').toUpperCase();
        const yearStr = year.toString().toUpperCase();
        const sectionStr = normalizeSection(section);

        // Auto-enroll and sync if courseId present
        if (courseId) {
            try {
                // Ensure course exists first
                const { rows: courseCheck } = await pool.query(
                    'SELECT course_id FROM courses WHERE course_id = $1',
                    [courseId]
                );

                if (courseCheck.length === 0) {
                    await pool.query(
                        'INSERT INTO courses (course_id, course_name, department, credits, is_active) VALUES ($1, $2, $3, 3, true)',
                        [courseId, courseId, dept]
                    );
                }

                await pool.query(
                    `INSERT INTO student_enrollment (student_id, course_id, total_sessions, attended_sessions, attendance_percentage, enrollment_date, semester, academic_year)
                     SELECT student_id, $1, 0, 0, 0, NOW(), '1', '2025-2026'
                     FROM students
                     WHERE TRIM(UPPER(year)) = TRIM(UPPER($2))
                       AND TRIM(UPPER(department)) = TRIM(UPPER($3))
                       AND TRIM(UPPER(section)) = TRIM(UPPER($4))
                     ON CONFLICT (student_id, course_id, semester) DO NOTHING`,
                    [courseId, yearStr, dept, sectionStr]
                );

                const { rows: maxRows } = await pool.query(
                    `SELECT MAX(se.total_sessions) as maxVal
                     FROM student_enrollment se
                     JOIN students s ON se.student_id = s.student_id
                     WHERE TRIM(UPPER(se.course_id)) = TRIM(UPPER($1))
                       AND TRIM(UPPER(s.year)) = TRIM(UPPER($2))
                       AND TRIM(UPPER(s.department)) = TRIM(UPPER($3))
                       AND TRIM(UPPER(s.section)) = TRIM(UPPER($4))`,
                    [courseId, yearStr, dept, sectionStr]
                );

                const currentMax = maxRows[0]?.maxval || 0;
                if (currentMax > 0) {
                    await pool.query(
                        `UPDATE student_enrollment se
                         SET total_sessions = $1,
                             attendance_percentage = (attended_sessions::numeric / NULLIF($2, 0)) * 100
                         FROM students s
                         WHERE se.student_id = s.student_id
                           AND TRIM(UPPER(se.course_id)) = TRIM(UPPER($3))
                           AND TRIM(UPPER(s.year)) = TRIM(UPPER($4))
                           AND TRIM(UPPER(s.department)) = TRIM(UPPER($5))
                           AND TRIM(UPPER(s.section)) = TRIM(UPPER($6))
                           AND se.total_sessions < $7`,
                        [currentMax, currentMax, courseId, yearStr, dept, sectionStr, currentMax]
                    );
                }
            } catch (syncErr) {
                console.log('[SYNC] Silent repair failed:', syncErr.message);
            }
        }

        // Ensure active_sessions table exists for online status tracking
        try {
            await pool.query(`CREATE TABLE IF NOT EXISTS active_sessions (
                student_id VARCHAR(50) PRIMARY KEY,
                proximity VARCHAR(50) DEFAULT 'Unknown',
                last_heartbeat TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )`);
        } catch (tableErr) {
            console.log('[TABLE] active_sessions creation warning:', tableErr.message);
        }

        const query = courseId ? `
            SELECT 
                s.student_id AS "rollNo",
                CONCAT(s.first_name, ' ', s.last_name) AS name,
                COALESCE(se.attendance_percentage, 0) AS percentage,
                COALESCE(se.total_sessions, 0) AS total,
                COALESCE(se.attended_sessions, 0) AS attended,
                EXISTS(
                    SELECT 1 FROM attendance_records AR
                    JOIN sessions sess ON AR.session_id = sess.session_id
                    WHERE AR.student_id = s.student_id 
                    AND TRIM(UPPER(sess.course_id)) = TRIM(UPPER($1))
                    AND sess.status = 'active'
                ) as "justCheckedIn",
                CASE WHEN ash.student_id IS NOT NULL 
                     AND EXTRACT(EPOCH FROM (CURRENT_TIMESTAMP - ash.last_heartbeat)) <= 5
                     THEN true ELSE false END AS "isOnline",
                COALESCE(ash.proximity, 'Unknown') AS proximity
            FROM students s
            LEFT JOIN student_enrollment se ON s.student_id = se.student_id
                AND TRIM(UPPER(se.course_id)) = TRIM(UPPER($1))
            LEFT JOIN active_sessions ash ON s.student_id = ash.student_id
            WHERE TRIM(UPPER(s.year)) = TRIM(UPPER($2))
              AND TRIM(UPPER(s.department)) = TRIM(UPPER($3))
              AND TRIM(UPPER(s.section)) = TRIM(UPPER($4))
            ORDER BY s.student_id ASC
        ` : `
            SELECT 
                s.student_id AS "rollNo",
                CONCAT(s.first_name, ' ', s.last_name) AS name,
                NULL AS percentage,
                0 AS total,
                0 AS attended,
                false AS "justCheckedIn",
                CASE WHEN ash.student_id IS NOT NULL 
                     AND EXTRACT(EPOCH FROM (CURRENT_TIMESTAMP - ash.last_heartbeat)) <= 5
                     THEN true ELSE false END AS "isOnline",
                COALESCE(ash.proximity, 'Unknown') AS proximity
            FROM students s
            LEFT JOIN active_sessions ash ON s.student_id = ash.student_id
            WHERE TRIM(UPPER(s.year)) = TRIM(UPPER($1))
              AND TRIM(UPPER(s.department)) = TRIM(UPPER($2))
              AND TRIM(UPPER(s.section)) = TRIM(UPPER($3))
            ORDER BY s.student_id ASC
        `;

        const params = courseId ? [courseId, yearStr, dept, sectionStr] : [yearStr, dept, sectionStr];

        const result = await pool.query(query, params);
        const rows = result.rows;

        return res.json({ success: true, students: rows });
    } catch (error) {
        console.error('Faculty class-data error:', error);
        res.status(500).json({ error: error.message });
    }
}

async function handleRestartOtp(req, res) {
    try {
        const { facultyId, year, department, section } = req.body;
        const courseId = req.body.courseId ? req.body.courseId.trim().toUpperCase() : null;

        if (!courseId || !year || !section) {
            return res.status(400).json({ success: false, error: 'courseId, year, and section are required' });
        }

        const otp = Math.floor(100000 + Math.random() * 900000).toString();
        const strictDuration = 10;
        const expiresAt = new Date(Date.now() + strictDuration * 1000);
        const className = `${year} ${department}`.trim();

        // Update the LATEST session for this class/course that was active recently
        // Instead of inserting a new one and incrementing counts
        const { rows: updatedSession } = await pool.query(
            `UPDATE sessions 
             SET otp = $1, expires_at = $2, status = 'active'
             WHERE session_id = (
                SELECT session_id FROM sessions 
                WHERE UPPER(course_id) = UPPER($3) 
                AND UPPER(class_name) = UPPER($4)
                AND UPPER(section) = UPPER($5)
                ORDER BY created_at DESC LIMIT 1
             )
             RETURNING *`,
            [otp, expiresAt, courseId, className, section]
        );

        if (updatedSession.length === 0) {
            // Fallback: If no session found, just create a new one (though this shouldn't happen if they see the Restart button)
            await pool.query(
                'INSERT INTO sessions (faculty_id, course_id, class_name, section, otp, expires_at) VALUES ($1, $2, $3, $4, $5, $6)',
                [facultyId || 'FAC001', courseId, className, section, otp, expiresAt]
            );
        }

        console.log(`[RESTART] Restarted OTP for ${className} - ${section}`);
        res.json({ success: true, otp, duration: strictDuration, expiresAt: expiresAt.toISOString() });

    } catch (error) {
        console.error('Restart OTP error:', error);
        res.status(500).json({ success: false, error: error.message });
    }
}

async function handleStopSession(req, res) {
    try {
        const { year, department, section } = req.body;
        const courseId = req.body.courseId ? req.body.courseId.trim().toUpperCase() : null;

        if (!courseId || !year || !section) {
            return res.status(400).json({ success: false, error: 'courseId, year, and section are required' });
        }

        const className = `${year} ${department}`.trim();

        // Mark all active sessions for this course/class as expired
        await pool.query(
            `UPDATE sessions SET status = 'expired', expires_at = NOW() 
             WHERE UPPER(course_id) = UPPER($1) 
             AND UPPER(class_name) = UPPER($2)
             AND UPPER(section) = UPPER($3)
             AND status = 'active'`,
            [courseId, className, section]
        );

        console.log(`[STOP] Session stopped for ${courseId} - ${className} - Section ${section}`);

        res.json({ success: true, message: 'Session stopped successfully' });
    } catch (error) {
        console.error('Stop session error:', error);
        res.status(500).json({ success: false, error: error.message });
    }
}

export default async (req, res) => {
    setCors(res);
    if (req.method === 'OPTIONS') return res.status(200).end();

    const segments = getSubPath(req.url);

    if (segments.length === 1) {
        if (segments[0] === 'subjects') return handleSubjects(req, res);
        if (segments[0] === 'generate-otp' && req.method === 'POST') return handleGenerateOtp(req, res);
        if (segments[0] === 'restart-otp' && req.method === 'POST') return handleRestartOtp(req, res);
        if (segments[0] === 'stop-session' && req.method === 'POST') return handleStopSession(req, res);
        if (segments[0] === 'class-data') return handleClassData(req, res);
    }

    res.status(404).json({ error: 'Faculty endpoint not found', path: segments });
};
