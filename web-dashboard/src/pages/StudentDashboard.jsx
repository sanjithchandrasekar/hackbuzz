import React, { useEffect, useState } from 'react';
import './StudentDashboard.css';
import API_BASE from '../config/api';

const StudentDashboard = ({ student, onLogout, onMarkAttendance, onEditTimetable }) => {
    const [data, setData] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [schedule, setSchedule] = useState({});
    const [activeSession, setActiveSession] = useState(null); // Track active session for notification
    const days = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
    const periods = [1, 2, 3, 4, 5, 6, 7];

    useEffect(() => {
        // 1. STALE-WHILE-REVALIDATE: Load cached data first for instant speed
        const cachedKey = `student_dash_${student.studentId}`;
        const cachedStr = localStorage.getItem(cachedKey);

        let hasCache = false;
        if (cachedStr) {
            try {
                const parsed = JSON.parse(cachedStr);
                if (parsed && parsed.data) {
                    setData(parsed.data);
                    setSchedule(parsed.schedule || {});
                    setLoading(false); // We have enough to show the UI
                    hasCache = true;
                }
            } catch (e) { console.error("Cache error", e); }
        }

        // If no cache, keep loading true to show skeleton
        if (!hasCache) {
            setLoading(true);
        }

        const fetchDashboard = async () => {
            try {
                const res = await fetch(`${API_BASE}/student/${student.studentId}/dashboard`);
                const result = await res.json();
                if (result.success) {
                    // Set Timetable from Backend
                    if (result.timetable && Object.keys(result.timetable).length > 0) {
                        setSchedule(result.timetable);
                    }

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

                    // Normalize course names to match Timetable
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
                            if (n.includes('DATA') || n.includes('DBMS') || n.includes('BASE')) return 'DBMS LAB';
                            if (n.includes('FULL') || n.includes('FSD') || n.includes('STACK')) return 'FSD LAB';
                            if (n.includes('PERS') || n.includes('PPF') || n.includes('PYTHON')) return 'PPF LAB';
                            if (n.includes('CASE') || (n.includes('CS') && n.includes('LAB'))) return 'CS LAB';
                            if (n.includes('MICRO') || n.includes('MP')) return 'MP LAB';
                            return name;
                        }

                        // Theory Courses - ORDER MATTERS! Check specific patterns before general ones
                        if (n.includes('FULL') || n.includes('FSD') || n.includes('STACK')) return 'FSD';
                        if (n.includes('DATA') || n.includes('DBMS') || n.includes('BASE')) return 'DBMS';
                        if (n.includes('ALGO') || n.includes('DESIGN') || n.includes('DAA')) return 'DAA';
                        if (n.includes('OPERATING') || n.includes('OS')) return 'OS';
                        if (n.includes('PERS') || n.includes('PPF') || n.includes('PYTHON')) return 'PPF';
                        if (n.includes('SKILL') || n.includes('PST')) return 'PST - I';
                        // DMP MUST come before MP because "DMP" contains "MP"
                        if (n.includes('DIGITAL') || n.includes('DMP') || n.includes('MINING') || n.includes('WAREHOUSE')) return 'DMP';
                        if (n.includes('MICRO') || n === 'MP') return 'MP';  // Use exact match for "MP"
                        if (n.includes('SPD')) return 'SPD';
                        if (n.includes('COUNS')) return 'COUNS';
                        if (n.includes('LIB')) return 'LIB';
                        if (n.includes('SQT')) return 'SQT';

                        return name;
                    };

                    const mappedCourses = result.courses.map(c => ({
                        ...c,
                        course_name: getShortName(c.course_name || c.course_id)
                    }));

                    // Merge courses by normalized course_name to avoid duplicates
                    // Multiple course_ids can map to the same display name after normalization
                    const courseMap = {};
                    mappedCourses.forEach(c => {
                        const key = c.course_name.toUpperCase(); // Use normalized name as key
                        if (!courseMap[key]) {
                            courseMap[key] = { ...c };
                        } else {
                            // Take the MAXIMUM values (most up-to-date data)
                            courseMap[key].total_sessions = Math.max(
                                Number(courseMap[key].total_sessions) || 0,
                                Number(c.total_sessions) || 0
                            );
                            courseMap[key].attended_sessions = Math.max(
                                Number(courseMap[key].attended_sessions) || 0,
                                Number(c.attended_sessions) || 0
                            );
                        }
                    });

                    // Extract unique courses from student's timetable (class-specific)
                    const timetableSubjects = result.timetable && Object.keys(result.timetable).length > 0
                        ? [...new Set(Object.values(result.timetable))]
                        : [];

                    // Ensure all timetable subjects are present
                    timetableSubjects.forEach(subj => {
                        // Find if any existing course matches this subject name
                        const existingKey = Object.keys(courseMap).find(
                            k => courseMap[k].course_name.toUpperCase() === subj.toUpperCase()
                        );
                        if (!existingKey && subj) {
                            courseMap[subj] = {
                                course_id: subj,
                                course_name: subj,
                                total_sessions: 0,
                                attended_sessions: 0
                            };
                        }
                    });

                    // Only include subjects that are in the student's timetable (if timetable exists)
                    const allCourses = Object.values(courseMap);
                    const filteredSubjects = timetableSubjects.length > 0
                        ? allCourses.filter(c =>
                            timetableSubjects.some(subj =>
                                c.course_name.toUpperCase() === subj.toUpperCase() ||
                                c.course_id.toUpperCase() === subj.toUpperCase()
                            )
                        )
                        : allCourses;

                    // Recalculate percentages
                    const finalCourses = filteredSubjects.map(c => {
                        const total = Number(c.total_sessions) || 0;
                        const attended = Number(c.attended_sessions) || 0;
                        const pct = total === 0 ? (attended > 0 ? 100 : 0) : ((attended / total) * 100);
                        return {
                            ...c,
                            attendance_percentage: Number(pct).toFixed(2),
                            total_sessions: total,
                            attended_sessions: attended
                        };
                    });

                    setData({ ...result, courses: finalCourses });

                    // Cache the fresh data
                    localStorage.setItem(`student_dash_${student.studentId}`, JSON.stringify({
                        data: { ...result, courses: finalCourses },
                        schedule: result.timetable || {}
                    }));
                } else {
                    setError(result.error || 'Failed to load dashboard');
                }
                setLoading(false);
            } catch (err) {
                console.error("Dashboard fetch error:", err);
                setError('Connection error');
            } finally {
                setLoading(false);
            }
        };

        fetchDashboard();

        // Auto-refresh dashboard every 3 seconds (faster updates)
        const refreshInterval = setInterval(fetchDashboard, 3000);
        return () => clearInterval(refreshInterval);
    }, [student.studentId]);

    // HEARTBEAT SYSTEM: Track online/offline status for faculty dashboard
    useEffect(() => {
        let heartbeatInterval;
        let isPageVisible = true;

        const sendHeartbeat = async (isOnline) => {
            try {
                await fetch(
                    `${API_BASE}/attendance/active-session?studentId=${student.studentId}&proximity=Dashboard&isOnline=${isOnline}`,
                    { method: 'GET', cache: 'no-store' }
                );
                console.log(`[HEARTBEAT] Status: ${isOnline ? 'ONLINE' : 'OFFLINE'}`);
            } catch (err) {
                console.error('[HEARTBEAT] Error:', err);
            }
        };

        // Send online immediately on login
        sendHeartbeat(true);

        // Send heartbeat every 1 second for real-time updates
        heartbeatInterval = setInterval(() => {
            if (isPageVisible) {
                sendHeartbeat(true);
            }
        }, 1000);

        // Handle visibility change (tab switch, minimize)
        const handleVisibilityChange = () => {
            isPageVisible = !document.hidden;
            if (document.hidden) {
                // Send offline immediately when tab becomes hidden
                sendHeartbeat(false);
            } else {
                // Send online when tab becomes visible again
                sendHeartbeat(true);
            }
        };

        // Handle page close/refresh - use fetch with keepalive for reliability
        const handleBeforeUnload = () => {
            // Synchronous fetch with keepalive ensures request completes even if page closes
            fetch(
                `${API_BASE}/attendance/active-session?studentId=${student.studentId}&proximity=Dashboard&isOnline=false`,
                { method: 'GET', keepalive: true }
            ).catch(() => { });
        };

        document.addEventListener('visibilitychange', handleVisibilityChange);
        window.addEventListener('beforeunload', handleBeforeUnload);
        window.addEventListener('pagehide', handleBeforeUnload);

        return () => {
            clearInterval(heartbeatInterval);
            document.removeEventListener('visibilitychange', handleVisibilityChange);
            window.removeEventListener('beforeunload', handleBeforeUnload);
            window.removeEventListener('pagehide', handleBeforeUnload);
            // Send offline when component unmounts (logout)
            sendHeartbeat(false);
        };
    }, [student.studentId]);

    // ACTIVE SESSION DETECTION: Poll for faculty-started sessions (notification only, no auto-redirect)
    useEffect(() => {
        let pollInterval;

        const checkActiveSession = async () => {
            try {
                const res = await fetch(`${API_BASE}/attendance/active-session?studentId=${student.studentId}`);
                const result = await res.json();

                if (result.success && result.session) {
                    // Active session found - show notification instead of auto-redirect
                    console.log('[SESSION] Active session detected:', result.session.courseName);
                    setActiveSession(result.session);
                } else {
                    setActiveSession(null);
                }
            } catch (err) {
                console.error('[SESSION] Error checking active session:', err);
            }
        };

        // Check immediately on mount
        checkActiveSession();

        // Check every 3 seconds for active sessions
        pollInterval = setInterval(checkActiveSession, 3000);

        return () => clearInterval(pollInterval);
    }, [student.studentId]);


    // 2. PREMIUM SKELETON LOADER UI
    if (loading && !data) {
        return (
            <div className="student-dashboard skeleton-dashboard">
                <header className="student-dash-header skeleton-pulse">
                    <div className="profile-section">
                        <div className="avatar skeleton-box"></div>
                        <div className="profile-info">
                            <div className="skeleton-line" style={{ width: '150px' }}></div>
                            <div className="skeleton-line" style={{ width: '100px' }}></div>
                        </div>
                    </div>
                </header>
                <div className="dashboard-content">
                    <div className="overall-stat-card skeleton-box skeleton-pulse"></div>
                    <div className="courses-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: '20px' }}>
                        {[1, 2, 3, 4].map(i => <div key={i} className="course-stat-card skeleton-box skeleton-pulse" style={{ height: '150px' }}></div>)}
                    </div>
                </div>
            </div>
        );
    }

    if (error && !data) return <div className="student-error">{error}</div>;

    const studentInfo = data?.student || student;
    const overallAttendance = data?.overallAttendance || '0.00';
    const courses = data?.courses || [];

    return (
        <div className="student-dashboard">
            <header className="student-dash-header">
                <div className="profile-section">
                    <div className="avatar">
                        {studentInfo.name.charAt(0)}
                    </div>
                    <div className="profile-info">
                        <h2>{studentInfo.name}</h2>
                        <span className="roll-no">{studentInfo.rollNumber}</span>
                        <span className="dept-info">{studentInfo.department} • {studentInfo.year} Year • Sec {studentInfo.section}</span>
                    </div>
                </div>
                <div className="overall-attendance-mid">
                    <div className="attendance-text">
                        <h3>Overall Attendance</h3>
                        <div className="status-message">
                            {parseFloat(overallAttendance) < 75
                                ? <span className="danger">Attendance is critically low!</span>
                                : <span className="success">You're doing great!</span>}
                        </div>
                    </div>
                    <div className="attendance-chart">
                        <div className="attendance-ring">
                            <svg viewBox="0 0 36 36" className="circular-chart">
                                <path className="circle-bg"
                                    d="M18 2.0845
                                    a 15.9155 15.9155 0 0 1 0 31.831
                                    a 15.9155 15.9155 0 0 1 0 -31.831"
                                />
                                <path className="circle"
                                    strokeDasharray={`${overallAttendance}, 100`}
                                    d="M18 2.0845
                                    a 15.9155 15.9155 0 0 1 0 31.831
                                    a 15.9155 15.9155 0 0 1 0 -31.831"
                                    style={{ stroke: overallAttendance < 75 ? '#ff4d4d' : '#00f2fe' }}
                                />
                                <text x="18" y="20.35" className="percentage-text">{overallAttendance}%</text>
                            </svg>
                        </div>
                    </div>
                </div>
                <div className="header-actions">
                    {loading && data && (
                        <div className="refresh-indicator">
                            <span className="refresh-dot"></span>
                            Updating...
                        </div>
                    )}
                    <div className="action-buttons">
                        <button
                            className="mark-att-btn"
                            onClick={onMarkAttendance}
                        >
                            Mark Attendance
                        </button>
                        <button className="logout-btn" onClick={onLogout}>Logout</button>
                    </div>
                </div>
            </header>

            <div className="dashboard-content">
                {/* Course List */}
                <div className="courses-section">
                    <h3>My Subject Attendance</h3>

                    {error && (
                        <div className="dashboard-inline-error">
                            <span className="error-icon">⚠️</span>
                            <span className="error-msg">{error}</span>
                            <button className="retry-small" onClick={fetchDashboard}>Retry</button>
                        </div>
                    )}

                    <div className="courses-grid">
                        {courses.length > 0 ? (
                            courses.map(course => (
                                <div key={course.course_id} className="course-stat-card">
                                    <div className="course-header">
                                        <h4>{course.course_name}</h4>
                                    </div>

                                    <div className="attendance-bar-container">
                                        <div className="bar-label">
                                            <span>Attendance</span>
                                            <span className={parseFloat(course.attendance_percentage) < 75 ? 'low' : 'good'}>
                                                {course.attendance_percentage}%
                                            </span>
                                        </div>
                                        <div className="progress-track">
                                            <div
                                                className={`progress-fill ${parseFloat(course.attendance_percentage) < 75 ? 'danger-fill' : 'success-fill'}`}
                                                style={{ width: `${course.attendance_percentage}%` }}
                                            ></div>
                                        </div>
                                    </div>

                                    <div className="session-stats">
                                        <div className="stat-box">
                                            <span className="label">Total</span>
                                            <span className="value">{course.total_sessions}</span>
                                        </div>
                                        <div className="stat-box">
                                            <span className="label">Attended</span>
                                            <span className="value">{course.attended_sessions}</span>
                                        </div>
                                        <div className="stat-box">
                                            <span className="label">Missed</span>
                                            <span className="value missed">{course.total_sessions - course.attended_sessions}</span>
                                        </div>
                                    </div>
                                </div>
                            ))
                        ) : !loading && !error && (
                            <div className="empty-courses">
                                <p>No enrolled courses found for your profile.</p>
                                <p className="hint">If you are a new student, please wait for faculty to start sessions.</p>
                            </div>
                        )}
                    </div>
                </div>


                {/* Weekly Timetable View (Fixed Schedule) */}
                <div className="courses-section">
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <h3>Weekly Timetable</h3>
                    </div>
                    <div className="timetable-wrapper-dash">
                        <table className="timetable-grid-dash">
                            <thead>
                                <tr>
                                    <th>Day/Prd</th>
                                    {periods.map(p => <th key={p}>{p}</th>)}
                                </tr>
                            </thead>
                            <tbody>
                                {days.map(day => (
                                    <tr key={day}>
                                        <td className="day-header-dash">{day.substring(0, 3)}</td>
                                        {periods.map(p => {
                                            const key = `${day}-${p}`;
                                            const courseId = schedule[key]; // Text from DEFAULT_SCHEDULE
                                            const course = data && data.courses ? data.courses.find(c => c.course_id === courseId) : null;
                                            const displayText = course ? course.course_name : courseId;

                                            return (
                                                <td key={key} className={displayText ? 'filled-slot-dash' : 'empty-slot-dash'}>
                                                    {displayText ? (
                                                        <div className="slot-content-dash" title={displayText}>
                                                            <span className="slot-code-dash">{displayText}</span>
                                                        </div>
                                                    ) : <span className="dash-placeholder">-</span>}
                                                </td>
                                            );
                                        })}
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                </div>
            </div>
        </div>
    );
};

export default StudentDashboard;
