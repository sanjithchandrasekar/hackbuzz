const { Pool } = require('pg');
const pool = new Pool({
    connectionString: 'postgresql://postgres.udfphsvzhigupkhdagyx:shanjaym909@aws-1-ap-southeast-1.pooler.supabase.com:6543/postgres?pgbouncer=true',
    ssl: { rejectUnauthorized: false }
});

const rawData = `
24CSR240 ROFINA FATHIMA B
24CSR241 ROHINI R
24CSR242 ROHITH A
24CSR243 ROHITH P
24CSR244 ROHITHRAM R
24CSR245 RUBIGA D
24CSR246 RUPESH M
24CSR247 SABARINATHAN T
24CSR248 SABARISH T
24CSR249 SABEEHA S
24CSR250 SABIKSHA N
24CSR251 SACHIKA P
24CSR252 SAJITH R
24CSR253 SAKTHI PRANAV S
24CSR254 SAKTHIVEL V
24CSR255 SAM DUBKE D
24CSR256 SAMRITHA A R
24CSR257 SAMYUKTHA K S
24CSR258 SAMYUKTHA SELVARAJ
24CSR259 SANDHIYA S
24CSR260 SANJANA SHRI A D
24CSR261 SANJANA SRI S
24CSR262 SANJAY G
24CSR263 SANJAY S
24CSR264 SANJAYKUMAR D K
24CSR265 SANJEEV S
24CSR266 SANJEEV V
24CSR267 SANJITH M C
24CSR268 SANTHIYA D
24CSR269 SANTHIYA R
24CSR270 SANTHIYA S
24CSR271 SANTHOSH KUMAR R
24CSR272 SARANYA P
24CSR273 SASHTIKA M
24CSR274 SAVITHA SREE S
24CSR275 SELVA VINOTH S
24CSR276 SHAHUL HAMEED M
24CSR277 SHANJAY MOHANRAJ
24CSR278 SHANMUGA PRIYA S
24CSR279 SHANMUGARAJ K
24CSR280 SHARAN R S
24CSR281 SHARMITHA S
24CSR282 SHARNIKA SREE S P
24CSR283 SHARVESHRAM R L
24CSR284 SHERVESHKUMAR R
24CSR285 SHOBIKA K
24CSR286 SHREE VAISHNAV K N
24CSR287 SHRI PRABHAGAR P K
24CSR288 SINDHU D
24CSR289 SIVAPRASATH K S
24CSR290 SIVAPRIYAN P
24CSR291 SIVARAMAKRISHNAN R
24CSR292 SNEKA S
24CSR293 SOBIKA M
24CSR294 SOORYAPRABU A N
24CSR295 SOUMITHA K
24CSR296 SOWMIYA S
24CSR297 SRI HARINII K
24CSR298 SRI RANGAN T
24CSL364 DHANUPRAVEEN G
24CSL365 HARIELLAPPAN M
24CSL379 PRAGADEESH E L
24CSL380 SRIDHAR C R
`;

async function seed() {
    try {
        console.log('Seeding students...');
        const lines = rawData.trim().split('\n');
        let count = 0;

        for (let line of lines) {
            line = line.trim();
            if (!line) continue;

            const parts = line.split(' ');
            const roll = parts[0];
            const nameParts = parts.slice(1);

            let firstName = '', lastName = '.';
            if (nameParts.length > 1) {
                firstName = nameParts.slice(0, nameParts.length - 1).join(' ');
                lastName = nameParts[nameParts.length - 1];
            } else {
                firstName = nameParts.join(' ');
            }

            const dept = 'CSE';
            const year = 'II';
            const section = 'E';

            await pool.query(`
                INSERT INTO students(student_id, first_name, last_name, department, year, section, email)
                VALUES($1, $2, $3, $4, $5, $6, $7)
                ON CONFLICT (student_id) DO UPDATE 
                SET year = EXCLUDED.year, section = EXCLUDED.section
            `, [roll, firstName, lastName, dept, year, section, roll + '@student.edu']);
            count++;
        }
        console.log(`Seeded ${count} students.`);
        process.exit(0);
    } catch (err) {
        console.error('Seed error:', err);
        process.exit(1);
    }
}
seed();
