import React, { useState, useEffect } from 'react';
import './StudentTimetableSetup.css';
import API_BASE from '../config/api';



const StudentTimetableSetup = ({ student, onComplete }) => {
    const [courses, setCourses] = useState([]);
    const [selectedCourses, setSelectedCourses] = useState([]);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState('');

    // Timetable State
    const [schedule, setSchedule] = useState({});
    const [activePaintCourse, setActivePaintCourse] = useState(null);
    const days = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
    const periods = [1, 2, 3, 4, 5, 6, 7];

    // Add Course State
    const [addingCourse, setAddingCourse] = useState(false);
    const [newCourseName, setNewCourseName] = useState('');
    const [newCourseCode, setNewCourseCode] = useState('');
    const [addingError, setAddingError] = useState('');

    useEffect(() => {
        fetchCourses();
        fetchSchedule();
    }, []);

    const fetchCourses = async () => {
        try {
            const res = await fetch(`${API_BASE}/courses`);
            const data = await res.json();
            if (data.success) {
                setCourses(data.courses);
            } else {
                setError('Failed to load courses');
            }
        } catch (err) {
            setError('Connection error');
        } finally {
            setLoading(false);
        }
    };

    const fetchSchedule = async () => {
        try {
            const res = await fetch(`${API_BASE}/student/${student.studentId}/schedule`);
            const data = await res.json();
            if (data.success) {
                const newSched = {};
                data.schedule.forEach(item => {
                    newSched[`${item.day}-${item.period}`] = item.course_id;
                });
                setSchedule(newSched);
            }
        } catch (e) { }
    };

    const toggleCourse = (id) => {
        if (selectedCourses.includes(id)) {
            if (activePaintCourse === id) {
                // Deselect
                setSelectedCourses(selectedCourses.filter(cid => cid !== id));
                setActivePaintCourse(null);
            } else {
                // Just make active for painting
                setActivePaintCourse(id);
            }
        } else {
            setSelectedCourses([...selectedCourses, id]);
            setActivePaintCourse(id);
        }
    };

    const handleCellClick = async (day, period) => {
        if (!activePaintCourse) {
            // Check if slot has content, if so clear it?
            // Optional: Click to clear
            return;
        }

        const key = `${day}-${period}`;

        // Optimistic UI Update
        const newSched = { ...schedule, [key]: activePaintCourse };
        setSchedule(newSched);

        // API Call
        const course = courses.find(c => c.course_id === activePaintCourse);
        try {
            await fetch(`${API_BASE}/student/schedule`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    studentId: student.studentId,
                    day, period,
                    courseId: activePaintCourse,
                    courseName: course?.course_name || ''
                })
            });
        } catch (e) {
            console.error(e);
        }
    };

    const handleClearCell = async (e, day, period) => {
        e.stopPropagation(); // prevent Paint
        const key = `${day}-${period}`;
        const newSched = { ...schedule };
        delete newSched[key];
        setSchedule(newSched);

        try {
            await fetch(`${API_BASE}/student/schedule`, {
                method: 'DELETE',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ studentId: student.studentId, day, period })
            });
        } catch (e) { }
    };

    const handleAddCourse = async () => {
        if (!newCourseName || !newCourseCode) {
            setAddingError('Both Name and Code are required');
            return;
        }
        setAddingError('');

        try {
            const res = await fetch(`${API_BASE}/courses`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    courseId: newCourseCode.toUpperCase(),
                    courseName: newCourseName,
                    department: student.department || 'General'
                })
            });

            const data = await res.json();

            if (data.success) {
                setAddingCourse(false);
                const newCode = newCourseCode.toUpperCase();
                setNewCourseName('');
                setNewCourseCode('');

                await fetchCourses();
                if (!selectedCourses.includes(newCode)) {
                    setSelectedCourses(prev => [...prev, newCode]);
                    setActivePaintCourse(newCode);
                }
            } else {
                setAddingError(data.error || 'Failed to add course');
            }
        } catch (err) {
            setAddingError('Connection error');
        }
    };

    const handleSave = async () => {
        if (selectedCourses.length === 0) {
            setError('Please select at least one course');
            return;
        }

        setSaving(true);
        try {
            const res = await fetch(`${API_BASE}/student/enroll`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    studentId: student.studentId,
                    courseIds: selectedCourses
                })
            });

            const data = await res.json();
            if (data.success) {
                onComplete();
            } else {
                setError(data.error || 'Enrollment failed');
            }
        } catch (err) {
            setError('Connection error');
        } finally {
            setSaving(false);
        }
    };

    if (loading) return <div className="student-setup-loading">Loading courses...</div>;

    return (
        <div className="timetable-setup-container">
            <div className="setup-card">
                <div className="setup-header">
                    <h2>📅 Set Up Your Timetable</h2>
                    <p>Select a subject (Brush) and click on the Grid slots to assign it.</p>
                </div>

                {error && <div className="error-banner">{error}</div>}

                {/* Course Selection / Palette */}
                <div className="course-grid">
                    {courses.map(course => (
                        <div
                            key={course.course_id}
                            className={`course-card-select ${selectedCourses.includes(course.course_id) ? 'selected' : ''} ${activePaintCourse === course.course_id ? 'active-paint' : ''}`}
                            onClick={() => toggleCourse(course.course_id)}
                        >
                            <div className="selection-indicator">
                                {activePaintCourse === course.course_id ? '🖊️ Painting' : (selectedCourses.includes(course.course_id) ? 'Selected' : 'Select')}
                            </div>
                            <h3>{course.course_name}</h3>
                            <div className="course-meta">
                                <span className="code">{course.course_id}</span>
                                <span className="credits">{course.credits} Credits</span>
                            </div>
                        </div>
                    ))}
                </div>

                {/* Timetable Grid */}
                <div className="timetable-grid-section">
                    <h3 className="section-title">Weekly Schedule</h3>
                    <div className="timetable-wrapper">
                        <table className="timetable-grid">
                            <thead>
                                <tr>
                                    <th>Day / Period</th>
                                    {periods.map(p => <th key={p}>{p}</th>)}
                                </tr>
                            </thead>
                            <tbody>
                                {days.map(day => (
                                    <tr key={day}>
                                        <td className="day-header">{day}</td>
                                        {periods.map(p => {
                                            const key = `${day}-${p}`;
                                            const courseId = schedule[key];
                                            const course = courses.find(c => c.course_id === courseId);
                                            return (
                                                <td
                                                    key={key}
                                                    onClick={() => handleCellClick(day, p)}
                                                    className={`time-slot ${course ? 'filled-slot' : 'empty-slot'}`}
                                                >
                                                    {course ? (
                                                        <div className="slot-content">
                                                            <span className="slot-code">{course.course_id}</span>
                                                            <button className="clear-slot-btn" onClick={(e) => handleClearCell(e, day, p)}>×</button>
                                                        </div>
                                                    ) : ''}
                                                </td>
                                            );
                                        })}
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                </div>

                {/* Add Missing Course Section */}
                <div className="add-missing-course">
                    {!addingCourse ? (
                        <button className="text-btn-add" onClick={() => setAddingCourse(true)}>
                            + Can't find your subject? Add it here
                        </button>
                    ) : (
                        <div className="add-course-form">
                            <h4>Add New Subject</h4>
                            <div className="form-row">
                                <input
                                    type="text"
                                    placeholder="Course Code (e.g. MA101)"
                                    value={newCourseCode}
                                    onChange={e => setNewCourseCode(e.target.value)}
                                    className="setup-input"
                                />
                                <input
                                    type="text"
                                    placeholder="Subject Name (e.g. Mathematics)"
                                    value={newCourseName}
                                    onChange={e => setNewCourseName(e.target.value)}
                                    className="setup-input"
                                />
                            </div>
                            {addingError && <div className="error-small">{addingError}</div>}
                            <div className="form-actions-inline">
                                <button className="add-btn-small" onClick={handleAddCourse}>Add & Select</button>
                                <button className="cancel-btn-small" onClick={() => setAddingCourse(false)}>Cancel</button>
                            </div>
                        </div>
                    )}
                </div>

                <div className="setup-actions">
                    <div className="selection-count">
                        {selectedCourses.length} courses selected
                    </div>
                    <button className="save-btn" onClick={handleSave} disabled={saving || selectedCourses.length === 0}>
                        {saving ? 'Saving...' : 'Save & Continue →'}
                    </button>
                </div>
            </div>
        </div>
    );
};

export default StudentTimetableSetup;
