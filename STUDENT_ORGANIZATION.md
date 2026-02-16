# STUDENT ORGANIZATION STRUCTURE - CSE DEPARTMENT

## Database Summary
**Total Students:** 916  
**Department:** Computer Science & Engineering (CSE)  
**Years:** I, II, III, IV  
**Sections per Year:** A, B, C, D, E, F (varies by year)

---

## Complete Organization Breakdown

### YEAR I - CSE
**Total: 12 students**

| Section | Students | Roll Number Range    | Batch |
|---------|----------|---------------------|-------|
| A       | 12       | 25MSR001-25MSR012  | 2025  |

**Courses:** Entry-level courses (to be configured)

---

### YEAR II - CSE
**Total: 384 students**

| Section | Students | Roll Number Range    | Batch |
|---------|----------|---------------------|-------|
| A       | 71       | 24CSL359-2CSR018   | 2024  |
| B       | 63       | 24CSL363-24CSR119  | 2024  |
| C       | 121      | 24CSL367-24CSR358  | 2024  |
| D       | 33       | 24CSR180-24CSR212  | 2024  |
| E       | 63       | 24CSL364-24CSR298  | 2024  |
| F       | 33       | 24CSR299-24CSR332  | 2024  |

**Courses (14 subjects):**
- CS301: DBMS (4 credits)
- CS303: OS (3 credits)
- CS304: FSD (3 credits)
- CS305: DAA (4 credits)
- CS306: DBMS LAB (2 credits)
- CS308: PPF (2 credits)
- CS309: PPF LAB (1 credit)
- CS310: PST - I (1 credit)
- CS311: MP (3 credits)
- CS312: DMP (3 credits)
- CS313: CS LAB (2 credits)
- CS314: SPD (1 credit)
- CS315: COUNS (0 credits)
- CS316: LIB (0 credits)

---

### YEAR III - CSE
**Total: 266 students**

| Section | Students | Roll Number Range    | Batch      |
|---------|----------|---------------------|------------|
| A       | 66       | 23CSL251-23CSR062  | 2023       |
| B       | 67       | 22CSR163-23CSR125  | 2022, 2023 |
| C       | 99       | 23CSL261-23CSR250  | 2023       |
| D       | 34       | 23CSR188-23CSR221  | 2023       |

**Courses (10 subjects):**
- CS501: CD (4 credits)
- CS502: Devops (3 credits)
- CS503: ML (4 credits)
- CS504: OE (3 credits)
- CS505: CT Viva (1 credit)
- CS506: CD LAB (2 credits)
- CS507: ML LAB (2 credits)
- CS508: PROJ (4 credits)
- CS509: EVS (0 credits)
- CS510: CT Viva Test (1 credit)

---

### YEAR IV - CSE
**Total: 254 students**

| Section | Students | Roll Number Range    | Batch |
|---------|----------|---------------------|-------|
| A       | 66       | 22CSL245-22CSR117  | 2022  |
| B       | 62       | 22CSL250-22CSR133  | 2022  |
| C       | 93       | 22CSL255-22CSR244  | 2022  |
| D       | 33       | 22CSR183-22CSR216  | 2022  |

**Courses (3 subjects):**
- CS701: SQT (3 credits)
- CS702: CN (4 credits)
- CS703: AI (4 credits)

---

## Database Optimization

### Indexes Created
✅ `idx_students_year_section` - Fast queries by year and section  
✅ `idx_students_dept_year_section` - Fast queries by department, year, and section  
✅ `idx_students_section` - Fast queries by section  

### Database Views
✅ `vw_class_organization` - Pre-aggregated class statistics and student lists

---

## API Endpoints for Organization

### 1. Get All Classes
```
GET /api/classes
```
**Response:**
```json
{
  "success": true,
  "classes": [
    { "year": "II", "department": "CSE", "section": "E", "studentCount": 63 }
  ]
}
```

### 2. Get Students in a Specific Class
```
GET /api/classes/:year/:section/students?department=CSE
```
**Example:** `/api/classes/II/E/students`

**Response:**
```json
{
  "success": true,
  "students": [
    {
      "rollNo": "24CSL364",
      "name": "DHANUPRAVEEN G",
      "year": "II",
      "department": "CSE",
      "section": "E",
      "email": "24CSL364@student.edu"
    }
  ],
  "count": 63,
  "class": { "year": "II", "department": "CSE", "section": "E" }
}
```

### 3. Get Class List with Attendance (Faculty)
```
GET /api/faculty/class-data?year=II&department=CSE&section=E&courseId=CS301
```

---

## Data Quality

✅ **No duplicate student IDs**  
✅ **No missing year, department, or section data**  
✅ **All students have names assigned**  
✅ **Proper batch year identification from roll numbers**

---

## Usage Examples

### Get all Year II CSE Section E students:
```javascript
const response = await fetch('http://localhost:3001/api/classes/II/E/students');
const data = await response.json();
console.log(data.students); // Array of 63 students
```

### Get all class sections:
```javascript
const response = await fetch('http://localhost:3001/api/classes');
const data = await response.json();
console.log(data.classes); // Array of 15 sections
```

### Faculty - Get class list for attendance:
```javascript
const params = new URLSearchParams({
  year: 'II',
  department: 'CSE',
  section: 'E',
  courseId: 'CS301'
});
const response = await fetch(`http://localhost:3001/api/faculty/class-data?${params}`);
const data = await response.json();
console.log(data.students); // Students with attendance data
```

---

## Summary

✅ **916 students** properly organized across **15 class sections**  
✅ **4 years** (I, II, III, IV) with proper separation  
✅ **Database indexes** for optimized query performance  
✅ **New API endpoints** for easy class-wise data retrieval  
✅ **Year-specific courses** seeded and ready for enrollment  
✅ **Faculty dashboard** can fetch complete class lists by section  
✅ **Student dashboard** shows personalized timetables by section  

**Status: Production Ready ✅**

---

*Generated on: February 16, 2026*  
*Database: Supabase PostgreSQL*  
*System: Attendance Management System*
