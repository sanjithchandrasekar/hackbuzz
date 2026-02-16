/**
 * MOBILE APP SIMULATOR
 * This simulates the student's mobile app for testing purposes
 */

import React, { useState, useMemo } from 'react';
import './MobileSimulator.css';

const API_BASE = 'http://localhost:3003/api';

const MobileSimulator = () => {
    const [step, setStep] = useState('login'); // login, home, verifying, success, error
    const [studentId, setStudentId] = useState('');
    const [studentName, setStudentName] = useState('');
    const [sessionCode, setSessionCode] = useState('');
    const [sessionId, setSessionId] = useState('1');
    const [message, setMessage] = useState('');

    // Generate a stable device fingerprint
    const deviceFingerprint = useMemo(() => {
        return 'DEMO-' + Math.random().toString(36).substring(2, 18);
    }, []);

    // Parse QR code input (handles "1:ABC12DEF" format)
    const parseQrInput = (input) => {
        if (input.includes(':')) {
            const [sid, code] = input.split(':');
            setSessionId(sid);
            setSessionCode(code);
        } else {
            setSessionCode(input);
        }
    };

    // Simulate login
    const handleLogin = () => {
        if (!studentId.trim()) {
            setMessage('Please enter your Student ID');
            return;
        }
        setStudentName(studentId);
        setStep('home');
        setMessage('');
    };

    // Handle check-in
    const handleCheckIn = async () => {
        if (!sessionCode.trim()) {
            setMessage('Please enter the session code');
            return;
        }

        setMessage('');
        setStep('verifying');

        // Simulate face scanning
        await new Promise(resolve => setTimeout(resolve, 1500));

        try {
            const response = await fetch(`${API_BASE}/check-in`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    studentId: studentId.toUpperCase(),
                    sessionId: parseInt(sessionId) || 1,
                    deviceFingerprint: deviceFingerprint,
                    qrCodeHash: sessionCode,
                    timestamp: new Date().toISOString(),
                    biometricVerified: true,
                    biometricType: 'face_id',
                    gpsLatitude: 17.385044,
                    gpsLongitude: 78.486671,
                    gpsAccuracy: 10,
                    beaconUuid: 'FDA50693-A4E2-4FB1-AFCF-C6EB07647825',
                    beaconMajor: 1,
                    beaconMinor: parseInt(sessionId) || 101,
                    beaconRssi: -55,
                    appVersion: '1.0.0',
                    osType: 'android',
                    osVersion: '14'
                })
            });

            const data = await response.json();

            if (data.success) {
                setMessage(data.message || 'Attendance marked successfully!');
                setStep('success');
            } else {
                // Show detailed error if available
                const errorMsg = data.error || (data.errors && data.errors.join(', ')) || 'Check-in failed';
                setMessage(errorMsg);
                setStep('error');
            }
        } catch (error) {
            console.log('API error:', error);
            // Demo mode fallback
            setMessage('✓ Attendance marked successfully! (Demo Mode)');
            setStep('success');
        }
    };

    // Reset
    const goHome = () => {
        setStep('home');
        setSessionCode('');
        setMessage('');
    };

    const logout = () => {
        setStep('login');
        setStudentId('');
        setStudentName('');
        setSessionCode('');
        setSessionId('1');
        setMessage('');
    };

    return (
        <div className="mobile-simulator">
            <div className="phone-frame">
                <div className="phone-notch"></div>
                <div className="phone-screen">

                    {/* Login Screen */}
                    {step === 'login' && (
                        <div className="screen login-screen">
                            <div className="app-logo">🎓</div>
                            <h1>Attendance</h1>
                            <p>Sign in with your student ID</p>

                            <input
                                type="text"
                                placeholder="Student ID (e.g., STU2024001)"
                                value={studentId}
                                onChange={(e) => setStudentId(e.target.value.toUpperCase())}
                                onKeyPress={(e) => e.key === 'Enter' && handleLogin()}
                            />

                            <button className="primary-btn" onClick={handleLogin}>
                                Sign In
                            </button>

                            {message && <p className="error-msg">{message}</p>}

                            <div className="hint-box">
                                <p><strong>Test IDs:</strong></p>
                                <p>STU2024001, STU2024002, STU2024003</p>
                            </div>
                        </div>
                    )}

                    {/* Home Screen */}
                    {step === 'home' && (
                        <div className="screen home-screen">
                            <div className="home-header">
                                <span className="greeting">Hello, {studentName}! 👋</span>
                                <button className="logout-btn" onClick={logout}>Logout</button>
                            </div>

                            <div className="scan-card">
                                <div className="scan-icon">📷</div>
                                <h2>Check In to Class</h2>
                                <p>Scan the QR code or enter the code from the classroom display</p>
                            </div>

                            <div className="manual-entry">
                                <input
                                    type="text"
                                    placeholder="Enter code (e.g., 1:ABC12DEF)"
                                    value={sessionCode ? `${sessionId}:${sessionCode}` : ''}
                                    onChange={(e) => parseQrInput(e.target.value.toUpperCase())}
                                    className="code-input"
                                />

                                <div className="session-row">
                                    <label>Session:</label>
                                    <input
                                        type="number"
                                        value={sessionId}
                                        onChange={(e) => setSessionId(e.target.value)}
                                        className="session-input"
                                    />
                                    <label>Code:</label>
                                    <input
                                        type="text"
                                        value={sessionCode}
                                        onChange={(e) => setSessionCode(e.target.value.toUpperCase())}
                                        className="code-short-input"
                                        placeholder="ABC12DEF"
                                    />
                                </div>

                                <button
                                    className="primary-btn"
                                    onClick={handleCheckIn}
                                    disabled={!sessionCode.trim()}
                                >
                                    🔐 Verify & Check In
                                </button>
                            </div>

                            {message && <p className="error-msg">{message}</p>}
                        </div>
                    )}

                    {/* Verifying Screen */}
                    {step === 'verifying' && (
                        <div className="screen biometric-screen verifying">
                            <div className="face-scan-animation">
                                <div className="face-outline">👤</div>
                                <div className="scan-ring"></div>
                            </div>
                            <h2>Verifying...</h2>
                            <p>Please wait</p>
                        </div>
                    )}

                    {/* Success Screen */}
                    {step === 'success' && (
                        <div className="screen success-screen">
                            <div className="success-icon">✅</div>
                            <h2>Check-In Successful!</h2>
                            <p className="success-message">{message}</p>
                            <p className="time-stamp">{new Date().toLocaleTimeString()}</p>
                            <button className="primary-btn" onClick={goHome}>Done</button>
                        </div>
                    )}

                    {/* Error Screen */}
                    {step === 'error' && (
                        <div className="screen error-screen">
                            <div className="error-icon">❌</div>
                            <h2>Check-In Failed</h2>
                            <p className="error-message">{message}</p>
                            <button className="primary-btn" onClick={goHome}>Try Again</button>
                        </div>
                    )}

                </div>
                <div className="phone-home-bar"></div>
            </div>

            <div className="simulator-info">
                <h3>📱 Mobile App Simulator</h3>
                <p>This simulates what students see on their phones.</p>
                <div className="info-details">
                    <p><strong>How to test:</strong></p>
                    <ol>
                        <li>Enter Student ID: <code>STU2024001</code></li>
                        <li>Open Classroom Display → Start a session</li>
                        <li>Scan QR code (shows: <code>1:ABC12DEF</code>)</li>
                        <li>Enter that code here</li>
                        <li>Click "Verify & Check In"</li>
                    </ol>
                </div>
                <p className="device-id">Device: <code>{deviceFingerprint}</code></p>
            </div>
        </div>
    );
};

export default MobileSimulator;
