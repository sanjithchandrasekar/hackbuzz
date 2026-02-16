const fs = require('fs');
const pdfParse = require('pdf-parse');
const mysql = require('mysql2/promise');
const path = require('path');
require('dotenv').config();

// Files to process
const files = [
    'II CSE B NAMELIST.pdf',
    'II CSE C NAMELIST.pdf',
    'II CSE E NAMELIST.pdf'
];

// Database configuration
const dbConfig = {
    host: process.env.DB_HOST || 'localhost',
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || 'Mysql@123',
    database: process.env.DB_NAME || 'attendance_system'
};

async function insertStudent(connection, studentId, fullName, section, year, department) {
    try {
        // Name processing
        const nameParts = fullName.split(' ');
        let firstName = fullName;
        let lastName = '';

        if (nameParts.length > 1) {
            const lastPart = nameParts[nameParts.length - 1];
            if (lastPart.length <= 2) {
                lastName = lastPart;
                firstName = nameParts.slice(0, -1).join(' ');
            } else {
                lastName = lastPart;
                firstName = nameParts.slice(0, -1).join(' ');
            }
        }

        // Check if exists
        const [rows] = await connection.execute(
            'SELECT student_id FROM students WHERE student_id = ?',
            [studentId]
        );

        if (rows.length === 0) {
            const query = `
                INSERT INTO students 
                (student_id, first_name, last_name, email, department, year, class_name, section, is_active) 
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            `;

            const email = `${studentId.toLowerCase()}@student.edu`;
            const className = 'CSE ' + section; // e.g. "CSE B"

            await connection.execute(query, [
                studentId,
                firstName,
                lastName,
                email,
                department,
                year,
                className,
                section,
                1 // is_active
            ]);
            return true;
        }
        return false;
    } catch (err) {
        console.error(`Error inserting ${studentId}: ${err.message}`);
        return false;
    }
}

async function processFile(fileName, connection) {
    const pdfPath = path.join(__dirname, '..', fileName);
    console.log(`\nProcessing ${fileName}...`);

    // Extract section from filename (e.g., "II CSE B" -> "B")
    const sectionMatch = fileName.match(/II CSE ([A-Z]) NAMELIST/);
    const section = sectionMatch ? sectionMatch[1] : 'A';
    const department = 'CSE';
    const year = 'II';

    if (!fs.existsSync(pdfPath)) {
        console.error(`File not found: ${pdfPath}`);
        return;
    }

    const dataBuffer = fs.readFileSync(pdfPath);

    try {
        // Handle potential import issues with pdf-parse
        let parser = pdfParse;

        console.log(`Debug - pdfParse type for ${fileName}:`, typeof parser);
        if (typeof parser === 'object') {
            console.log('Debug - pdfParse keys:', Object.keys(parser));
            if (parser.default) console.log('Debug - pdfParse.default present');
        }

        // If it's an object with a default property (ESM interop), use that
        if (typeof parser !== 'function' && parser && parser.default) {
            parser = parser.default;
        }

        if (typeof parser !== 'function') {
            throw new Error(`pdf-parse is not a function. It is: ${typeof parser}`);
        }

        const data = await parser(dataBuffer);
        const lines = data.text.split('\n');

        let insertedCount = 0;
        let processedCount = 0;

        for (const line of lines) {
            const trimmed = line.trim();
            // Regex to find Student ID (e.g., 24CSR123, 23CSR...)
            // Case insensitive, looks for 2 digits + CSR + digits
            const idMatch = trimmed.match(/\b(\d{2}CSR\d{3,})\b/i);

            if (idMatch) {
                const studentId = idMatch[1].toUpperCase();

                // Name is typically after the ID in these lists
                // Split by the ID and take the part after
                const parts = trimmed.split(idMatch[0]);
                if (parts.length > 1) {
                    let name = parts[1].trim();
                    // Remove leading/trailing non-letter chars if any (like "." or "-")
                    name = name.replace(/^[^a-zA-Z]+|[^a-zA-Z.]+$/g, '').trim();

                    if (name.length > 2) {
                        const inserted = await insertStudent(connection, studentId, name, section, year, department);
                        if (inserted) {
                            insertedCount++;
                            process.stdout.write('+');
                        } else {
                            process.stdout.write('.');
                        }
                        processedCount++;
                    }
                }
            }
        }
        console.log(`\nFinished ${fileName}: Found ${processedCount}, Added ${insertedCount} new students.`);

    } catch (err) {
        console.error(`Error parsing ${fileName}:`, err);
    }
}

async function run() {
    let connection;
    try {
        connection = await mysql.createConnection(dbConfig);
        console.log('Connected to database.');

        for (const file of files) {
            await processFile(file, connection);
        }

    } catch (err) {
        console.error('Database connection error:', err);
    } finally {
        if (connection) await connection.end();
        console.log('\nAll operations completed.');
    }
}

run();
