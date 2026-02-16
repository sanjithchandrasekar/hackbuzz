import React, { useEffect, useState } from 'react';
import './StudentDashboard.css';
import API_BASE from '../config/api';

const StudentDashboard = ({ student, onLogout, onMarkAttendance, onEditTimetable }) => {
    const [data, setData] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [schedule, setSchedule] = useState({});
    const days = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
    const periods = [1, 2, 3, 4, 5, 6, 7];

    useEffect(() => {
        const fetchDashboard = async () => {
            try {
                const res = await fetch(`${API_BASE}/student/${student.studentId}/dashboard`);
                const result = await res.json();
                if (result.success) {
                    // Set Timetable from Backend
                    if (result.timetable && Object.keys(result.timetable).length > 0) {
                        setSchedule(result.timetable);
                    }

                    // Normalize course names to match Timetable
                    const getShortName = (name) => {
                        const n = name ? name.toUpperCase() : '';
                        if (n.includes('LAB')) {
                            if (n.includes('DATA') || n.includes('DBMS')) return 'DBMS LAB';
                            if (n.includes('FULL') || n.includes('FSD')) return 'FSD LAB';
                            if (n.includes('PERS') || n.includes('PPF')) return 'PPF LAB';
                            if (n.includes('CS') || n.includes('CASE')) return 'CS LAB';
                            return name;
                        }
                        if (n.includes('FULL') || n.includes('FSD')) return 'FSD';
                        if (n.includes('DATA') || n.includes('DBMS')) return 'DBMS';
                        if (n.includes('ALGO') || n.includes('DESIGN') || n.includes('DAA')) return 'DAA';
                        if (n.includes('OPERATING') || n.includes('OS')) return 'OS';
                        if (n.includes('PERS') || n.includes('PPF')) return 'PPF';
                        // PST - I logic adjusted to match timetable
                        if (n.includes('SKILL') || n.includes('PST')) return 'PST - I';
                        if (n.includes('MICRO') || n.includes('MP')) return 'MP';
                        if (n.includes('DIGITAL') || n.includes('DMP')) return 'DMP';
                        if (n.includes('SPD')) return 'SPD';
                        if (n.includes('COUNS')) return 'COUNS';
                        if (n.includes('LIB')) return 'LIB';
                        return name;
                    };

                    const mappedCourses = result.courses.map(c => ({
                        ...c,
                        course_name: getShortName(c.course_name)
                    }));

                    // Merge duplicates (Group by course_name)
                    const mergedMap = {};
                    mappedCourses.forEach(c => {
                        const name = c.course_name;
                        if (!mergedMap[name]) {
                            mergedMap[name] = { ...c };
                        } else {
                            mergedMap[name].total_sessions += c.total_sessions;
                            mergedMap[name].attended_sessions += c.attended_sessions;
                            // Append ID if different to show it's merged
                            if (!mergedMap[name].course_id.includes(c.course_id)) {
                                mergedMap[name].course_id += ` / ${c.course_id}`;
                            }
                        }
                    });

                    // Ensure ALL timetable subjects are present
                    const EXPECTED_SUBJECTS = [
                        'FSD', 'DBMS LAB', 'SPD', 'COUNS', 'LIB',
                        'DAA', 'PPF', 'PST - I', 'DBMS', 'OS',
                        'PPF LAB', 'CS LAB', 'MP', 'DMP'
                    ];

                    EXPECTED_SUBJECTS.forEach(subj => {
                        if (!mergedMap[subj]) {
                            mergedMap[subj] = {
                                course_id: '-', // Placeholder
                                course_name: subj,
                                total_sessions: 0,
                                attended_sessions: 0
                            };
                        }
                    });

                    // Recalculate percentages
                    const finalCourses = Object.values(mergedMap).map(c => {
                        const total = c.total_sessions;
                        const attended = c.attended_sessions;
                        const pct = total === 0 ? 0 : ((attended / total) * 100).toFixed(2);
                        return { ...c, attendance_percentage: pct };
                    });

                    setData({ ...result, courses: finalCourses });
                } else {
                    setError('Failed to load dashboard');
                }
            } catch (err) {
                setError('Connection error');
            } finally {
                setLoading(false);
            }
        };

        fetchDashboard();

        // Auto-refresh dashboard every 10 seconds to pick up new attendance
        const refreshInterval = setInterval(fetchDashboard, 10000);
        return () => clearInterval(refreshInterval);
    }, [student.studentId]);

    if (loading) return <div className="student-loading">Loading Dashboard...</div>;
    if (error) return <div className="student-error">{error}</div>;

    const { student: studentInfo, overallAttendance, courses } = data;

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
                <div className="header-actions" style={{ display: 'flex', gap: '15px' }}>
                    <button
                        className="mark-att-btn"
                        onClick={onMarkAttendance}
                        style={{
                            background: 'linear-gradient(45deg, #00f2fe, #4facfe)',
                            color: '#fff',
                            border: 'none',
                            padding: '10px 20px',
                            borderRadius: '8px',
                            cursor: 'pointer',
                            fontWeight: '600',
                            display: 'flex',
                            alignItems: 'center',
                            gap: '8px',
                            boxShadow: '0 4px 15px rgba(0, 242, 254, 0.3)'
                        }}
                    >
                        <span>📡</span> Mark Attendance
                    </button>
                    <button className="logout-btn" onClick={onLogout}>Logout</button>
                </div>
            </header>

            <div className="dashboard-content">
                {/* Overall Stats */}
                <div className="overall-stat-card">
                    <h3>Overall Attendance</h3>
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
                    <div className="status-message">
                        {parseFloat(overallAttendance) < 75
                            ? <span className="danger">⚠️ Attendance is critically low!</span>
                            : <span className="success">✨ You're doing great!</span>}
                    </div>
                </div>

                {/* Course List */}
                <div className="courses-section">
                    <h3>My Subject Attendance</h3>
                    <div className="courses-grid">
                        {courses.map(course => (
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
                        ))}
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
