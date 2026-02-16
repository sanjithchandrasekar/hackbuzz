
const mysql = require('mysql2/promise');
require('dotenv').config();

const rawData = `
23CSR063 GOKILA S
23CSR064 GOKUL C
23CSR065 GOPI SANKAR M
23CSR066 GOVARDHAN T
23CSR067 GOWRISHANKAR A
23CSR068 GOWTHAM C D
23CSR069 GOWTHAM R
23CSR070 HAARINI S
23CSR071 HARI KIRUTHIK G R
23CSR072 HARI PRASAATH M S
23CSR073 HARI PRASATH G
23CSR075 HARIS P M
23CSR076 HARISANKAR S
23CSR077 HARISH KANNAN N
23CSR078 HARISH SRI RAGUNATH V
23CSR079 HARRITHASHRI S V
23CSR080 HARSADH PERUMAL
23CSR081 HARSHINI C R
23CSR082 HARSHINI E
23CSR083 HARSSHITH S
23CSR084 HEMALEKHA R
23CSR085 HEMAVATHI K S
23CSR086 INDHUJA V S
23CSR087 INIKA P S
23CSR088 IRFANA SAJRIN M
23CSR089 JAIYANTH T
23CSR090 JAYARAJ M
23CSR091 JAYASURYA S
23CSR092 JEEVIGA S K
23CSR093 JIVI ASHWIN B
23CSR094 JOSHNA K
23CSR095 KAAVIYASRY R B
23CSR096 KALAIYARASU T
23CSR097 KALANITHI M
23CSR098 KALI THIRESH K
23CSR099 KAMALRAJ I
23CSR100 KANISHKAA BOOPATHI RAAJ
23CSR101 KARISNI D
23CSR102 KARTHIK PRANAV SIVARAJ
23CSR103 KARTHIKA S
23CSR104 KATHIR M
23CSR105 KAVIN R
23CSR106 KAVIYA R
23CSR107 KAVYA P
23CSR108 KAVYADARSHINI M
23CSR109 KEERTHIKA V
23CSR110 KIRAN SEKAR C
23CSR111 KIRUBASRI P
23CSR112 KIRUTHICK B
23CSR113 KIRUTHIKA A
23CSR114 KISHORE KUMAR R N
23CSR115 KISHORE S
23CSR116 KISHORE SANKAR G
23CSR117 KOWSHIK P
23CSR118 LAKSHMI NARAYAN R
23CSR119 LOKESH P
23CSR120 MANEDEEP M
23CSR121 MANIMEGALAI D
23CSR122 MANISHA K
23CSR123 MANOJ I
23CSR124 MANOJ P
23CSR125 MANOJH B
23CSL255 HARINI PRIYA M
23CSL257 KRISHNAMOORTHI P
23CSL258 MYLAANANTH G T
23CSL259 PHOEBE K J
22CSR163 ROHAAN P S
`;

async function run() {
    console.log('--- SEEDING CSE III-B ---');
    try {
        const pool = mysql.createPool({
            host: process.env.DB_HOST || 'localhost',
            user: process.env.DB_USER || 'root',
            password: process.env.DB_PASSWORD || '',
            database: process.env.DB_NAME || 'attendance_system',
            connectionLimit: 10
        });

        const lines = rawData.trim().split('\n');
        let count = 0;

        const connection = await pool.getConnection();

        for (let line of lines) {
            line = line.trim();
            if (!line) continue;

            // Extract Roll (first token) and Name (rest)
            const parts = line.split(' ');
            const roll = parts[0];
            const name = parts.slice(1).join(' ');

            // Split First/Last Name (Last token as Last Name)
            const nameParts = name.split(' ');
            let lastName = '.';
            let firstName = name;

            if (nameParts.length > 1) {
                lastName = nameParts[nameParts.length - 1]; // Last token
                firstName = nameParts.slice(0, nameParts.length - 1).join(' '); // Rest
            }

            // Fixed Attributes for this list
            const dept = 'CSE';
            const year = 'III';
            const section = 'B';
            const email = roll + '@student.edu';

            try {
                await connection.execute(`
                    INSERT INTO students (student_id, first_name, last_name, department, year, section, email)
                    VALUES (?, ?, ?, ?, ?, ?, ?)
                    ON DUPLICATE KEY UPDATE 
                        first_name=VALUES(first_name), 
                        last_name=VALUES(last_name),
                        department=VALUES(department),
                        year=VALUES(year),
                        section=VALUES(section)
                `, [roll, firstName, lastName, dept, year, section, email]);
                count++;
                // console.log(`Processed: ${roll} - ${name}`);
            } catch (err) {
                console.error(`Failed ${roll}: ${err.message}`);
            }
        }

        connection.release();
        await pool.end();
        console.log(`Successfully seeded ${count} students for CSE III-B.`);

    } catch (e) {
        console.error('Script Error:', e);
    }
}

run();
