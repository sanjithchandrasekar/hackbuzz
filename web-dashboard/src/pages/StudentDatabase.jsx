
import React, { useState, useEffect } from 'react';
import API_BASE from '../config/api';

const StudentDatabase = () => {
    const [students, setStudents] = useState([]);
    const [loading, setLoading] = useState(true);
    const [search, setSearch] = useState('');
    const [yearFilter, setYearFilter] = useState('ALL');
    const [deptFilter, setDeptFilter] = useState('ALL');
    const [secFilter, setSecFilter] = useState('ALL');
    const [error, setError] = useState(null);
    const [currentPage, setCurrentPage] = useState(1);
    const rowsPerPage = 50;

    useEffect(() => {
        fetchStudents();
    }, []);

    const fetchStudents = async () => {
        try {
            const res = await fetch(`${API_BASE}/admin/all-students`);
            if (!res.ok) throw new Error(`HTTP error! status: ${res.status}`);
            const result = await res.json();
            console.log("Database Fetch Result:", result);
            if (result.success && Array.isArray(result.students)) {
                setStudents(result.students);
            } else {
                setError(result.error || "Failed to fetch student list");
            }
        } catch (e) {
            console.error('Error fetching students:', e);
        } finally {
            setLoading(false);
        }
    };

    const filtered = React.useMemo(() => {
        if (!Array.isArray(students)) return [];
        return students.filter(s => {
            if (!s) return false;
            const rollNo = (s.student_id || '').toLowerCase();
            const fullName = `${s.first_name || ''} ${s.last_name || ''}`.toLowerCase();
            const searchLower = search.toLowerCase();

            const matchesSearch = rollNo.includes(searchLower) || fullName.includes(searchLower);
            const matchesYear = yearFilter === 'ALL' || s.year === yearFilter;
            const matchesDept = deptFilter === 'ALL' || s.department === deptFilter;
            const matchesSec = secFilter === 'ALL' || s.section === secFilter;
            return matchesSearch && matchesYear && matchesDept && matchesSec;
        });
    }, [students, search, yearFilter, deptFilter, secFilter]);

    // Reset to page 1 when filters change
    useEffect(() => {
        setCurrentPage(1);
    }, [search, yearFilter, deptFilter, secFilter]);

    const paginatedStudents = React.useMemo(() => {
        const startIndex = (currentPage - 1) * rowsPerPage;
        return filtered.slice(startIndex, startIndex + rowsPerPage);
    }, [filtered, currentPage]);

    const totalPages = Math.ceil(filtered.length / rowsPerPage);

    const uniqueYears = React.useMemo(() => [...new Set((students || []).map(s => s?.year).filter(Boolean))].sort(), [students]);
    const uniqueDepts = React.useMemo(() => [...new Set((students || []).map(s => s?.department).filter(Boolean))].sort(), [students]);
    const uniqueSecs = React.useMemo(() => [...new Set((students || []).map(s => s?.section).filter(Boolean))].sort(), [students]);

    return (
        <div style={{ padding: '20px', color: '#fff', maxWidth: '1200px', margin: '0 auto' }}>
            <h2 style={{ marginBottom: '20px', textAlign: 'center', color: '#4facfe' }}>
                Full Student Database
            </h2>

            {/* Error Message */}
            {error && (
                <div style={{
                    padding: '15px',
                    background: 'rgba(255, 0, 0, 0.1)',
                    border: '1px solid rgba(255, 0, 0, 0.3)',
                    color: '#ff4d4d',
                    borderRadius: '10px',
                    marginBottom: '20px',
                    textAlign: 'center'
                }}>
                    Error: {error}
                </div>
            )}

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
                        ) : paginatedStudents.length === 0 ? (
                            <tr><td colSpan="6" style={{ padding: '20px', textAlign: 'center' }}>No students found.</td></tr>
                        ) : (
                            paginatedStudents.map((s, idx) => (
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

            {/* Pagination Controls */}
            {totalPages > 1 && (
                <div style={{ display: 'flex', justifyContent: 'center', gap: '10px', marginTop: '20px' }}>
                    <button
                        disabled={currentPage === 1}
                        onClick={() => setCurrentPage(p => p - 1)}
                        style={pageBtnStyle}
                    >Previous</button>
                    <span style={{ alignSelf: 'center', color: '#888' }}>
                        Page {currentPage} of {totalPages}
                    </span>
                    <button
                        disabled={currentPage === totalPages}
                        onClick={() => setCurrentPage(p => p + 1)}
                        style={pageBtnStyle}
                    >Next</button>
                </div>
            )}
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

const pageBtnStyle = {
    padding: '8px 16px',
    background: '#333',
    color: 'white',
    border: '1px solid #444',
    borderRadius: '5px',
    cursor: 'pointer'
};

export default StudentDatabase;
