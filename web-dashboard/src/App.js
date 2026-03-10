import React, { useState, useEffect, lazy, Suspense } from 'react';
import './App.css';
import API_BASE_URL from './config/api';

// Lazy load components for performance
const Dashboard = lazy(() => import('./pages/Dashboard'));
const ClassroomDisplay = lazy(() => import('./pages/ClassroomDisplay'));
const MobileSimulator = lazy(() => import('./pages/MobileSimulator'));
const MobileCheckin = lazy(() => import('./pages/MobileCheckin'));
const StudentTimetableSetup = lazy(() => import('./pages/StudentTimetableSetup'));
const StudentDashboard = lazy(() => import('./pages/StudentDashboard'));
const MarkAttendance = lazy(() => import('./pages/MarkAttendance'));
const CreateStudent = lazy(() => import('./pages/CreateStudent'));
const CreateFaculty = lazy(() => import('./pages/CreateFaculty'));
const FacultyDashboard = lazy(() => import('./pages/FacultyDashboard'));
const AdminLogin = lazy(() => import('./pages/AdminLogin'));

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

    // Login form state
    const [identifier, setIdentifier] = useState('');
    const [password, setPassword] = useState('');
    const [loginLoading, setLoginLoading] = useState(false);
    const [loginError, setLoginError] = useState('');

    // Check URL for checkin route on load
    useEffect(() => {
        const checkRoute = () => {
            const url = new URL(window.location.href);
            const pathname = url.pathname;

            // 1. Check Path-based routing (for separate Admin URL)
            if (pathname === '/admin' || pathname === '/admin/') {
                setIdentifier('admin');
                setCurrentPage('admin-login');
                return;
            }

            // 2. Check if this is a check-in URL (from QR scan)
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

    const handleLogin = async (e) => {
        e.preventDefault();
        setLoginLoading(true);
        setLoginError('');

        try {
            const response = await fetch(`${API_BASE_URL}/auth/unified`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ identifier, password })
            });

            const data = await response.json();

            if (data.success) {
                handleLoginSuccess({ role: data.role, data: data.user, isFirstTime: data.isFirstTime });
                // Reset form
                setIdentifier('');
                setPassword('');
                setLoginError('');
            } else {
                setLoginError(data.error || 'Authentication failed. Please check your credentials.');
            }
        } catch (err) {
            setLoginError('Connection error. Please try again later.');
            console.error('Login error:', err);
        } finally {
            setLoginLoading(false);
        }
    };

    const handleLoginSuccess = (loginData) => {
        const { role, data } = loginData;

        if (role === 'admin') {
            setIsAdminLoggedIn(true);
            setCurrentPage('dashboard');
        } else if (role === 'student') {
            setStudentUser(data);
            setCurrentPage('student-dashboard');
        } else if (role === 'faculty') {
            setFacultyUser(data);
            setCurrentPage('faculty-dashboard');
        }
    };

    const isAdminOnly = currentPage === 'admin-login';

    // Inline login form component
    const renderLoginForm = () => (
        <div className="login-glass-card">
            <div className="login-card-header">
                <h2>Login to Attendance System</h2>
            </div>

            <form className="login-form-unified" onSubmit={handleLogin}>
                <div className="input-box">
                    <label>{isAdminOnly ? 'Admin Username' : 'User Id'}</label>
                    <input
                        type="text"
                        placeholder={isAdminOnly ? "Enter Username" : "Roll No (Student), Name (Faculty)"}
                        value={identifier}
                        onChange={(e) => setIdentifier(e.target.value)}
                        required
                    />
                </div>

                <div className="input-box">
                    <label>Password {identifier.toLowerCase() === 'admin' && <span style={{ color: '#ff4d4d' }}>*</span>}</label>
                    <input
                        type="password"
                        placeholder={identifier.toLowerCase() === 'admin' ? "Enter Admin Password" : "Enter Password"}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                    />
                </div>

                {loginError && <div className="error-message-unified">{loginError}</div>}

                <button type="submit" className="login-submit-btn" disabled={loginLoading}>
                    {loginLoading ? <div className="login-spinner"></div> : 'Sign In'}
                </button>
            </form>
        </div>
    );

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

        // Student Flow
        if (currentPage === 'student-dashboard' || currentPage === 'mark-attendance') {
            if (!studentUser) {
                setCurrentPage('home');
                return null;
            }
            if (currentPage === 'mark-attendance') {
                return (
                    <MarkAttendance
                        student={studentUser}
                        onBack={() => setCurrentPage('student-dashboard')}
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
        if (currentPage === 'faculty-dashboard') {
            if (!facultyUser) {
                setCurrentPage('home');
                return null;
            }
            return <FacultyDashboard faculty={facultyUser} onLogout={() => { setFacultyUser(null); setCurrentPage('home'); }} />;
        }

        // Home Page — Title on left, Login on right
        if (currentPage === 'home' || currentPage === 'admin-login') {
            return (
                <div className="home-page">
                    <div className="home-overlay"></div>

                    <div className="home-split-container">
                        {/* Left Side — Title & Subtitle */}
                        <div className="home-left">
                            <h1 className="landing-title">KEC Campus - <span>Attendance Intelligence</span></h1>
                            <p className="home-subtitle">
                                The future of academic attendance management. Secure, automated, and real-time.
                            </p>
                            {isAdminOnly && (
                                <button
                                    className="back-link-btn"
                                    onClick={() => {
                                        window.history.pushState({}, '', '/');
                                        setIdentifier('');
                                        setPassword('');
                                        setLoginError('');
                                        setCurrentPage('home');
                                    }}
                                >
                                    ← Return to Home
                                </button>
                            )}
                            <div className="home-footer">
                                <p>&copy; 2026 KEC Attendance Intelligence System</p>
                            </div>
                        </div>

                        {/* Right Side — Login Form or Admin biometric login */}
                        <div className="home-right">
                            {currentPage === 'admin-login' ? (
                                <Suspense fallback={<div style={{ padding: 40 }}>Loading admin login…</div>}>
                                    <AdminLogin onLogin={() => { setIsAdminLoggedIn(true); setCurrentPage('dashboard'); }} onBack={() => { window.history.pushState({}, '', '/'); setCurrentPage('home'); }} />
                                </Suspense>
                            ) : (
                                renderLoginForm()
                            )}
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
                {currentPage === 'dashboard' && (
                    <Dashboard
                        onNavigate={(page) => {
                            if (page === 'home') setIsAdminLoggedIn(false);
                            setCurrentPage(page);
                        }}
                    />
                )}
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
