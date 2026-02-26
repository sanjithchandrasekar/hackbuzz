const { Pool } = require('pg');
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '../.env') });

const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: { rejectUnauthorized: false }
});

// ============================================================================
// RAW DATA: STUDENTS
// ============================================================================

const STUDENTS_DATA = {
    'IV-A': `
        22CSR001 AAKESH RAJ R
        22CSR002 AARUMUGAN S
        22CSR003 ABHINAYA P S
        22CSR004 ABHISNEHA M.S.
        22CSR005 ABINAYA B
        22CSR007 ADITHYAN M
        22CSR008 AHALYA R
        22CSR009 AJAY M
        22CSR010 AJAY R
        22CSR011 AKASH KISHORE
        22CSR012 AKASHINE Y
        22CSR013 AKSHITHA A.V.
        22CSR014 AMUDHAVAN M
        22CSR015 ANAND S
        22CSR016 ANANTHAKUMAR S
        22CSR017 ANBARASAN T
        22CSR018 ARCHNA V
        22CSR019 ARUL MURUGAN S
        22CSR020 ARUN KARTHIK S
        22CSR021 ARUNA A
        22CSR022 ARUNESH S
        22CSR023 ARVIND M
        22CSR024 ASHILIN B S
        22CSR025 ASHWANTH S
        22CSR026 ASHWATHI S L
        22CSR027 ASWANTH K N
        22CSR028 ASWINPRABU S
        22CSR029 BAIRAVI PL
        22CSR030 BAVYADHARSHINI R
        22CSR031 BHARATH P
        22CSR032 CHANDRAN T
        22CSR033 CHANDRU A
        22CSR034 CHINNATHAMBI C
        22CSR035 CHIRIN BANU M
        22CSR036 DARUN ADITHIYA V S
        22CSR037 DEBEHAA J
        22CSR038 DEEPAK P
        22CSR039 DEEPIGA P
        22CSR040 DEEPIKA S
        22CSR041 DEEPIKA.P.M
        22CSR042 DEVASRI A
        22CSR043 DHAARANI G
        22CSR044 DHAMAYANDHI R
        22CSR045 DHANUSH K
        22CSR046 DHARSHINI M K
        22CSR047 DHARSHINI S
        22CSR048 DHINESH KUMARAN S
        22CSR049 DINESH KARTHIK RAJAN D
        22CSR050 DINESH KUMAR S
        22CSR051 DIVAKAR A
        22CSR052 DIVYA K
        22CSR053 ELANKUMARAN R
        22CSR054 GAURAV ADHITHYA M
        22CSR055 GOBIKA S
        22CSR056 GOKUL S
        22CSR057 GOPIKA K G
        22CSR058 GOWRI SHANKAR V
        22CSR059 GOWSHIK S
        22CSR060 GUNAL C
        22CSR061 GURUPRASAATH S
        22CSR117 MATHAV RA
        22CSL245 ANIRUDH SRIRAM K S
        22CSL247 BOOMESH P
        22CSL248 DHARANI M
        22CSL249 DHARANIDHARAN P
    `,
    'IV-B': `
        22CSR062 HARESH L S
        22CSR063 HARINEE N J
        22CSR064 HARINI C S
        22CSR065 HARINI S
        22CSR066 HARISH E
        22CSR067 HARITHA E
        22CSR068 HARISHITHA KANNAN
        22CSR069 HEMAARTHI G
        22CSR070 HEMANATH B
        22CSR071 IKJAS RASOOL P
        22CSR072 INDHUJA T
        22CSR073 INIGASHREE N S
        22CSR075 JAHAGANAPATHI S
        22CSR076 JANARTHIKAN V
        22CSR078 JASHWANTH V M
        22CSR079 JAYA NIRENJAN A C
        22CSR080 JAYA VIJAAY C J
        22CSR081 JAYAANTH S R
        22CSR082 JAYAVARDHINI R
        22CSR083 JEBIN JOSE J
        22CSR084 KAJOL SUSHMITHA K
        22CSR085 KALAISELVI R
        22CSR086 KAMAL KISHORE V
        22CSR087 KAMALESHWARAN A
        22CSR088 KANMANIPRIYA S
        22CSR089 KARTHYAYENI P
        22CSR091 KARUPPUCHAMY AISHWARYA
        22CSR092 KAVIARASU R P
        22CSR093 KAVIN KUMAR B
        22CSR094 KAVINNATH A R
        22CSR095 KAVIYA VARMA R
        22CSR096 KEERTHANA S
        22CSR097 KEERTHIVASAN K
        22CSR098 KESAVA PRABHA L
        22CSR099 KESHORE V M
        22CSR100 KISHORE S
        22CSR101 KISHORE V
        22CSR102 KOWSALYA D
        22CSR103 KRISHNAN P
        22CSR104 LAKSHANA KAMALI S
        22CSR105 LAKSHANA V
        22CSR106 LATHIKA K
        22CSR107 LAVANA V
        22CSR108 MADHANA HARISH J K
        22CSR110 MADHUVANTHI M
        22CSR111 MADHUVARSHINI M
        22CSR112 MAHASHWIN V
        22CSR113 MALARAVAN R
        22CSR114 MALARSELVI M
        22CSR115 MALINI R
        22CSR116 MANOJKUMAR B
        22CSR118 MAVEEN G
        22CSR119 MAYILANANDHAN D
        22CSR120 MITHARSHANA T V
        22CSR121 MONEISSH A G
        22CSR122 MOUNISA V
        22CSR133 NISHANTHINI M K
        22CSL250 HARIPRASATH P
        22CSL251 HARIHARAN J
        22CSL253 KAVINRAJ J
        22CSL254 KIRTHIK V
    `,
    'IV-C': `
        22CSR123 MUGESH S
        22CSR124 MUGESH V
        22CSR125 MUKESH M
        22CSR126 NANDHITHA P
        22CSR127 NANTHITHA M
        22CSR128 NARENDIRAN S
        22CSR129 NAVIN V
        22CSR130 NIDHARSAN V
        22CSR131 NIKIL PRASANNA K S
        22CSR132 NIKILHARI R
        22CSR134 NITHESH M P
        22CSR135 NITHIES KUMAR M
        22CSR136 NITHISH KUMAR K I
        22CSR137 NITHYA R
        22CSR138 NIVEDHA K
        22CSR139 NIVETHIKA S
        22CSR140 PAGALAVAN K S
        22CSR141 PARTHASARATHI S
        22CSR142 PAVISH KUMAR R
        22CSR143 PAVITHRA B
        22CSR144 PAVITHRA R S
        22CSR145 PRADEEP SAKTHI S
        22CSR146 PRAHALATH P J K
        22CSR147 PRAMESH KUMAR K J
        22CSR148 PRANAVDEEP A M
        22CSR149 PRANESH C
        22CSR150 PRASANNA S
        22CSR151 PRASANNDH RAAJU M R
        22CSR152 PRAVEEN J
        22CSR153 PRAVIN S
        22CSR154 PRIYADARSHINI S
        22CSR155 PRIYASAKI S
        22CSR156 RAGUL E S
        22CSR157 RAGULANDIRAN M
        22CSR158 RAHUL SIDDHARTH D H
        22CSR159 RAMACHANDRAN A
        22CSR160 RASWANTHSABARISH J M
        22CSR161 RESHMA M
        22CSR162 RITHANYA S
        22CSR164 ROSHNI MAGESH
        22CSR165 SACHINSANDRON S
        22CSR166 SAFRIN BARGANA A
        22CSR167 SAHASRAN M
        22CSR168 SAKTHIVAISHNAVI N
        22CSR169 SAMPRITHA A
        22CSR170 SAMVARDHANI D
        22CSR171 SAMYUKTHA S
        22CSR172 SANCHAY M
        22CSR173 SANDHISH J
        22CSR174 SANDHIYA G
        22CSR175 SANJAI S
        22CSR176 SANJAY N
        22CSR177 SANTHOSH P
        22CSR178 SANTHOSH S
        22CSR179 SARAN AVINASH B
        22CSR180 SARAVANAN S
        22CSR181 SASIREKHA V L
        22CSR182 SATHIYASEELAN S
        22CSL255 KIRUBAKARAN M
        22CSL257 MOHAMED MAAHIJ N
        22CSL258 NAVIN KUMAR D
        22CSL260 RITHIK S
    `,
    'IV-D': `
        22CSR183 SESHANANDH K
        22CSR184 SHAFEER AHAMED M
        22CSR186 SHALINI Y.S.
        22CSR187 SHARAN PRASATH S
        22CSR188 SHERIN AAMINAA I
        22CSR189 SHIVANANDHAN J
        22CSR190 SHREE VARSHANA R
        22CSR191 SHRIRAAM M K S
        22CSR192 SHYAMSARAN R
        22CSR193 SIBIRAJ M
        22CSR194 SIBISASTIVEL V
        22CSR195 SINDHU A
        22CSR196 SINDHU K
        22CSR197 SIVA SAKTHI V
        22CSR198 SIVADEEP N
        22CSR199 SIVARANJANI C
        22CSR200 SIVASRI R
        22CSR201 SOORYAPANDIAN S P
        22CSR202 SOWBARANIGA K
        22CSR203 SOWMIKA A
        22CSR204 SRI MANOJ R
        22CSR205 SRUTHI R
        22CSR206 SUBASHINI C
        22CSR207 SUDHARSAN R
        22CSR208 SUDHARSHANA B
        22CSR209 SUDHARSUN M
        22CSR210 SUGANTH A
        22CSR211 SUKESH S
        22CSR212 SUMITHAA P V R
        22CSR213 SURIYAA N S
        22CSR214 SURYA U S
        22CSR215 SWATHI E
        22CSR216 SWATHI K
        22CSR217 SWETHA M
        22CSR218 SWETHA R
        22CSR219 TAARUNRAJ V P
        22CSR220 TAMILARASI P
        22CSR221 THAMIL VASANTH G K
        22CSR222 THARANI G
        22CSR223 THARUN S
        22CSR224 THESEGA P S
        22CSR225 THIVISHA S
        22CSR226 THRISHA S
        22CSR227 TRISHA S
        22CSR228 VAISHNAVI K
        22CSR229 VANJULA S
        22CSR230 VARSHINE T
        22CSR231 VARSHINI S
        22CSR232 VARUNIKAA K
        22CSR233 VIBUDESH R B
        22CSR234 VIGNESH G
        22CSR235 VIGNESHWARAN B.
        22CSR236 VIJAY BHARATH V
        22CSR237 VIJAYA GOPIKHA S
        22CSR238 VIJAYA KRISHNA C
        22CSR239 VIJITH S B
        22CSR240 VIKAS P
        22CSR241 VISHAL K K
        22CSR242 VISHAL T
        22CSR243 VISHNUPRIYA R
        22CSR244 VRUTHIKA L S
        22CSL261 SANDEEP P S
        22CSL264 SNEHITH S K
        22CSL265 SRI SURIYA S
    `,
    'II-B': `
        24CSR060 DHARSHAN DHARMADURAI S
        24CSR061 DHARSHINI N
        24CSR062 DHARSINI B
        24CSR063 DHARUN KRISHNAN K
        24CSR064 DHARUN M
        24CSR065 DHARWISH AHAMED R
        24CSR066 DHINESH R
        24CSR067 DHIVASHINI K P
        24CSR068 DHIVYA K
        24CSR069 DHIVYA PRAKASH J
        24CSR070 DHIVYASHREE S
        24CSR071 DILJITH P
        24CSR072 DINESH E
        24CSR073 DINESH S
        24CSR074 DIVIJA KALAIARASI SAKTHIVEL
        24CSR075 DIVIJA R L
        24CSR076 DURGA B
        24CSR077 FEROZ S
        24CSR079 GOKULNATH R
        24CSR080 GOPINATH P
        24CSR081 GOWSHIKA V P
        24CSR082 GOWTHAM G
        24CSR083 GOWTHAM K
        24CSR084 GOWTHAMSRI S
        24CSR085 GUHAN M
        24CSR086 GUNAVARMAN M S
        24CSR087 GURU M S
        24CSR088 GURUPRASAD S S
        24CSR089 HANISHKA C
        24CSR090 HARIHARAN R
        24CSR091 HARIESH MATHAV M S
        24CSR092 HARIHARAN N
        24CSR093 HARIHARAN S
        24CSR094 HARIKRISHNAN E M
        24CSR095 HARINI S
        24CSR096 HARIPRIYA S
        24CSR097 HARISANTH K
        24CSR098 HARISH RAHUL N V
        24CSR099 HARISHRAJ V
        24CSR100 HARSH SHUKLA U
        24CSR101 HARSHA D
        24CSR102 HARSHITHA FATIMA JAMES VICTOR
        24CSR103 HEMA S
        24CSR104 HEMANTHKUMAR K
        24CSR105 HENCY J
        24CSR106 INBAKUMARAN S
        24CSR107 ISWARYA S
        24CSR108 JAGADEEP C K
        24CSR109 JAMUNA MOHAN
        24CSR110 JAMUNADEVI K
        24CSR111 JANA K
        24CSR112 JANANI G S
        24CSR113 JANANI P B
        24CSR114 JAYASURYA K
        24CSR115 JEEVANANTHAM A
        24CSR116 JEEVAROSHINI B
        24CSR117 JEEVIKA V
        24CSR119 JOKITH M
        24CSL363 DARSHAN K
        24CSL366 JAYANTHAN P
        24CSL368 KAVIN K R
        24CSL371 MEISHANTH R
    `,
    'II-C': `
        24CSR120 JOSHYA DEFFY D
        24CSR121 JOTHIVEL V C
        24CSR122 KALAI BHARATHI B
        24CSR123 KALAIYARASU N
        24CSR124 KANIKA G
        24CSR125 KANIMOZHI R
        24CSR126 KANISHKA C
        24CSR127 KANISHKA S(20 /01 / 2007)
        24CSR128 KANISHKA S(11 / 10 / 2006)
        24CSR129 KARTHIKEYAN M
        24CSR130 KARTHIKHA A
        24CSR131 KATHIRA S
        24CSR132 KAVEYAA SREE SMR
        24CSR133 KAVIAMUDHAN K S
        24CSR134 KAVIN PRANESH R K
        24CSR135 KAVIN PRASANTH S G
        24CSR136 KAVIN S
        24CSR137 KAVINILA A
        24CSR138 KAVISHREE C
        24CSR139 KAVIYA G
        24CSR140 KEERTHANA G
        24CSR141 KEERTHANA R
        24CSR142 KEWIN S
        24CSR143 KIRITHIKSH R
        24CSR144 KIRUTHIK PRANAV B K
        24CSR145 KIRUTHIKA S R
        24CSR146 KISHOR M
        24CSR147 KISHORE KUMAR M
        24CSR148 KRISANTH CHANDRASEKARAN VANITHA
        24CSR149 KRISHNAMOORTHY R
        24CSR150 KRUBA SAGARI S
        24CSR151 LAKSHANA U E
        24CSR152 LETHISH M
        24CSR153 LIGESH ADITHYA M
        24CSR154 LOGANAND J
        24CSR155 LOGASRI D
        24CSR156 LOKESH K V
        24CSR157 MADHAN G P
        24CSR159 MADHU M
        24CSR160 MADHUVARSHINI R
        24CSR161 MAHALAKSHMI R
        24CSR162 MAHARAJA A
        24CSR163 MAHENDARSINGH S
        24CSR164 MAHETEESWARAN C
        24CSR165 MALATHI G
        24CSR166 MANOJ N
        24CSR167 MANUSA D
        24CSR168 MATHIVANAN K
        24CSR169 MATHIVARSHINI B
        24CSR170 MEIMATHAN S
        24CSR171 MENAGA DEVI V
        24CSR172 MIDHUNKAANTH A S
        24CSR173 MIDUN S
        24CSR174 MIRTULA S
        24CSR175 MITHILESH B R
        24CSR176 MITHRA M
        24CSR177 MITHRA NILA K S
        24CSR178 MITHRADEVI R
        24CSR179 MITHUN CHAKRAVARTHY U M
        24CSL372 MURUGARAJAN M
        24CSL373 NAGUL V
        24CSL374 NARUN K S
    `,
    'II-E': `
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
    `
};

// ============================================================================
// RAW DATA: TIMETABLES
// ============================================================================

const TIMETABLES = {
    'IV': {
        'A': { 'Monday-1': 'SQT', 'Monday-2': 'SQT', 'Monday-3': 'OE', 'Monday-4': 'OE', 'Monday-5': 'PROJ', 'Monday-6': 'PROJ', 'Monday-7': 'PROJ', 'Tuesday-1': 'OE', 'Tuesday-2': 'OE', 'Tuesday-3': 'SQT', 'Tuesday-4': 'SQT', 'Tuesday-5': 'PROJ', 'Tuesday-6': 'PROJ', 'Tuesday-7': 'PROJ', 'Wednesday-1': 'SQT', 'Wednesday-2': 'SQT', 'Wednesday-3': 'OE', 'Wednesday-4': 'OE', 'Wednesday-5': 'PROJ', 'Wednesday-6': 'PROJ', 'Wednesday-7': 'PROJ', 'Thursday-1': 'OE', 'Thursday-2': 'OE', 'Thursday-3': 'SQT', 'Thursday-4': 'SQT', 'Thursday-5': 'PROJ', 'Thursday-6': 'PROJ', 'Thursday-7': 'PROJ', 'Friday-1': 'SQT', 'Friday-2': 'SQT', 'Friday-3': 'OE', 'Friday-4': 'OE', 'Friday-5': 'PROJ', 'Friday-6': 'PROJ', 'Friday-7': 'PROJ', 'Saturday-1': 'PROJ', 'Saturday-2': 'PROJ', 'Saturday-3': 'PROJ', 'Saturday-4': 'PROJ', 'Saturday-5': 'PROJ', 'Saturday-6': 'PROJ', 'Saturday-7': 'PROJ' },
        'B': { 'Monday-1': 'SQT', 'Monday-2': 'SQT', 'Monday-3': 'OE', 'Monday-4': 'OE', 'Monday-5': 'PROJ', 'Monday-6': 'PROJ', 'Monday-7': 'PROJ', 'Tuesday-1': 'OE', 'Tuesday-2': 'OE', 'Tuesday-3': 'SQT', 'Tuesday-4': 'SQT', 'Tuesday-5': 'PROJ', 'Tuesday-6': 'PROJ', 'Tuesday-7': 'PROJ', 'Wednesday-1': 'SQT', 'Wednesday-2': 'SQT', 'Wednesday-3': 'OE', 'Wednesday-4': 'OE', 'Wednesday-5': 'PROJ', 'Wednesday-6': 'PROJ', 'Wednesday-7': 'PROJ', 'Thursday-1': 'OE', 'Thursday-2': 'OE', 'Thursday-3': 'SQT', 'Thursday-4': 'SQT', 'Thursday-5': 'PROJ', 'Thursday-6': 'PROJ', 'Thursday-7': 'PROJ', 'Friday-1': 'SQT', 'Friday-2': 'SQT', 'Friday-3': 'OE', 'Friday-4': 'OE', 'Friday-5': 'PROJ', 'Friday-6': 'PROJ', 'Friday-7': 'PROJ', 'Saturday-1': 'PROJ', 'Saturday-2': 'PROJ', 'Saturday-3': 'PROJ', 'Saturday-4': 'PROJ', 'Saturday-5': 'PROJ', 'Saturday-6': 'PROJ', 'Saturday-7': 'PROJ' },
        'C': { 'Monday-1': 'SQT', 'Monday-2': 'SQT', 'Monday-3': 'OE', 'Monday-4': 'OE', 'Monday-5': 'PROJ', 'Monday-6': 'PROJ', 'Monday-7': 'PROJ', 'Tuesday-1': 'OE', 'Tuesday-2': 'OE', 'Tuesday-3': 'SQT', 'Tuesday-4': 'SQT', 'Tuesday-5': 'PROJ', 'Tuesday-6': 'PROJ', 'Tuesday-7': 'PROJ', 'Wednesday-1': 'SQT', 'Wednesday-2': 'SQT', 'Wednesday-3': 'OE', 'Wednesday-4': 'OE', 'Wednesday-5': 'PROJ', 'Wednesday-6': 'PROJ', 'Wednesday-7': 'PROJ', 'Thursday-1': 'OE', 'Thursday-2': 'OE', 'Thursday-3': 'SQT', 'Thursday-4': 'SQT', 'Thursday-5': 'PROJ', 'Thursday-6': 'PROJ', 'Thursday-7': 'PROJ', 'Friday-1': 'SQT', 'Friday-2': 'SQT', 'Friday-3': 'OE', 'Friday-4': 'OE', 'Friday-5': 'PROJ', 'Friday-6': 'PROJ', 'Friday-7': 'PROJ', 'Saturday-1': 'PROJ', 'Saturday-2': 'PROJ', 'Saturday-3': 'PROJ', 'Saturday-4': 'PROJ', 'Saturday-5': 'PROJ', 'Saturday-6': 'PROJ', 'Saturday-7': 'PROJ' },
        'D': { 'Monday-1': 'SQT', 'Monday-2': 'SQT', 'Monday-3': 'OE', 'Monday-4': 'OE', 'Monday-5': 'PROJ', 'Monday-6': 'PROJ', 'Monday-7': 'PROJ', 'Tuesday-1': 'OE', 'Tuesday-2': 'OE', 'Tuesday-3': 'SQT', 'Tuesday-4': 'SQT', 'Tuesday-5': 'PROJ', 'Tuesday-6': 'PROJ', 'Tuesday-7': 'PROJ', 'Wednesday-1': 'SQT', 'Wednesday-2': 'SQT', 'Wednesday-3': 'OE', 'Wednesday-4': 'OE', 'Wednesday-5': 'PROJ', 'Wednesday-6': 'PROJ', 'Wednesday-7': 'PROJ', 'Thursday-1': 'OE', 'Thursday-2': 'OE', 'Thursday-3': 'SQT', 'Thursday-4': 'SQT', 'Thursday-5': 'PROJ', 'Thursday-6': 'PROJ', 'Thursday-7': 'PROJ', 'Friday-1': 'SQT', 'Friday-2': 'SQT', 'Friday-3': 'OE', 'Friday-4': 'OE', 'Friday-5': 'PROJ', 'Friday-6': 'PROJ', 'Friday-7': 'PROJ' }
    },
    'III': {
        'A': { 'Monday-1': 'CD', 'Monday-2': 'CD', 'Monday-3': 'OE', 'Monday-4': 'OE', 'Monday-5': 'SPD', 'Monday-6': 'COUNS', 'Monday-7': 'LIB', 'Tuesday-1': 'Devops', 'Tuesday-2': 'ML', 'Tuesday-3': 'CT Viva', 'Tuesday-4': 'Devops', 'Tuesday-5': 'CD LAB', 'Tuesday-6': 'CD LAB', 'Tuesday-7': 'CD LAB', 'Wednesday-1': 'ML', 'Wednesday-2': 'ML', 'Wednesday-3': 'CD', 'Wednesday-4': 'Devops', 'Wednesday-5': 'PROJ', 'Wednesday-6': 'CT Viva', 'Wednesday-7': 'CT Viva', 'Thursday-1': 'ML', 'Thursday-2': 'CD', 'Thursday-3': 'OE', 'Thursday-4': 'OE', 'Thursday-5': 'ML LAB', 'Thursday-6': 'ML LAB', 'Thursday-7': 'ML LAB', 'Friday-1': 'Devops', 'Friday-2': 'Devops', 'Friday-3': 'ML', 'Friday-4': 'CD', 'Friday-5': 'PROJ', 'Friday-6': 'PROJ', 'Friday-7': 'CT Viva Test', 'Saturday-1': 'EVS', 'Saturday-2': 'PROJ', 'Saturday-3': 'PROJ', 'Saturday-4': 'PROJ', 'Saturday-5': 'PROJ', 'Saturday-6': 'PROJ', 'Saturday-7': 'PROJ' },
        'B': { 'Monday-1': 'ML', 'Monday-2': 'Devops', 'Monday-3': 'OE', 'Monday-4': 'OE', 'Monday-5': 'SPD', 'Monday-6': 'COUNS', 'Monday-7': 'LIB', 'Tuesday-1': 'CD', 'Tuesday-2': 'CD', 'Tuesday-3': 'Devops', 'Tuesday-4': 'ML', 'Tuesday-5': 'CD LAB', 'Tuesday-6': 'CD LAB', 'Tuesday-7': 'CD LAB', 'Wednesday-1': 'ML', 'Wednesday-2': 'ML', 'Wednesday-3': 'CD', 'Wednesday-4': 'CT Viva', 'Wednesday-5': 'ML LAB', 'Wednesday-6': 'ML LAB', 'Wednesday-7': 'ML LAB', 'Thursday-1': 'Devops', 'Thursday-2': 'ML', 'Thursday-3': 'OE', 'Thursday-4': 'OE', 'Thursday-5': 'PROJ', 'Thursday-6': 'CT Viva', 'Thursday-7': 'CT Viva', 'Friday-1': 'CD', 'Friday-2': 'Devops', 'Friday-3': 'CD', 'Friday-4': 'Devops', 'Friday-5': 'PROJ', 'Friday-6': 'PROJ', 'Friday-7': 'CT Viva Test', 'Saturday-1': 'EVS', 'Saturday-2': 'PROJ', 'Saturday-3': 'PROJ', 'Saturday-4': 'PROJ', 'Saturday-5': 'PROJ', 'Saturday-6': 'PROJ', 'Saturday-7': 'PROJ' },
        'C': { 'Monday-1': 'Devops', 'Monday-2': 'CD', 'Monday-3': 'OE', 'Monday-4': 'OE', 'Monday-5': 'SPD', 'Monday-6': 'COUNS', 'Monday-7': 'LIB', 'Tuesday-1': 'CD', 'Tuesday-2': 'ML', 'Tuesday-3': 'ML', 'Tuesday-4': 'Devops', 'Tuesday-5': 'CD LAB', 'Tuesday-6': 'CD LAB', 'Tuesday-7': 'CD LAB', 'Wednesday-1': 'Devops', 'Wednesday-2': 'Devops', 'Wednesday-3': 'ML', 'Wednesday-4': 'CD', 'Wednesday-5': 'ML LAB', 'Wednesday-6': 'ML LAB', 'Wednesday-7': 'ML LAB', 'Thursday-1': 'ML', 'Thursday-2': 'CD', 'Thursday-3': 'OE', 'Thursday-4': 'OE', 'Thursday-5': 'PROJ', 'Thursday-6': 'CT Viva', 'Thursday-7': 'CT Viva', 'Friday-1': 'ML', 'Friday-2': 'Devops', 'Friday-3': 'CT Viva', 'Friday-4': 'CD', 'Friday-5': 'PROJ', 'Friday-6': 'PROJ', 'Friday-7': 'CT Viva Test', 'Saturday-1': 'EVS', 'Saturday-2': 'PROJ', 'Saturday-3': 'PROJ', 'Saturday-4': 'PROJ', 'Saturday-5': 'PROJ', 'Saturday-6': 'PROJ', 'Saturday-7': 'PROJ' },
        'D': { 'Monday-1': 'ML', 'Monday-2': 'CD', 'Monday-3': 'OE', 'Monday-4': 'OE', 'Monday-5': 'SPD', 'Monday-6': 'COUNS', 'Monday-7': 'LIB', 'Tuesday-1': 'CD', 'Tuesday-2': 'ML', 'Tuesday-3': 'Devops', 'Tuesday-4': 'Devops', 'Tuesday-5': 'PROJ', 'Tuesday-6': 'CT Viva', 'Tuesday-7': 'CT Viva', 'Wednesday-1': 'Devops', 'Wednesday-2': 'CT Viva', 'Wednesday-3': 'CD', 'Wednesday-4': 'ML', 'Wednesday-5': 'CD LAB', 'Wednesday-6': 'CD LAB', 'Wednesday-7': 'CD LAB', 'Thursday-1': 'ML', 'Thursday-2': 'ML', 'Thursday-3': 'OE', 'Thursday-4': 'OE', 'Thursday-5': 'ML LAB', 'Thursday-6': 'ML LAB', 'Thursday-7': 'ML LAB', 'Friday-1': 'Devops', 'Friday-2': 'Devops', 'Friday-3': 'CD', 'Friday-4': 'CD', 'Friday-5': 'PROJ', 'Friday-6': 'PROJ', 'Friday-7': 'CT Viva Test' }
    },
    'II': {
        'A': { 'Monday-1': 'OS', 'Monday-2': 'CS LAB', 'Monday-3': 'CS LAB', 'Monday-4': 'CS LAB', 'Monday-5': 'SPD', 'Monday-6': 'COUNS', 'Monday-7': 'LIB', 'Tuesday-1': 'PST - I', 'Tuesday-2': 'PST - I', 'Tuesday-3': 'OS', 'Tuesday-4': 'DAA', 'Tuesday-5': 'PPF LAB', 'Tuesday-6': 'PPF LAB', 'Tuesday-7': 'PPF LAB', 'Wednesday-1': 'DBMS', 'Wednesday-2': 'FSD', 'Wednesday-3': 'PST - I', 'Wednesday-4': 'PST - I', 'Wednesday-5': 'DAA', 'Wednesday-6': 'FSD', 'Wednesday-7': 'DAA', 'Thursday-1': 'PPF', 'Thursday-2': 'DBMS LAB', 'Thursday-3': 'DBMS LAB', 'Thursday-4': 'DBMS LAB', 'Thursday-5': 'OS', 'Thursday-6': 'DBMS', 'Thursday-7': 'FSD', 'Friday-1': 'DAA', 'Friday-2': 'DBMS LAB', 'Friday-3': 'DBMS LAB', 'Friday-4': 'DBMS LAB', 'Friday-5': 'PPF', 'Friday-6': 'OS', 'Friday-7': 'DBMS', 'Saturday-1': 'FSD', 'Saturday-2': 'PPF', 'Saturday-3': 'DBMS', 'Saturday-4': 'DAA', 'Saturday-5': 'MP', 'Saturday-6': 'DMP', 'Saturday-7': 'DMP' },
        'B': { 'Monday-1': 'DBMS', 'Monday-2': 'DAA', 'Monday-3': 'OS', 'Monday-4': 'PPF', 'Monday-5': 'SPD', 'Monday-6': 'COUNS', 'Monday-7': 'LIB', 'Tuesday-1': 'DAA', 'Tuesday-2': 'FSD', 'Tuesday-3': 'PST - I', 'Tuesday-4': 'PST - I', 'Tuesday-5': 'DBMS', 'Tuesday-6': 'FSD', 'Tuesday-7': 'PPF', 'Wednesday-1': 'OS', 'Wednesday-2': 'DBMS LAB', 'Wednesday-3': 'DBMS LAB', 'Wednesday-4': 'DBMS LAB', 'Wednesday-5': 'PST - I', 'Wednesday-6': 'PST - I', 'Wednesday-7': 'PST - I', 'Thursday-1': 'FSD', 'Thursday-2': 'OS', 'Thursday-3': 'DBMS', 'Thursday-4': 'OS', 'Thursday-5': 'DBMS LAB', 'Thursday-6': 'DBMS LAB', 'Thursday-7': 'DBMS LAB', 'Friday-1': 'DAA', 'Friday-2': 'CS LAB', 'Friday-3': 'CS LAB', 'Friday-4': 'CS LAB', 'Friday-5': 'PPF LAB', 'Friday-6': 'PPF LAB', 'Friday-7': 'PPF LAB', 'Saturday-1': 'PPF', 'Saturday-2': 'FSD', 'Saturday-3': 'DAA', 'Saturday-4': 'DBMS', 'Saturday-5': 'MP', 'Saturday-6': 'DMP', 'Saturday-7': 'DMP' },
        'C': { 'Monday-1': 'DAA', 'Monday-2': 'PPF', 'Monday-3': 'OS', 'Monday-4': 'DBMS', 'Monday-5': 'SPD', 'Monday-6': 'COUNS', 'Monday-7': 'LIB', 'Tuesday-1': 'OS', 'Tuesday-2': 'DBMS LAB', 'Tuesday-3': 'DBMS LAB', 'Tuesday-4': 'DBMS LAB', 'Tuesday-5': 'PST - I', 'Tuesday-6': 'PST - I', 'Tuesday-7': 'DBMS', 'Wednesday-1': 'PST - I', 'Wednesday-2': 'PST - I', 'Wednesday-3': 'DAA', 'Wednesday-4': 'FSD', 'Wednesday-5': 'PPF LAB', 'Wednesday-6': 'PPF LAB', 'Wednesday-7': 'PPF LAB', 'Thursday-1': 'FSD', 'Thursday-2': 'DBMS LAB', 'Thursday-3': 'DBMS LAB', 'Thursday-4': 'DBMS LAB', 'Thursday-5': 'OS', 'Thursday-6': 'DBMS', 'Thursday-7': 'DAA', 'Friday-1': 'OS', 'Friday-2': 'CS LAB', 'Friday-3': 'CS LAB', 'Friday-4': 'CS LAB', 'Friday-5': 'DAA', 'Friday-6': 'FSD', 'Friday-7': 'PPF', 'Saturday-1': 'PPF', 'Saturday-2': 'DAA', 'Saturday-3': 'DBMS', 'Saturday-4': 'FSD', 'Saturday-5': 'MP', 'Saturday-6': 'DMP', 'Saturday-7': 'DMP' },
        'D': { 'Monday-1': 'FSD', 'Monday-2': 'DBMS LAB', 'Monday-3': 'DBMS LAB', 'Monday-4': 'DBMS LAB', 'Monday-5': 'SPD', 'Monday-6': 'COUNS', 'Monday-7': 'LIB', 'Tuesday-1': 'PST - I', 'Tuesday-2': 'PST - I', 'Tuesday-3': 'OS', 'Tuesday-4': 'DBMS', 'Tuesday-5': 'DAA', 'Tuesday-6': 'OS', 'Tuesday-7': 'PPF', 'Wednesday-1': 'DAA', 'Wednesday-2': 'OS', 'Wednesday-3': 'PST - I', 'Wednesday-4': 'PST - I', 'Wednesday-5': 'DBMS', 'Wednesday-6': 'DAA', 'Wednesday-7': 'FSD', 'Thursday-1': 'PPF', 'Thursday-2': 'FSD', 'Thursday-3': 'DAA', 'Thursday-4': 'OS', 'Thursday-5': 'CS LAB', 'Thursday-6': 'CS LAB', 'Thursday-7': 'CS LAB', 'Friday-1': 'DBMS', 'Friday-2': 'PPF LAB', 'Friday-3': 'PPF LAB', 'Friday-4': 'PPF LAB', 'Friday-5': 'DBMS LAB', 'Friday-6': 'DBMS LAB', 'Friday-7': 'DBMS LAB', 'Saturday-1': 'PPF', 'Saturday-2': 'DAA', 'Saturday-3': 'FSD', 'Saturday-4': 'DBMS', 'Saturday-5': 'MP', 'Saturday-6': 'DMP', 'Saturday-7': 'DMP' },
        'E': { 'Monday-1': 'FSD', 'Monday-2': 'DBMS LAB', 'Monday-3': 'DBMS LAB', 'Monday-4': 'DBMS LAB', 'Monday-5': 'SPD', 'Monday-6': 'COUNS', 'Monday-7': 'LIB', 'Tuesday-1': 'DAA', 'Tuesday-2': 'PPF', 'Tuesday-3': 'PST - I', 'Tuesday-4': 'PST - I', 'Tuesday-5': 'PPF', 'Tuesday-6': 'DBMS', 'Tuesday-7': 'DAA', 'Wednesday-1': 'OS', 'Wednesday-2': 'PPF LAB', 'Wednesday-3': 'PPF LAB', 'Wednesday-4': 'PPF LAB', 'Wednesday-5': 'PST - I', 'Wednesday-6': 'PST - I', 'Wednesday-7': 'OS', 'Thursday-1': 'DBMS', 'Thursday-2': 'CS LAB', 'Thursday-3': 'CS LAB', 'Thursday-4': 'CS LAB', 'Thursday-5': 'OS', 'Thursday-6': 'FSD', 'Thursday-7': 'DAA', 'Friday-1': 'OS', 'Friday-2': 'DAA', 'Friday-3': 'FSD', 'Friday-4': 'DBMS', 'Friday-5': 'DBMS LAB', 'Friday-6': 'DBMS LAB', 'Friday-7': 'DBMS LAB', 'Saturday-1': 'FSD', 'Saturday-2': 'DBMS', 'Saturday-3': 'PPF', 'Saturday-4': 'DAA', 'Saturday-5': 'MP', 'Saturday-6': 'DMP', 'Saturday-7': 'DMP' },
        'F': { 'Monday-1': 'OS', 'Monday-2': 'CS LAB', 'Monday-3': 'CS LAB', 'Monday-4': 'CS LAB', 'Monday-5': 'SPD', 'Monday-6': 'COUNS', 'Monday-7': 'LIB', 'Tuesday-1': 'PST - I', 'Tuesday-2': 'PST - I', 'Tuesday-3': 'OS', 'Tuesday-4': 'DAA', 'Tuesday-5': 'PPF LAB', 'Tuesday-6': 'PPF LAB', 'Tuesday-7': 'PPF LAB', 'Wednesday-1': 'DBMS', 'Wednesday-2': 'FSD', 'Wednesday-3': 'PST - I', 'Wednesday-4': 'PST - I', 'Wednesday-5': 'DAA', 'Wednesday-6': 'FSD', 'Wednesday-7': 'DAA', 'Thursday-1': 'PPF', 'Thursday-2': 'DBMS LAB', 'Thursday-3': 'DBMS LAB', 'Thursday-4': 'DBMS LAB', 'Thursday-5': 'OS', 'Thursday-6': 'DBMS', 'Thursday-7': 'FSD', 'Friday-1': 'DAA', 'Friday-2': 'DBMS LAB', 'Friday-3': 'DBMS LAB', 'Friday-4': 'DBMS LAB', 'Friday-5': 'PPF', 'Friday-6': 'OS', 'Friday-7': 'DBMS', 'Saturday-1': 'FSD', 'Saturday-2': 'PPF', 'Saturday-3': 'DBMS', 'Saturday-4': 'DAA', 'Saturday-5': 'MP', 'Saturday-6': 'DMP', 'Saturday-7': 'DMP' }
    }
};

// ============================================================================
// MIGRATION LOGIC
// ============================================================================

async function migrateAll() {
    console.log('Starting Master Migration...');
    const client = await pool.connect();

    try {
        await client.query('BEGIN');

        // 1. Seed Students
        console.log('Seeding Students...');
        for (const [classKey, rawData] of Object.entries(STUDENTS_DATA)) {
            const [year, section] = classKey.split('-');
            const lines = rawData.trim().split('\n');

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

                await client.query(`
                    INSERT INTO students(student_id, first_name, last_name, department, year, section, email)
                    VALUES($1, $2, $3, $4, $5, $6, $7)
                    ON CONFLICT (student_id) DO UPDATE 
                    SET year = EXCLUDED.year, section = EXCLUDED.section
                `, [roll, firstName, lastName, 'CSE', year, section, roll + '@student.edu']);
            }
            console.log(`✓ Seeded ${lines.length} students for ${classKey}`);
        }

        // 2. Seed Timetables (into class_timetables table)
        console.log('\nSeeding Timetables...');
        for (const [year, sections] of Object.entries(TIMETABLES)) {
            for (const [section, schedule] of Object.entries(sections)) {
                for (const [key, courseName] of Object.entries(schedule)) {
                    const [day, periodStr] = key.split('-');
                    const period = parseInt(periodStr);

                    await client.query(`
                        INSERT INTO class_timetables (academic_year, department, section, day, period, course_name)
                        VALUES ($1, $2, $3, $4, $5, $6)
                        ON CONFLICT (academic_year, department, section, day, period) 
                        DO UPDATE SET course_name = EXCLUDED.course_name
                    `, [year, 'CSE', section, day, period, courseName]);
                }
            }
        }
        console.log('✓ Seeding complete for all years/sections.');

        // 3. Populate student_weekly_schedule from class_timetables
        console.log('\nPopulating Student Weekly Schedules...');
        await client.query(`
            INSERT INTO student_weekly_schedule (student_id, day, period, course_id, course_name)
            SELECT s.student_id, ct.day, ct.period, ct.course_name, ct.course_name
            FROM students s
            JOIN class_timetables ct ON s.year = ct.academic_year AND s.section = ct.section
            ON CONFLICT (student_id, day, period) DO UPDATE SET course_name = EXCLUDED.course_name
        `);
        console.log('✓ Student weekly schedules synced.');

        await client.query('COMMIT');
        console.log('\n========================================');
        console.log('MIGRATION COMPLETED SUCCESSFULLY');
        console.log('========================================');

    } catch (err) {
        await client.query('ROLLBACK');
        console.error('MIGRATION FAILED:', err);
    } finally {
        client.release();
        await pool.end();
    }
}

migrateAll();
