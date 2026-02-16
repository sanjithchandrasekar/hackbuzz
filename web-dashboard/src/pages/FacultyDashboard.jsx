const getShortName = (name) => {
    const n = name ? name.toUpperCase() : '';
    if (n.includes('LAB')) {
        if (n.includes('DATA') || n.includes('DATABASE') || n.includes('DBMS')) return 'DBMS LAB';
        if (n.includes('FULL') || n.includes('FSD')) return 'FSD LAB';
        if (n.includes('PERS') || n.includes('PPF')) return 'PPF LAB';
        if (n.includes('COMPUTER') || n.includes('CS') || n.includes('CASE')) return 'CS LAB';
        return name;
    }

    // Specific subjects first
    if (n.includes('DIGITAL') || n.includes('MINING') || n.includes('DMP')) return 'DMP';
    if (n.includes('FULL') || n.includes('FSD')) return 'FSD';

    // Broad checks
    if (n.includes('DATA') || n.includes('DATABASE') || n.includes('DBMS')) return 'DBMS';

    if (n.includes('ALGO') || n.includes('DESIGN') || n.includes('DAA')) return 'DAA';
    if (n.includes('OPERATING') || n.includes('OS')) return 'OS';
    if (n.includes('PERS') || n.includes('PPF')) return 'PPF';
    // PST vs SPD
    if (n.includes('TRAINING') || n.includes('PST')) return 'PST - I';
    if (n.includes('DEVELOPMENT') || n.includes('SPD')) return 'SPD';
    // MP vs DMP
    if (n.includes('DIGITAL') || n.includes('MINING') || n.includes('DMP')) return 'DMP';
    if (n.includes('MICRO') || n.includes('MP')) return 'MP';
    if (n.includes('COUNS')) return 'COUNS';
    if (n.includes('LIB')) return 'LIB';
    // Year IV
    if (n.includes('SQT') || n.includes('QUALITY')) return 'SQT';
    if (n.includes('OE')) return 'OE';
    if (n.includes('PROJ')) return 'PROJ';

    return name;
};

import React, { useState, useEffect } from 'react';
import './FacultyDashboard.css';
import API_BASE from '../config/api';

const FacultyDashboard = ({ faculty, onLogout }) => {
    const [period, setPeriod] = useState('');
    const [year, setYear] = useState('');
    const [dept, setDept] = useState('');
    const [section, setSection] = useState('');
    const [subject, setSubject] = useState('');
    const [courses, setCourses] = useState([]);
    const [allCourses, setAllCourses] = useState([]);
    const [students, setStudents] = useState([]);
    const [loading, setLoading] = useState(false);
    const [fetched, setFetched] = useState(false);
    const [error, setError] = useState('');

    // OTP State
    const [otp, setOtp] = useState(null);
    const [otpTimer, setOtpTimer] = useState(0);
    const [otpExpiry, setOtpExpiry] = useState(null);

    // Fetch courses on mount
    useEffect(() => {
        
        fetch(`${API_BASE}/courses`)
            .then(res => res.json())
            .then(data => {
                if (data.success) {
                    // Fallback for missing DB courses
                    const MISSING_COURSES = [
                        { course_id: 'CS304', course_name: 'Full Stack Development' },
                        { course_id: 'CS305', course_name: 'Design and Analysis of Algorithms' },
                        { course_id: 'CS306', course_name: 'Database Management Systems Laboratory' },
                        { course_id: 'CS307', course_name: 'Full Stack Development Laboratory' },
                        { course_id: 'CS308', course_name: 'Personal & Professional Factor' },
                        { course_id: 'CS309', course_name: 'Personal & Professional Factor Laboratory' },
                        { course_id: 'CS310', course_name: 'Personality Skills Training I' },
                        { course_id: 'CS311', course_name: 'Microprocessors' },
                        { course_id: 'CS312', course_name: 'Data Mining and Warehousing' },
                        { course_id: 'CS313', course_name: 'Computer Science Laboratory' },
                        { course_id: 'CS314', course_name: 'Skill and Personality Development' },
                        { course_id: 'CS315', course_name: 'Counseling' },
                        { course_id: 'CS316', course_name: 'Library' },
                        // Year III
                        { course_id: 'CS501', course_name: 'CD' },
                        { course_id: 'CS502', course_name: 'Devops' },
                        { course_id: 'CS503', course_name: 'ML' },
                        { course_id: 'CS504', course_name: 'OE' },
                        { course_id: 'CS505', course_name: 'CT Viva' },
                        { course_id: 'CS506', course_name: 'CD LAB' },
                        { course_id: 'CS507', course_name: 'ML LAB' },
                        { course_id: 'CS508', course_name: 'PROJ' },
                        { course_id: 'CS509', course_name: 'EVS' },
                        { course_id: 'CS510', course_name: 'CT Viva Test' },
                        // Year IV
                        { course_id: 'CS701', course_name: 'SQT' }
                    ];

                    MISSING_COURSES.forEach(mc => {
                        if (!data.courses.find(c => c.course_id === mc.course_id)) {
                            data.courses.push(mc);
                        }
                    });

                    const mapped = data.courses.map(c => ({
                        ...c,
                        course_name: getShortName(c.course_name)
                    }));

                    setAllCourses(mapped);

                    // Deduplicate by course_name
                    const seen = new Set();
                    const uniqueCourses = mapped.filter(c => {
                        const name = c.course_name;
                        if (seen.has(name)) return false;
                        seen.add(name);
                        return true;
                    });

                    setCourses(uniqueCourses.sort((a, b) => a.course_name.localeCompare(b.course_name)));
                }
            })
            .catch(err => console.error(err));
    }, []);

    // OTP Countdown Timer (Synced with Server + Fallback)
    useEffect(() => {
        if (!otp) return;

        // 1. Precise Server Sync (Preferred)
        if (otpExpiry) {
            const updateTimer = () => {
                const now = Date.now();
                const remaining = Math.max(0, Math.ceil((otpExpiry - now) / 1000));
                setOtpTimer(remaining);

                if (remaining <= 0) {
                    setOtp(null);
                    setOtpExpiry(null);
                }
            };

            updateTimer();
            const interval = setInterval(updateTimer, 100);
            return () => clearInterval(interval);
        }

        // 2. Client-side Fallback (If backend not restarted)
        else if (otpTimer > 0) {
            const interval = setInterval(() => {
                setOtpTimer((prev) => {
                    if (prev <= 1) {
                        setOtp(null);
                        return 0;
                    }
                    return prev - 1;
                });
            }, 1000);
            return () => clearInterval(interval);
        }
    }, [otp, otpExpiry, otpTimer]);

    // Fetch subjects dynamically based on Year/Dept/Section
    useEffect(() => {
        const timer = setTimeout(async () => {
            if (year && dept && section) {
                try {
                    const q = new URLSearchParams({ year, department: dept, section });
                    
                    const res = await fetch(`${API_BASE}/faculty/subjects?${q}`);
                    const data = await res.json();

                    if (data.success) {
                        if (data.subjects.length > 0) {
                            const allowedNames = new Set(data.subjects);

                            // Filter matched courses
                            const matched = allCourses.filter(c => allowedNames.has(c.course_name));

                            // Deduplicate
                            const seen = new Set();
                            const unique = matched.filter(c => {
                                if (seen.has(c.course_name)) return false;
                                seen.add(c.course_name);
                                return true;
                            });

                            setCourses(unique.sort((a, b) => a.course_name.localeCompare(b.course_name)));

                            // Auto-clear subject if invalid
                            if (subject) {
                                const current = allCourses.find(c => c.course_id === subject);
                                if (current && !allowedNames.has(current.course_name)) {
                                    setSubject('');
                                }
                            }
                        } else {
                            setCourses([]); // No subjects found for this class
                            setSubject('');
                        }
                    }
                } catch (e) {
                    console.error("Error fetching class subjects:", e);
                }
            } else {
                // Reset to all courses if filters are cleared
                const seen = new Set();
                const unique = allCourses.filter(c => {
                    if (seen.has(c.course_name)) return false;
                    seen.add(c.course_name);
                    return true;
                });
                setCourses(unique.sort((a, b) => a.course_name.localeCompare(b.course_name)));
            }
        }, 500);

        return () => clearTimeout(timer);
    }, [year, dept, section, allCourses]);

    const handleGenerateOtp = async () => {
        if (!subject) { alert('Please select a Subject first.'); return; }

        try {
            
            const res = await fetch(`${API_BASE}/faculty/generate-otp`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    courseId: subject,
                    year: year,
                    department: dept,
                    section: section
                })
            });
            const data = await res.json();
            if (data.success) {
                setOtp(data.otp);
                setOtpTimer(data.duration);
                setOtpExpiry(data.expiry); // Save absolute expiry
                handleFetch(); // Auto-refresh the student list to show incremented sessions
            } else {
                alert(data.error);
            }
        } catch (e) { alert('Connection Error to Generate OTP'); }
    };

    const handleFetch = async () => {
        setLoading(true);
        setFetched(false);
        setError('');
        setStudents([]);

        try {
            // Find ALL matching course IDs for the selected subject (Short Name)
            let targetIds = [];
            if (subject) {
                const selectedCourse = allCourses.find(c => c.course_id === subject);
                if (selectedCourse) {
                    const shortName = selectedCourse.course_name;
                    targetIds = allCourses.filter(c => c.course_name === shortName).map(c => c.course_id);
                } else {
                    targetIds = [subject];
                }
            } else {
                targetIds = [null];
            }

            const fetchPromises = targetIds.map(id => {
                const p = { year, department: dept, section };
                if (id) p.courseId = id;
                const q = new URLSearchParams(p);
                
                return fetch(`${API_BASE}/faculty/class-data?${q}`).then(r => r.json());
            });

            const results = await Promise.all(fetchPromises);
            let mergedMap = {};
            let success = false;

            results.forEach(data => {
                if (data.success) {
                    success = true;
                    (data.students || []).forEach(s => {
                        if (!mergedMap[s.rollNo]) {
                            mergedMap[s.rollNo] = {
                                ...s,
                                attended: 0,
                                total: 0,
                                percentage: null
                            };
                        }
                        if (s.total !== undefined && s.total !== null) {
                            mergedMap[s.rollNo].total += Number(s.total) || 0;
                            mergedMap[s.rollNo].attended += Number(s.attended) || 0;
                        }
                    });
                } else {
                    setError(data.error);
                }
            });

            if (success) {
                const finalStudents = Object.values(mergedMap).map(s => {
                    const total = Number(s.total) || 0;
                    const attended = Number(s.attended) || 0;
                    if (total > 0) {
                        const pct = ((attended / total) * 100).toFixed(2);
                        return { ...s, total, attended, percentage: pct };
                    } else {
                        return { ...s, total, attended, percentage: subject ? '0.00' : null };
                    }
                });
                setStudents(finalStudents.sort((a, b) => a.rollNo.localeCompare(b.rollNo)));
                setFetched(true);
            }
        } catch (e) {
            console.error(e);
            setError('Failed to fetch data');
        } finally {
            setLoading(false);
        }
    };

    const getRiskClass = (p) => {
        if (p === null || p === undefined) return '';
        const val = parseFloat(p);
        if (isNaN(val)) return '';
        if (val < 50) return 'risk-critical';
        if (val < 75) return 'risk-warning';
        return 'risk-good';
    };

    const handleDownload = (type) => {
        if (!year || !dept || !section) {
            alert('Please enter Year, Department, and Section first.');
            return;
        }
        if (type === 'hourly' && !subject) {
            alert('Please select a Subject for Hourly Report.');
            return;
        }

        const params = {
            year,
            department: dept,
            section,
            type,
            courseId: subject || ''
        };

        const q = new URLSearchParams(params).toString();
        
        window.open(`${API_BASE}/faculty/download-report?${q}`, '_blank');
    };

    return (
        <div className="faculty-dashboard">
            <header className="fd-header">
                <div>
                    <h1 style={{ color: 'white', fontSize: 24, margin: 0 }}>👨‍🏫 Faculty Dashboard</h1>
                    <p style={{ color: '#94a3b8', margin: 0 }}>Welcome, {faculty.name}</p>
                </div>
                <button onClick={onLogout} className="logout-btn">Logout</button>
            </header>

            {/* OTP Section */}
            <div className="otp-section-container" style={{ textAlign: 'center', marginBottom: 30 }}>
                {!otp ? (
                    <button
                        onClick={handleGenerateOtp}
                        style={{
                            background: subject ? 'linear-gradient(45deg, #ec4899, #8b5cf6)' : '#334155',
                            padding: '16px 32px',
                            borderRadius: '50px',
                            border: 'none',
                            color: 'white',
                            fontSize: '16px',
                            fontWeight: 'bold',
                            cursor: subject ? 'pointer' : 'not-allowed',
                            boxShadow: subject ? '0 4px 15px rgba(236, 72, 153, 0.4)' : 'none',
                            transition: 'all 0.3s'
                        }}
                        disabled={!subject}
                    >
                        {subject ? '⚡ GENERATE ATTENDANCE OTP' : 'Select Subject to Start Session'}
                    </button>
                ) : (
                    <div style={{
                        background: 'rgba(15, 23, 42, 0.8)',
                        padding: '25px',
                        borderRadius: '16px',
                        border: '2px solid #ec4899',
                        display: 'inline-block',
                        minWidth: '300px',
                        backdropFilter: 'blur(10px)'
                    }}>
                        <div style={{ color: '#94a3b8', fontSize: 13, letterSpacing: 1, marginBottom: 10, textTransform: 'uppercase' }}>
                            Session Code ({otpTimer}s)
                        </div>
                        <div style={{ fontSize: 64, fontWeight: '800', color: '#fff', letterSpacing: 8, fontFamily: 'monospace' }}>
                            {otp}
                        </div>
                        <div style={{ height: 4, background: '#334155', borderRadius: 2, marginTop: 15, overflow: 'hidden' }}>
                            <div style={{
                                height: '100%',
                                background: '#ec4899',
                                width: `${(otpTimer / 10) * 100}%`,
                                transition: 'width 1s linear'
                            }} />
                        </div>
                    </div>
                )}
            </div>

            <div className="fd-controls">
                <div className="control-group">
                    <label>Period</label>
                    <input type="number" min="1" max="8" value={period} onChange={e => setPeriod(e.target.value)} style={{ width: '60px' }} />
                </div>
                <div className="control-group">
                    <label>Year</label>
                    <input type="text" value={year} onChange={e => setYear(e.target.value)} placeholder="e.g. II" style={{ width: '80px' }} />
                </div>
                <div className="control-group">
                    <label>Dept</label>
                    <input type="text" value={dept} onChange={e => setDept(e.target.value)} placeholder="e.g. CSE" style={{ width: '80px' }} />
                </div>
                <div className="control-group">
                    <label>Section</label>
                    <input type="text" value={section} onChange={e => setSection(e.target.value)} placeholder="e.g. E" style={{ width: '80px' }} />
                </div>
                <div className="control-group" style={{ flex: 2, minWidth: '300px' }}>
                    <label>Subject (Required for OTP)</label>
                    <select value={subject} onChange={e => setSubject(e.target.value)}>
                        <option value="">-- Select Subject --</option>
                        {courses.map(c => (
                            <option key={c.course_id} value={c.course_id}>{c.course_name} ({c.course_id})</option>
                        ))}
                    </select>
                </div>
                <button className="fetch-btn" onClick={handleFetch} disabled={loading}>
                    {loading ? 'Fetching...' : 'Get Class List'}
                </button>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', padding: '0 20px 20px' }}>
                <button
                    onClick={() => handleDownload('overall')}
                    style={{
                        padding: '10px 20px',
                        background: '#10b981',
                        color: 'white',
                        border: 'none',
                        borderRadius: '8px',
                        cursor: 'pointer',
                        fontWeight: 'bold'
                    }}
                >
                    📥 Overall Report
                </button>
                <button
                    onClick={() => handleDownload('hourly')}
                    style={{
                        padding: '10px 20px',
                        background: '#3b82f6',
                        color: 'white',
                        border: 'none',
                        borderRadius: '8px',
                        cursor: 'pointer',
                        fontWeight: 'bold',
                        opacity: subject ? 1 : 0.5,
                        cursor: subject ? 'pointer' : 'not-allowed'
                    }}
                    disabled={!subject}
                    title={!subject ? "Select a Subject first" : ""}
                >
                    📅 Hourly Report
                </button>
            </div>

            {error && <div style={{ color: '#ff4d4d', padding: '0 20px 20px' }}>{error}</div>}

            <div className="fd-content">
                {fetched && students.length === 0 && <div className="no-data">No students found matching these criteria.</div>}

                {fetched && students.length > 0 && (
                    <table className="student-table">
                        <thead>
                            <tr>
                                <th>S.No</th>
                                <th>Roll No</th>
                                <th>Name</th>
                                <th>Sessions (Attended/Total)</th>
                                <th>Subject Attendance %</th>
                                <th>Status</th>
                            </tr>
                        </thead>
                        <tbody>
                            {students.map((s, idx) => (
                                <tr key={s.rollNo}>
                                    <td>{idx + 1}</td>
                                    <td>{s.rollNo}</td>
                                    <td>{s.name}</td>
                                    <td>
                                        {s.percentage !== null ? `${s.attended || 0} / ${s.total || 0}` : '-'}
                                    </td>
                                    <td className={getRiskClass(s.percentage)}>
                                        {s.percentage !== null ? `${s.percentage}%` : 'N/A'}
                                    </td>
                                    <td>
                                        <span className="badge">Active</span>
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                )}

                {!fetched && !loading && <div className="no-data">Select filters above to view data. Generate OTP requires a Subject.</div>}
            </div>
        </div >
    );
};
export default FacultyDashboard;
