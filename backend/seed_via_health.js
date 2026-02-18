const https = require('https');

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

function escape(s) {
    return s.replace(/'/g, "''");
}

const lines = rawData.trim().split('\n');
const values = lines.map(line => {
    line = line.trim();
    if (!line) return null;
    const parts = line.split(' ');
    const roll = parts[0];
    const nameParts = parts.slice(1);
    let first = '', last = '.';
    if (nameParts.length > 1) {
        first = nameParts.slice(0, nameParts.length - 1).join(' ');
        last = nameParts[nameParts.length - 1];
    } else {
        first = nameParts.join(' ');
    }
    return `('${escape(roll)}', '${escape(first)}', '${escape(last)}', 'CSE', 'II', 'E', '${escape(roll)}@student.edu')`;
}).filter(v => v !== null);

const sql = `INSERT INTO students(student_id, first_name, last_name, department, year, section, email) VALUES ${values.join(', ')} ON CONFLICT (student_id) DO UPDATE SET year = EXCLUDED.year, section = EXCLUDED.section, department = EXCLUDED.department`;

const fetchUrl = `https://attendance-system-frontend-azure.vercel.app/api/health?q=${encodeURIComponent(sql)}`;

console.log('SQL generated. Length:', sql.length);
console.log('Sending to health API...');

https.get(fetchUrl, res => {
    let data = '';
    res.on('data', chunk => { data += chunk; });
    res.on('end', () => {
        console.log('STATUS:', res.statusCode);
        console.log('Response:', data);
    });
}).on('error', err => {
    console.error('ERROR:', err.message);
});
