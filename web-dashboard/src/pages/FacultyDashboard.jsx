d: \Attendance1 > git commit && git push
On branch main
Your branch is up to date with 'origin/main'.

Changes not staged for commit:
    (use "git add <file>..." to update what will be committed)
(use "git restore <file>..." to discard changes in working directory)
modified: api / index.js
modified: backend / src / server.js
modified: lib_routers / attendance - router.js
modified: lib_routers / faculty - router.js
modified: package.json
modified: web - dashboard / src / App.css
modified: web - dashboard / src / App.js
modified: web - dashboard / src / pages / AdminLogin.css
modified: web - dashboard / src / pages / AdminLogin.jsx
modified: web - dashboard / src / pages / CreateFaculty.jsx
modified: web - dashboard / src / pages / CreateStudent.jsx
modified: web - dashboard / src / pages / Dashboard.css
modified: web - dashboard / src / pages / Dashboard.jsx
modified: web - dashboard / src / pages / FacultyDashboard.css
modified: web - dashboard / src / pages / FacultyDashboard.jsx
modified: web - dashboard / src / pages / FacultyLogin.css
modified: web - dashboard / src / pages / FacultyLogin.jsx
modified: web - dashboard / src / pages / MarkAttendance.css
modified: web - dashboard / src / pages / MarkAttendance.jsx
modified: web - dashboard / src / pages / StudentDashboard.css
modified: web - dashboard / src / pages / StudentDashboard.jsx
modified: web - dashboard / src / pages / StudentLogin.css
modified: web - dashboard / src / pages / StudentLogin.jsx

Untracked files:
(use "git add <file>..." to include in what will be committed)
backend / src / check_course_names.js
backend / src / check_groups.js
backend / src / cleanup_enrollments.js
backend / src / end_all_sessions.js
backend / src / fast_cleanup.js
backend / src / thorough_cleanup.js
backend / src / ultra_fast_cleanup.js
end_all_sessions.bat
mem0 - mcp /
    scripts / check_duplicates.js
scripts / end_all_sessions.js

no changes added to commit(use "git add" and / or "git commit -a")
import React, { useState, useEffect } from 'react';
import './FacultyDashboard.css';
import API_BASE from '../config/api';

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
    // Session stays active until Stop Session is clicked
    useEffect(() => {
        if (!sessionActive) return;

        // 1. Precise Server Sync (Preferred)
        if (otpExpiry) {
            const updateTimer = () => {
                const now = Date.now() + serverOffset;
                const remaining = Math.max(0, Math.ceil((otpExpiry - now) / 1000));
                setOtpTimer(remaining);
                // Don't clear OTP - session stays active for manual marking
            };

            updateTimer();
            const interval = setInterval(updateTimer, 100);
            return () => clearInterval(interval);
        }

        // 2. Client-side Fallback (If backend not restarted)
        else if (otpTimer > 0) {
            const interval = setInterval(() => {
                setOtpTimer((prev) => Math.max(0, prev - 1));
            }, 1000);
            return () => clearInterval(interval);
        }
    }, [sessionActive, otpExpiry, otpTimer, serverOffset]);

    // Live Polling - Fast refresh for real-time online status
    useEffect(() => {
        // Poll every 2 seconds for real-time online/offline updates
        const pollInterval = setInterval(() => {
            if (fetched) {
                handleFetch(true); // Silent update
            }
        }, 2000);

        return () => clearInterval(pollInterval);
    }, [fetched, subject, year, dept, section]);

    // Fetch subjects dynamically based on Year/Dept/Section
    useEffect(() => {
        const timer = setTimeout(async () => {
            if (year && dept && section) {
                try {
                    const q = new URLSearchParams({ year, department: dept, section });

                    const res = await fetch(`${API_BASE}/faculty/subjects?${q}`);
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
                handleFetch(true); // Refresh student list
            } else {
                alert(data.error);
            }
        } catch (e) { alert(e.message || 'Connection Error to Stop Session'); }
    };

    const handleManualAttendance = async (rollNo, isChecked) => {
        if (!isChecked) return; // Currently only supporting marking as present
        if (!sessionActive) {
            alert('No active session. Please generate OTP first.');
            return;
        }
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
            console.error(e);
            alert('Failed to mark manually');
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
                        <input type="number" min="1" max="8" value={period} onChange={e => setPeriod(e.target.value)} />
                    </div>
                    <div className="control-group">
                        <label>Year</label>
                        <input type="text" value={year} onChange={e => setYear(e.target.value)} placeholder="e.g. II" />
                    </div>
                    <div className="control-group">
                        <label>Dept</label>
                        <input type="text" value={dept} onChange={e => setDept(e.target.value)} placeholder="e.g. CSE" />
                    </div>
                    <div className="control-group">
                        <label>Section</label>
                        <input type="text" value={section} onChange={e => setSection(e.target.value)} placeholder="e.g. E" />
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
                        Download Hourly Report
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
                {fetched && students.length === 0 && (
                    <div className="no-data">No students found matching your filters.</div>
                )}
                {students.length > 0 && (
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
                                                    {otp && (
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
                )}
                {!fetched && !loading && students.length === 0 && (
                    <div className="no-data">Select filters and click "Get Class List" to view data.</div>
                )}
            </div>
        </div>
    );
};
export default FacultyDashboard;
