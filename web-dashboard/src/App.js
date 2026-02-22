import React, { useState, useEffect, lazy, Suspense } from 'react';
import './App.css';

// Lazy load components for performance
const Dashboard = lazy(() => import('./pages/Dashboard'));
const ClassroomDisplay = lazy(() => import('./pages/ClassroomDisplay'));
const MobileSimulator = lazy(() => import('./pages/MobileSimulator'));
const MobileCheckin = lazy(() => import('./pages/MobileCheckin'));
const AdminLogin = lazy(() => import('./pages/AdminLogin'));
const StudentLogin = lazy(() => import('./pages/StudentLogin'));
const StudentTimetableSetup = lazy(() => import('./pages/StudentTimetableSetup'));
const StudentDashboard = lazy(() => import('./pages/StudentDashboard'));
const MarkAttendance = lazy(() => import('./pages/MarkAttendance'));
const CreateStudent = lazy(() => import('./pages/CreateStudent'));
const CreateFaculty = lazy(() => import('./pages/CreateFaculty'));
const FacultyLogin = lazy(() => import('./pages/FacultyLogin'));
const FacultyDashboard = lazy(() => import('./pages/FacultyDashboard'));

// Premium Loading Component
const LoadingFallback = () => (
    <div className="loading-screen" style={{
        height: '100vh',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'center',
        alignItems: 'center',
        background: '#0a0b10',
        color: 'white',
        fontFamily: "'Rajdhani', sans-serif"
    }}>
        <div className="loader-ring"></div>
        <p style={{ marginTop: '20px', letterSpacing: '2px', fontWeight: '600' }}>INITIALIZING SYSTEM...</p>
    </div>
);

/**
 * Main App Component with simple routing
 */
function App() {
    const [currentPage, setCurrentPage] = useState('home');
    const [isAdminLoggedIn, setIsAdminLoggedIn] = useState(false);
    const [checkinParams, setCheckinParams] = useState(null);
    const [studentUser, setStudentUser] = useState(null);
    const [facultyUser, setFacultyUser] = useState(null);
    const [isStudentNew, setIsStudentNew] = useState(false);

    // Check URL for checkin route on load
    useEffect(() => {
        const checkRoute = () => {
            const url = new URL(window.location.href);
            const pathname = url.pathname;

            // Check if this is a check-in URL (from QR scan)
            if (pathname === '/checkin' || url.searchParams.has('s')) {
                const sessionId = url.searchParams.get('s');
                const code = url.searchParams.get('c');
                const hash = url.searchParams.get('h');

                if (sessionId && code) {
                    setCheckinParams({ sessionId, code, hash });
                    setCurrentPage('checkin');
                    return;
                }
            }

            // Check hash-based routing
            const hash = window.location.hash.replace('#', '');
            if (hash) {
                setCurrentPage(hash);
            }
        };

        checkRoute();
        window.addEventListener('hashchange', checkRoute);
        return () => window.removeEventListener('hashchange', checkRoute);
    }, []);

    const handleAdminClick = () => {
        if (isAdminLoggedIn) {
            setCurrentPage('dashboard');
        } else {
            setCurrentPage('admin-login');
        }
    };

    const handleLoginSuccess = () => {
        setIsAdminLoggedIn(true);
        setCurrentPage('dashboard');
    };

    // Wrap all conditional returns in Suspense for code splitting
    const renderContent = () => {
        // Mobile Check-in page (from QR scan)
        if (currentPage === 'checkin' && checkinParams) {
            return (
                <MobileCheckin
                    sessionId={checkinParams.sessionId}
                    code={checkinParams.code}
                    hash={checkinParams.hash}
                />
            );
        }

        // Admin Login Page
        if (currentPage === 'admin-login') {
            return (
                <AdminLogin
                    onLogin={handleLoginSuccess}
                    onBack={() => setCurrentPage('home')}
                />
            );
        }

        // Student Flow
        if (currentPage === 'student' || currentPage === 'mark-attendance' || currentPage === 'edit-timetable') {
            if (!studentUser) {
                return (
                    <StudentLogin
                        onLogin={(data) => {
                            setStudentUser(data.student);
                            setIsStudentNew(data.isFirstTime);
                        }}
                        onBack={() => setCurrentPage('home')}
                    />
                );
            }
            // Direct to dashboard (Skip Timetable Setup)
            if (currentPage === 'mark-attendance') {
                return (
                    <MarkAttendance
                        student={studentUser}
                        onBack={() => setCurrentPage('student')}
                    />
                );
            }
            return (
                <StudentDashboard
                    student={studentUser}
                    onMarkAttendance={() => setCurrentPage('mark-attendance')}
                    onLogout={() => {
                        setStudentUser(null);
                        setCurrentPage('home');
                    }}
                />
            );
        }

        // Faculty Flow
        if (currentPage === 'faculty') {
            if (!facultyUser) {
                return (
                    <FacultyLogin
                        onLogin={(user) => setFacultyUser(user)}
                        onBack={() => setCurrentPage('home')}
                    />
                );
            }
            return <FacultyDashboard faculty={facultyUser} onLogout={() => { setFacultyUser(null); setCurrentPage('home'); }} />;
        }

        // // Home page
        // if (currentPage === 'home') {
        //     return (
        //         <div className="home-page">
        //             <div className="home-container">
        //                 <h1>Attendance System</h1>
        //                 <p className="subtitle">Select your role to continue</p>

        //                 <div className="role-cards">
        //                     <div className="role-card" onClick={handleAdminClick}>
        //                         <div className="role-icon"></div>
        //                         <h2>Admin</h2>
        //                         <p>Manage users, view reports, and system settings</p>
        //                         <button className="role-btn">Enter as Admin</button>
        //                     </div>

        //                     <div className="role-card" onClick={() => setCurrentPage('student')}>
        //                         <div className="role-icon"></div>
        //                         <h2>Student</h2>
        //                         <p>Check attendance, view history, and stats</p>
        //                         <button className="role-btn mobile-btn">Enter as Student</button>
        //                     </div>

        //                     <div className="role-card" onClick={() => setCurrentPage('faculty')}>
        //                         <div className="role-icon"></div>
        //                         <h2>Faculty</h2>
        //                         <p>Start sessions and manage classroom display</p>
        //                         <button className="role-btn classroom-btn">Enter as Faculty</button>
        //                     </div>
        //                 </div>
        //             </div>
        //         </div>
        //     );
        // }

        // Home Page (Fintech Redesign)
        if (currentPage === 'home') {
            return (
                <div className="home-page">
                    <div className="home-overlay"></div>

                    <div className="home-container">
                        <div className="home-header">
                            <h1 class="landing-title">KEC Campus - <span>Attendance Intelligence</span></h1>
                            <p className="home-subtitle">
                                Secure. Real-time. Role-based access.
                            </p>
                        </div>

                        <div className="role-cards">
                            <div
                                className="role-card admin-card"
                                onClick={() =>
                                    isAdminLoggedIn
                                        ? setCurrentPage('dashboard')
                                        : setCurrentPage('admin-login')
                                }
                            >
                                <div className="role-accent"></div>
                                <h2>Admin</h2>
                                <p>Manage users, reports, and system control</p>
                                <button className="role-btn">Access Admin</button>
                            </div>

                            <div
                                className="role-card student-card featured"
                                onClick={() => setCurrentPage('student')}
                            >
                                <div className="role-accent"></div>
                                <h2>Student</h2>
                                <p>View attendance analytics and activity history</p>
                                <button className="role-btn">Access Student</button>
                            </div>

                            <div
                                className="role-card faculty-card"
                                onClick={() => setCurrentPage('faculty')}
                            >
                                <div className="role-accent"></div>
                                <h2>Faculty</h2>
                                <p>Launch sessions and manage live classrooms</p>
                                <button className="role-btn">Access Faculty</button>
                            </div>
                        </div>
                    </div>
                </div>
            );
        }

        // Render selected page with back button
        return (
            <div>
                {currentPage !== 'dashboard' && (
                    <button className="back-btn" onClick={() => { setCurrentPage('home'); setIsAdminLoggedIn(false); }}>
                        Back to Home
                    </button>
                )}
                {currentPage === 'dashboard' && <Dashboard onNavigate={setCurrentPage} />}
                {currentPage === 'create-student' && <CreateStudent onBack={() => setCurrentPage('dashboard')} />}
                {currentPage === 'create-faculty' && <CreateFaculty onBack={() => setCurrentPage('dashboard')} />}
                {currentPage === 'classroom' && <ClassroomDisplay />}
                {currentPage === 'mobile' && <MobileSimulator />}
            </div>
        );
    };

    return (
        <Suspense fallback={<LoadingFallback />}>
            <div key={currentPage} className="page-transition">
                {renderContent()}
            </div>
        </Suspense>
    );
}

export default App;
