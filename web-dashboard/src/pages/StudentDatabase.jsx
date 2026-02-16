
import React, { useState, useEffect } from 'react';
import API_BASE from '../config/api';

const StudentDatabase = () => {
    const [students, setStudents] = useState([]);
    const [loading, setLoading] = useState(true);
    const [search, setSearch] = useState('');
    const [yearFilter, setYearFilter] = useState('ALL');
    const [deptFilter, setDeptFilter] = useState('ALL');
    const [secFilter, setSecFilter] = useState('ALL');

    useEffect(() => {
        fetchStudents();
    }, []);

    const fetchStudents = async () => {
        try {
            
            const res = await fetch(`${API_BASE}/admin/all-students`);
            const result = await res.json();
            if (result.success) {
                setStudents(result.students);
            }
        } catch (e) {
            console.error('Error fetching students:', e);
        } finally {
            setLoading(false);
        }
    };

    const getFilteredStudents = () => {
        return students.filter(s => {
            const matchesSearch = s.student_id.toLowerCase().includes(search.toLowerCase()) ||
                ((s.first_name + ' ' + s.last_name).toLowerCase().includes(search.toLowerCase()));
            const matchesYear = yearFilter === 'ALL' || s.year === yearFilter;
            const matchesDept = deptFilter === 'ALL' || s.department === deptFilter;
            const matchesSec = secFilter === 'ALL' || s.section === secFilter;
            return matchesSearch && matchesYear && matchesDept && matchesSec;
        });
    };

    const uniqueYears = [...new Set(students.map(s => s.year))].sort();
    const uniqueDepts = [...new Set(students.map(s => s.department))].sort();
    const uniqueSecs = [...new Set(students.map(s => s.section))].sort();

    const filtered = getFilteredStudents();

    return (
        <div style={{ padding: '20px', color: '#fff', maxWidth: '1200px', margin: '0 auto' }}>
            <h2 style={{ marginBottom: '20px', textAlign: 'center', color: '#4facfe' }}>
                Full Student Database
            </h2>

            {/* Controls */}
            <div style={{
                display: 'flex', gap: '10px', flexWrap: 'wrap', marginBottom: '20px',
                background: 'rgba(255,255,255,0.05)', padding: '15px', borderRadius: '10px'
            }}>
                <input
                    type="text"
                    placeholder="Search Name or Roll No..."
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    style={{ flex: 2, padding: '10px', borderRadius: '5px', background: '#333', color: 'white', border: '1px solid #444' }}
                />
                <select onChange={(e) => setYearFilter(e.target.value)} value={yearFilter} style={selectStyle}>
                    <option value="ALL">All Years</option>
                    {uniqueYears.map(y => <option key={y} value={y}>{y}</option>)}
                </select>
                <select onChange={(e) => setDeptFilter(e.target.value)} value={deptFilter} style={selectStyle}>
                    <option value="ALL">All Departments</option>
                    {uniqueDepts.map(d => <option key={d} value={d}>{d}</option>)}
                </select>
                <select onChange={(e) => setSecFilter(e.target.value)} value={secFilter} style={selectStyle}>
                    <option value="ALL">All Sections</option>
                    {uniqueSecs.map(s => <option key={s} value={s}>{s}</option>)}
                </select>
                <div style={{ alignSelf: 'center', marginLeft: 'auto', fontWeight: 'bold' }}>
                    Total: {filtered.length}
                </div>
            </div>

            {/* Table */}
            <div style={{ overflowX: 'auto', borderRadius: '10px', border: '1px solid #333' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left' }}>
                    <thead style={{ background: '#1a1a1a' }}>
                        <tr>
                            <th style={thStyle}>Roll No</th>
                            <th style={thStyle}>Name</th>
                            <th style={thStyle}>Year</th>
                            <th style={thStyle}>Dept</th>
                            <th style={thStyle}>Section</th>
                            <th style={thStyle}>Email</th>
                        </tr>
                    </thead>
                    <tbody>
                        {loading ? (
                            <tr><td colSpan="6" style={{ padding: '20px', textAlign: 'center' }}>Loading...</td></tr>
                        ) : filtered.length === 0 ? (
                            <tr><td colSpan="6" style={{ padding: '20px', textAlign: 'center' }}>No students found.</td></tr>
                        ) : (
                            filtered.map((s, idx) => (
                                <tr key={s.student_id} style={{ background: idx % 2 === 0 ? 'rgba(255,255,255,0.02)' : 'transparent' }}>
                                    <td style={tdStyle}>{s.student_id}</td>
                                    <td style={tdStyle}>{s.first_name} {s.last_name}</td>
                                    <td style={tdStyle}>{s.year}</td>
                                    <td style={tdStyle}>{s.department}</td>
                                    <td style={tdStyle}>{s.section}</td>
                                    <td style={tdStyle}>{s.email}</td>
                                </tr>
                            ))
                        )}
                    </tbody>
                </table>
            </div>
        </div>
    );
};

const selectStyle = {
    flex: 1, padding: '10px', borderRadius: '5px', background: '#333', color: 'white', border: '1px solid #444', minWidth: '120px'
};

const thStyle = {
    padding: '12px 15px', color: '#aaa', fontSize: '0.9rem', borderBottom: '1px solid #333'
};

const tdStyle = {
    padding: '12px 15px', borderBottom: '1px solid #222', fontSize: '0.95rem'
};

export default StudentDatabase;
