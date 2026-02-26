
import React, { useState, useEffect } from 'react';
import './FacultyDashboard.css';
import API_BASE from '../config/api';

// Course code to display name mapping
const CODE_TO_NAME = {
    'CS301': 'DBMS', 'CS302': 'FSD', 'CS303': 'OS', 'CS304': 'FSD',
    'CS305': 'DAA', 'CS306': 'DBMS LAB', 'CS307': 'FSD LAB',
    'CS308': 'PPF', 'CS309': 'PPF LAB', 'CS310': 'PST - I',
    'CS311': 'MP', 'CS312': 'DMP', 'CS313': 'CS LAB',
    'CS314': 'SPD', 'CS315': 'COUNS', 'CS316': 'LIB',
    // Year III
    'CS501': 'CD', 'CS502': 'Devops', 'CS503': 'ML', 'CS504': 'OE',
    'CS505': 'CT Viva', 'CS506': 'CD LAB', 'CS507': 'ML LAB',
    'CS508': 'PROJ', 'CS509': 'EVS', 'CS510': 'CT Viva Test',
    // Year IV
    'CS701': 'SQT', 'CS702': 'CN', 'CS703': 'AI'
};

const getShortName = (name) => {
    let n = name ? name.toUpperCase().trim() : '';
    // Force FSD to always use CS304 as course code
    if (n === 'FSD' || n === 'CS302') n = 'CS304';

    // First check direct course code match (e.g., "CS312" → "DMP")
    if (CODE_TO_NAME[n]) return CODE_TO_NAME[n];

    // Check if name contains a course code
    for (const [code, displayName] of Object.entries(CODE_TO_NAME)) {
        if (n.includes(code)) return displayName;
    }

    if (n.includes('LAB')) {
        if (n.includes('DATA') || n.includes('DATABASE') || n.includes('DBMS')) return 'DBMS LAB';
        if (n.includes('FULL') || n.includes('FSD')) return 'FSD LAB';
        if (n.includes('PERS') || n.includes('PPF')) return 'PPF LAB';
        if (n.includes('COMPUTER') || n.includes('CS') || n.includes('CASE')) return 'CS LAB';
        return name;
    }

    // Specific subjects first
    if (n.includes('DIGITAL') || n.includes('MINING') || n.includes('DMP') || n.includes('WAREHOUSE')) return 'DMP';
    if (n.includes('FULL') || n.includes('FSD')) return 'FSD';

    // Broad checks
    if (n.includes('DATA') || n.includes('DATABASE') || n.includes('DBMS')) return 'DBMS';

    if (n.includes('ALGO') || n.includes('DESIGN') || n.includes('DAA')) return 'DAA';
    if (n.includes('OPERATING') || n.includes('OS')) return 'OS';
    if (n.includes('PERS') || n.includes('PPF')) return 'PPF';
    // PST vs SPD
    if (n.includes('TRAINING') || n.includes('PST')) return 'PST - I';
    if (n.includes('DEVELOPMENT') || n.includes('SPD')) return 'SPD';
    // MP - Use exact match or MICRO to avoid matching DMP
    if (n.includes('MICRO') || n === 'MP') return 'MP';
    if (n.includes('COUNS')) return 'COUNS';
    if (n.includes('LIB')) return 'LIB';
    // Year IV
    if (n.includes('SQT') || n.includes('QUALITY')) return 'SQT';
    if (n.includes('OE')) return 'OE';
    if (n.includes('PROJ')) return 'PROJ';

    return name;
};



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
    const [serverOffset, setServerOffset] = useState(0);
    const [proxyAlerts, setProxyAlerts] = useState([]); // proxy fraud alerts

    // Sync with server time for accurate countdowns
    useEffect(() => {
        fetch(`${API_BASE}/health`)
            .then(res => res.json())
            .then(data => {
                if (data.timestamp) {
                    const serverTime = new Date(data.timestamp).getTime();
                    const localTime = Date.now();
                    setServerOffset(serverTime - localTime);
                    console.log(`[SYNC] Server Offset: ${serverTime - localTime}ms`);
                }
            })
            .catch(err => console.error("Time sync error:", err));
    }, []);

    // OTP State
    const [otp, setOtp] = useState(null);
    const [otpTimer, setOtpTimer] = useState(0);
    const [otpExpiry, setOtpExpiry] = useState(null);
    const [sessionActive, setSessionActive] = useState(false); // Track if session is running (for manual marking)

    // Fetch courses on mount
    useEffect(() => {
        const cached = localStorage.getItem('faculty_courses');
        if (cached) {
            setCourses(JSON.parse(cached));
        }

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

                    const sorted = uniqueCourses.sort((a, b) => a.course_name.localeCompare(b.course_name));
                    setCourses(sorted);
                    localStorage.setItem('faculty_courses', JSON.stringify(sorted));
                }
            })
            .catch(err => console.error(err));
    }, []);

    // OTP Countdown Timer (Synced with Server + Fallback)
    useEffect(() => {
        if (otpExpiry) {
            const interval = setInterval(() => {
                const now = Date.now() + serverOffset;
                const remaining = Math.max(0, Math.ceil((otpExpiry - now) / 1000));
                setOtpTimer(remaining);

                if (remaining <= 0) {
                    clearInterval(interval);
                    setOtp(null);
                    setOtpExpiry(null);
                }
            }, 200);

            return () => clearInterval(interval);
        }
    }, [otpExpiry, serverOffset]);

    // Auto-suggest subject based on timetable
    useEffect(() => {
        const timer = setTimeout(async () => {
            if (year && section) {
                try {
                    const params = new URLSearchParams({ year, department: dept || 'CSE', section });
                    const res = await fetch(`${API_BASE}/faculty/subjects?${params}`);
                    const data = await res.json();

                    if (data.success) {
                        const subjects = data.subjects || [];

                        // If backend returns course objects (preferred)
                        if (subjects.length > 0 && subjects[0] && subjects[0].course_id !== undefined) {
                            // Deduplicate by course_id
                            const seen = new Set();
                            const unique = subjects.filter(s => {
                                const id = s.course_id || s.course_name;
                                if (seen.has(id)) return false;
                                seen.add(id);
                                return true;
                            }).map(s => ({ course_id: s.course_id || s.course_name, course_name: s.course_name }));

                            // Sort and set
                            setCourses(unique.sort((a, b) => a.course_name.localeCompare(b.course_name)));

                            // Clear selection if current subject is not in list
                            if (subject && !unique.find(u => u.course_id === subject)) {
                                setSubject('');
                            }
                        }

                        // Legacy: backend returned plain name strings
                        else if (subjects.length > 0) {
                            const allowedNames = new Set(subjects);

                            // Filter matched courses from full list
                            const matched = allCourses.filter(c => allowedNames.has(c.course_name));

                            // Deduplicate by name
                            const seen = new Set();
                            const unique = matched.filter(c => {
                                if (seen.has(c.course_name)) return false;
                                seen.add(c.course_name);
                                return true;
                            });

                            setCourses(unique.sort((a, b) => a.course_name.localeCompare(b.course_name)));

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
                    section: section,
                    facultyId: faculty.id || faculty.facultyId || 'FAC001'
                })
            });
            const data = await res.json();
            if (data.success) {
                setOtp(data.otp);
                const expiryTime = new Date(data.expiresAt).getTime();
                setOtpExpiry(expiryTime);
                setOtpTimer(Math.max(0, Math.ceil((expiryTime - Date.now()) / 1000)));
                setSessionActive(true); // Session is now active
                handleFetch(); // Auto-refresh the student list
            } else {
                alert(data.error);
            }
        } catch (e) { alert('Connection Error to Generate OTP'); }
    };

    const handleRestartOtp = async () => {
        if (!subject) { alert('Please select a Subject first.'); return; }

        try {
            const res = await fetch(`${API_BASE}/faculty/restart-otp`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    courseId: subject,
                    year: year,
                    department: dept,
                    section: section,
                    facultyId: faculty.id || faculty.facultyId || 'FAC001'
                })
            });
            const data = await res.json();
            if (data.success) {
                setOtp(data.otp);
                const expiryTime = new Date(data.expiresAt).getTime();
                setOtpExpiry(expiryTime);
                setOtpTimer(Math.max(0, Math.ceil((expiryTime - Date.now()) / 1000)));
                setSessionActive(true);
                // handleFetch(true); // Silent refresh
            } else {
                alert(data.error);
            }
        } catch (e) { alert('Connection Error to Restart OTP'); }
    };

    const handleStopSession = async () => {
        if (!window.confirm('Stop the current session? Students will no longer be able to mark attendance.')) return;

        try {
            const res = await fetch(`${API_BASE}/faculty/stop-session`, {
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
                setOtp(null);
                setOtpExpiry(null);
                setOtpTimer(0);
                setSessionActive(false); // Session ended
                // Clear all data - reset students list and mark all as AB
                setStudents([]);
                setFetched(false);
            } else {
                alert(data.error);
            }
        } catch (e) { alert(e.message || 'Connection Error to Stop Session'); }
    };

    const handleManualAttendance = async (rollNo, isChecked) => {
        if (!subject) {
            alert('Please select a Subject first.');
            return;
        }
        if (!sessionActive) {
            alert('No active session. Generate OTP first to mark attendance.');
            return;
        }
        if (isChecked) {
            if (!window.confirm(`Mark ${rollNo} as Present manually?`)) return;
            try {
                const res = await fetch(`${API_BASE}/attendance/manual-mark`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        studentId: rollNo,
                        otp: otp,
                        courseId: subject,
                        year: year,
                        department: dept,
                        section: section
                    })
                });
                const data = await res.json();
                if (data.success) {
                    handleFetch(true); // Silent refresh
                } else {
                    alert('Error: ' + data.error);
                }
            } catch (e) {
                alert(e.message || 'Connection Error to Mark Attendance');
            }
        } else {
            if (!window.confirm(`Unmark (set absent) for ${rollNo}?`)) return;
            try {
                const res = await fetch(`${API_BASE}/attendance/manual-unmark`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        studentId: rollNo,
                        otp: otp,
                        courseId: subject,
                        year: year,
                        department: dept,
                        section: section
                    })
                });
                const data = await res.json();
                if (data.success) {
                    handleFetch(true); // Silent refresh
                } else {
                    alert('Error: ' + data.error);
                }
            } catch (e) {
                alert(e.message || 'Connection Error to Unmark Attendance');
            }
        }
    };

    // Unmark all students' attendance for the current session
    const handleUnmarkAll = async () => {
        if (!subject) {
            alert('Please select a Subject first.');
            return;
        }
        if (!window.confirm('Unmark (set absent) for ALL students in this session?')) return;
        try {
            const res = await fetch(`${API_BASE}/attendance/manual-unmark-all`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    otp: otp,
                    courseId: subject,
                    year: year,
                    department: dept,
                    section: section
                })
            });
            const data = await res.json();
            if (data.success) {
                handleFetch(true); // Silent refresh
            } else {
                alert('Error: ' + data.error);
            }
        } catch (e) {
            alert(e.message || 'Connection Error to Unmark All');
        }
    };

    const handleFetch = async (isSilent = false) => {
        if (!isSilent) {
            setLoading(true);
            setFetched(false);
            setStudents([]);
        }
        setError('');

        try {
            // Use only the selected course ID - do NOT aggregate multiple course IDs
            // This prevents double-counting when multiple course_ids map to the same subject name
            const courseId = subject || null;

            const p = { year, department: dept, section };
            if (courseId) p.courseId = courseId;
            const q = new URLSearchParams(p);

            const res = await fetch(`${API_BASE}/faculty/class-data?${q}`);
            const data = await res.json();

            if (data.success) {
                const finalStudents = (data.students || []).map(s => {
                    const total = Number(s.total) || 0;
                    const attended = Number(s.attended) || 0;
                    // Always recalculate percentage on the client-side for consistency.
                    // This ensures that the data displayed is always derived from the raw counts.
                    const percentage = total > 0 ? ((attended / total) * 100).toFixed(2) : '0.00';

                    return { ...s, total, attended, percentage };
                });
                setStudents(finalStudents.sort((a, b) => a.rollNo.localeCompare(b.rollNo)));
                setFetched(true);
            } else {
                setError(data.error);
            }
        } catch (e) {
            console.error(e);
            setError('Failed to fetch data');
        } finally {
            setLoading(false);
        }
    };

    // Auto-refresh student list and proxy alerts while session is active
    useEffect(() => {
        let pollTimer;
        if (sessionActive && fetched) {
            pollTimer = setInterval(() => {
                handleFetch(true); // Silent refresh
                // Also poll for proxy alerts
                if (subject && section) {
                    fetch(`${API_BASE}/faculty/proxy-alerts?courseId=${encodeURIComponent(subject)}&section=${encodeURIComponent(section)}`)
                        .then(r => r.json())
                        .then(d => { if (d.success) setProxyAlerts(d.alerts || []); })
                        .catch(() => { });
                }
            }, 3000); // Poll every 3 seconds
        }
        return () => {
            if (pollTimer) clearInterval(pollTimer);
        };
    }, [sessionActive, fetched, year, dept, section, subject]);

    // Immediately fetch proxy alerts whenever subject/section is known (not just on poll)
    useEffect(() => {
        if (subject && section) {
            fetch(`${API_BASE}/faculty/proxy-alerts?courseId=${encodeURIComponent(subject)}&section=${encodeURIComponent(section)}`)
                .then(r => r.json())
                .then(d => { if (d.success) setProxyAlerts(d.alerts || []); })
                .catch(() => { });
        }
    }, [subject, section]);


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
                <div className="fd-title-area">
                    <h1>Faculty Dashboard</h1>
                    <p>Welcome, {faculty.name}</p>
                </div>
                <div style={{ display: 'flex', gap: 10 }}>
                    {/* <button 
                        onClick={handleStopSession} 
                        style={{
                            padding: '10px 20px',
                            background: '#ef4444',
                            color: '#fff',
                            border: 'none',
                            borderRadius: 8,
                            cursor: 'pointer',
                            fontWeight: 600,
                            fontSize: 14
                        }}
                    >
                        Stop Session
                    </button> */}
                    <button onClick={onLogout} className="logout-btn">Logout</button>
                </div>
            </header>

            <div className="dashboard-layout">
                <div className="fd-controls">
                    <div className="control-group">
                        <label>Period</label>
                        <div className="subject-select">
                            <select value={period} onChange={e => setPeriod(e.target.value)}>
                                <option value="">-- Select Period --</option>
                                {[1,2,3,4,5,6,7].map(p => (
                                    <option key={p} value={p}>{p}</option>
                                ))}
                            </select>
                        </div>
                    </div>                    
                    <div className="control-group">
                        <label>Year</label>
                        <div className="subject-select">
                            <select value={year} onChange={e => setYear(e.target.value)}>
                                <option value="">-- Select Year --</option>
                                {['I','II','III','IV'].map(y => (
                                    <option key={y} value={y}>{y}</option>
                                ))}
                            </select>
                        </div>
                    </div>
                    <div className="control-group">
                        <label>Department</label>
                        <div className="subject-select">
                            <select value={dept} onChange={e => setDept(e.target.value)}>
                                <option value="">-- Select Department --</option>
                                {['CSE','IT','EEE','ECE'].map(d => (
                                    <option key={d} value={d}>{d}</option>
                                ))}
                            </select>
                        </div>
                    </div>
                    <div className="control-group">
                        <label>Section</label>
                        <div className="subject-select">
                            <select value={section} onChange={e => setSection(e.target.value)}>
                                <option value="">-- Select Section --</option>
                                {['A','B','C','D','E','F'].map(s => (
                                    <option key={s} value={s}>{s}</option>
                                ))}
                            </select>
                        </div>
                    </div>
                    <div className="control-group">
                        <label>Subject</label>
                        <div className="subject-select">
                            <select value={subject} onChange={e => setSubject(e.target.value)}>
                                <option value="">-- Select Subject --</option>
                                {courses.map(c => (
                                    <option key={c.course_id} value={c.course_id}>{c.course_name} ({c.course_id})</option>
                                ))}
                            </select>
                        </div>
                    </div>
                    <button onClick={handleFetch} className="fetch-btn small-btn" disabled={loading}>
                        {loading ? 'Fetching...' : 'Get Class List'}
                    </button>
                    <button onClick={() => handleDownload('overall')} className="fetch-btn small-btn">
                        Download Overall Report
                    </button>
                    <button onClick={() => handleDownload('hourly')} className="fetch-btn small-btn" disabled={!subject} title={!subject ? "Select a Subject first" : ""}>
                        Download Session Report
                    </button>
                </div>

                <div className="otp-section-container">
                    {/* OTP Section */}
                    {!sessionActive ? (
                        <button
                            onClick={handleGenerateOtp}
                            className="fetch-btn small-btn"
                            style={{
                                background: subject ? 'linear-gradient(135deg, #909a93, #a5aba8)' : '#334155',
                                padding: '12px 12px',
                                borderRadius: '20px',
                                fontSize: '14px',
                                boxShadow: subject ? '0 10px 25px -5px rgba(126, 103, 115, 0.4)' : 'none',
                                width: '100%'
                            }}
                            disabled={!subject}
                        >
                            {subject ? 'Generate Attendance OTP' : 'Enter details to Start Session'}
                        </button>
                    ) : (
                        <div className="otp-card">
                            {otpTimer > 0 ? (
                                <>
                                    <div className="otp-label">
                                        Session Code ({otpTimer}s)
                                    </div>
                                    <div className="otp-card-code">
                                        {otp}
                                    </div>
                                    <div style={{ height: 6, background: '#1e293b', borderRadius: 10, marginTop: 10, overflow: 'hidden' }}>
                                        <div style={{
                                            height: '100%',
                                            background: 'linear-gradient(to right, #ec4899, #8b5cf6)',
                                            width: `${(otpTimer / 10) * 100}%`,
                                            transition: 'width 1s linear'
                                        }} />
                                    </div>
                                </>
                            ) : (
                                <>
                                    <div style={{ color: '#f59e0b', fontSize: 13, letterSpacing: 2, textTransform: 'uppercase', fontWeight: 700 }}>
                                        ⚠️ OTP EXPIRED
                                    </div>
                                    <div style={{ color: '#94a3b8', fontSize: 14, textAlign: 'center' }}>
                                        Mark attendance manually using checkboxes below.
                                    </div>
                                    <div style={{ color: '#22c55e', fontSize: 16, fontWeight: 600 }}>
                                        Session Active
                                    </div>
                                    <button
                                        onClick={handleRestartOtp}
                                        className="fetch-btn small-btn"
                                        style={{
                                            width: '100%',
                                            padding: '12px 16px',
                                            background: 'linear-gradient(135deg, #3b82f6, #2563eb)',
                                            color: '#fff',
                                            border: 'none',
                                            borderRadius: 8,
                                            cursor: 'pointer',
                                            fontWeight: 700,
                                            fontSize: 14,
                                            boxShadow: '0 4px 12px rgba(37, 99, 235, 0.3)',
                                            textTransform: 'uppercase',
                                            letterSpacing: '1px'
                                        }}
                                    >
                                        Restart OTP
                                    </button>
                                    <button
                                        onClick={handleStopSession}
                                        style={{
                                            width: '100%',
                                            padding: '10px 16px',
                                            background: '#ef4444',
                                            color: '#fff',
                                            border: 'none',
                                            borderRadius: 8,
                                            cursor: 'pointer',
                                            fontWeight: 600,
                                            fontSize: 14
                                        }}
                                    >
                                        Stop Session
                                    </button>
                                </>
                            )}
                        </div>
                    )}
                </div>
            </div>

            <div className="fd-content">
                {error && <div className="error-msg" style={{ padding: 20, color: '#f87171' }}>{error}</div>}

                {/* ── FORMAL INCIDENT REPORT PANEL — always visible when alerts exist ── */}
                {proxyAlerts.length > 0 && (() => {
                    const reportDate = new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'long', year: 'numeric' });
                    const reportTime = new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true });
                    return (
                        <div style={{
                            background: '#0f1117',
                            border: '1px solid #374151',
                            borderTop: '4px solid #dc2626',
                            borderRadius: 4,
                            marginBottom: 24,
                            fontFamily: "'Arial', sans-serif",
                            boxShadow: '0 4px 24px rgba(0,0,0,0.4)'
                        }}>
                            {/* Header */}
                            <div style={{
                                display: 'flex', alignItems: 'center',
                                justifyContent: 'space-between',
                                padding: '14px 20px',
                                borderBottom: '1px solid #1f2937',
                                background: '#111827'
                            }}>
                                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                                    <div style={{
                                        width: 36, height: 36, borderRadius: '50%',
                                        background: 'rgba(220,38,38,0.12)',
                                        border: '2px solid #dc2626',
                                        display: 'flex', alignItems: 'center',
                                        justifyContent: 'center', fontSize: 16, flexShrink: 0
                                    }}>🛡️</div>
                                    <div>
                                        <div style={{
                                            color: '#dc2626', fontSize: 12,
                                            fontWeight: 700, letterSpacing: 1.5,
                                            textTransform: 'uppercase'
                                        }}>Proxy Attendance — Incident Report</div>
                                        <div style={{ color: '#6b7280', fontSize: 10, marginTop: 1 }}>
                                            System-generated · Attendance Management System
                                        </div>
                                    </div>
                                </div>
                                <div style={{ textAlign: 'right' }}>
                                    <div style={{ color: '#6b7280', fontSize: 9, textTransform: 'uppercase', letterSpacing: 1 }}>Report Time</div>
                                    <div style={{ color: '#94a3b8', fontSize: 11 }}>{reportDate}</div>
                                    <div style={{ color: '#94a3b8', fontSize: 11 }}>{reportTime}</div>
                                </div>
                            </div>

                            {/* Summary Bar */}
                            <div style={{ display: 'flex', borderBottom: '1px solid #1f2937' }}>
                                {[
                                    ['Total Incidents', proxyAlerts.length],
                                    ['Flagged Students', proxyAlerts.reduce((acc, a) => acc + (a.students?.length || 0), 0)],
                                    ['Status', 'UNDER REVIEW'],
                                ].map(([label, value], i) => (
                                    <div key={i} style={{
                                        flex: 1, padding: '10px 16px',
                                        borderRight: i < 2 ? '1px solid #1f2937' : 'none',
                                        textAlign: 'center'
                                    }}>
                                        <div style={{ color: '#6b7280', fontSize: 9, textTransform: 'uppercase', letterSpacing: 1, marginBottom: 2 }}>{label}</div>
                                        <div style={{
                                            color: i === 2 ? '#f59e0b' : '#f87171',
                                            fontSize: i === 2 ? 11 : 18,
                                            fontWeight: 700, letterSpacing: i === 2 ? 1 : 0
                                        }}>{value}</div>
                                    </div>
                                ))}
                            </div>

                            {/* Per-Incident Detail */}
                            <div style={{ padding: '12px 16px' }}>
                                <div style={{
                                    color: '#6b7280', fontSize: 9,
                                    textTransform: 'uppercase', letterSpacing: 1,
                                    marginBottom: 10, paddingBottom: 6,
                                    borderBottom: '1px solid #1f2937'
                                }}>Incident Details</div>

                                {proxyAlerts.map((alert, i) => (
                                    <div key={i} style={{
                                        border: '1px solid #1f2937',
                                        borderLeft: '3px solid #dc2626',
                                        borderRadius: '0 4px 4px 0',
                                        marginBottom: 10, overflow: 'hidden'
                                    }}>
                                        <div style={{
                                            background: '#111827',
                                            padding: '7px 12px',
                                            display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                                            borderBottom: '1px solid #1f2937'
                                        }}>
                                            <span style={{ color: '#f87171', fontSize: 10, fontWeight: 700, letterSpacing: 1 }}>
                                                INCIDENT #{String(i + 1).padStart(2, '0')} — SESSION {alert.sessionId}
                                            </span>
                                            <span style={{ color: '#6b7280', fontSize: 10 }}>
                                                {alert.courseId} · Section {alert.section}
                                            </span>
                                        </div>
                                        {(alert.students || []).map((st, j) => (
                                            <div key={j} style={{
                                                display: 'flex', alignItems: 'center', gap: 12,
                                                padding: '8px 12px',
                                                borderBottom: j < alert.students.length - 1 ? '1px solid #1f2937' : 'none',
                                                background: j % 2 === 0 ? 'transparent' : 'rgba(255,255,255,0.01)'
                                            }}>
                                                <div style={{ width: 6, height: 6, borderRadius: '50%', background: '#dc2626', flexShrink: 0 }} />
                                                <div style={{ flex: 1 }}>
                                                    <span style={{ color: '#e2e8f0', fontSize: 12, fontWeight: 600 }}>{st.studentId}</span>
                                                    <span style={{ color: '#6b7280', fontSize: 11, marginLeft: 8 }}>{st.name}</span>
                                                </div>
                                                <div style={{ color: '#6b7280', fontSize: 10, fontFamily: 'monospace' }}>
                                                    {new Date(st.markedAt).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false })}
                                                </div>
                                                <div style={{
                                                    background: 'rgba(220,38,38,0.12)',
                                                    border: '1px solid rgba(220,38,38,0.3)',
                                                    borderRadius: 3, padding: '2px 7px',
                                                    color: '#f87171', fontSize: 9,
                                                    letterSpacing: 1, fontWeight: 700
                                                }}>FLAGGED</div>
                                            </div>
                                        ))}
                                    </div>
                                ))}

                                {/* Advisory Footer */}
                                <div style={{
                                    marginTop: 12, padding: '10px 14px',
                                    background: 'rgba(220,38,38,0.04)',
                                    border: '1px solid rgba(220,38,38,0.2)',
                                    borderRadius: 4,
                                    color: '#6b7280', fontSize: 10, lineHeight: 1.6
                                }}>
                                    <strong style={{ color: '#fca5a5', letterSpacing: 0.5 }}>FACULTY ADVISORY:</strong> The above students have been flagged for submitting attendance OTP from the same
                                    device within the same session. Their records are marked "Under Review". Kindly take appropriate action
                                    as per the institution's attendance policy.
                                </div>
                            </div>
                        </div>
                    );
                })()}

                {fetched && students.length === 0 && (
                    <div className="no-data">No students found matching your filters.</div>
                )}
                {students.length > 0 && (
                    <div>
                        <div className="table-responsive">
                            <table className="student-table">
                                <thead>
                                    <tr>
                                        <th>Roll No</th>
                                        <th>Name</th>
                                        <th>Attendance %</th>
                                        <th>Sessions (Att/Tot)</th>
                                        <th>Status</th>
                                        <th>Availability</th>
                                        <th>Proximity</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {students.map((s) => {
                                        const risk = getRiskClass(s.percentage);
                                        return (
                                            <tr key={s.rollNo}>
                                                <td style={{ fontWeight: 600 }}>{s.rollNo}</td>
                                                <td>{s.name}</td>
                                                <td className={risk}>
                                                    {s.percentage !== null ? `${Number(s.percentage).toFixed(1)}%` : 'N/A'}
                                                </td>
                                                <td style={{ color: '#94a3b8' }}>
                                                    {s.attended} / {s.total}
                                                </td>
                                                <td style={{ textAlign: 'center' }}>
                                                    {s.justCheckedIn ? (
                                                        <span style={{
                                                            color: '#22c55e',
                                                            fontWeight: 700,
                                                            fontSize: '16px',
                                                            textShadow: '0 0 8px rgba(34, 197, 94, 0.5)'
                                                        }}>P</span>
                                                    ) : (
                                                        <span style={{
                                                            color: '#ef4444',
                                                            fontWeight: 700,
                                                            fontSize: '14px'
                                                        }}>AB</span>
                                                    )}
                                                </td>
                                                <td style={{ textAlign: 'center' }}>
                                                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px' }}>
                                                        {subject && sessionActive && (
                                                            <input
                                                                type="checkbox"
                                                                checked={!!s.justCheckedIn}
                                                                onChange={(e) => handleManualAttendance(s.rollNo, e.target.checked)}
                                                                style={{ width: '18px', height: '18px', cursor: 'pointer' }}
                                                                title="Manually mark present"
                                                            />
                                                        )}
                                                        {s.isOnline ? (
                                                            <span style={{
                                                                color: '#22c55e',
                                                                fontWeight: 700,
                                                                fontSize: '14px',
                                                                textShadow: '0 0 8px rgba(34, 197, 94, 0.6)',
                                                                display: 'flex',
                                                                alignItems: 'center',
                                                                gap: '4px'
                                                            }}>
                                                                <span style={{
                                                                    width: '8px',
                                                                    height: '8px',
                                                                    borderRadius: '50%',
                                                                    backgroundColor: '#22c55e',
                                                                    boxShadow: '0 0 8px #22c55e',
                                                                    animation: 'pulse 1s infinite'
                                                                }}></span>
                                                                ONLINE
                                                            </span>
                                                        ) : (
                                                            <span style={{
                                                                color: '#ef4444',
                                                                fontWeight: 600,
                                                                fontSize: '13px'
                                                            }}>
                                                                OFFLINE
                                                            </span>
                                                        )}
                                                    </div>
                                                </td>
                                                <td>
                                                    {s.isOnline ? (
                                                        <span className={`badge badge-prox ${s.proximity === 'Front' ? 'prox-front' : 'prox-back'}`}>
                                                            {s.proximity || 'Unknown'}
                                                        </span>
                                                    ) : (
                                                        <span className="text-muted" style={{ fontSize: '12px' }}>Inactive</span>
                                                    )}
                                                </td>
                                            </tr>
                                        );
                                    })}
                                </tbody>
                            </table>
                        </div>
                    </div>
                )}
                {!fetched && !loading && students.length === 0 && (
                    <div className="no-data">Select filters and click "Get Class List" to view data.</div>
                )}
            </div>
        </div>
    );
};
export default FacultyDashboard;
