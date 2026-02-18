/**
 * CLASSROOM DISPLAY - Virtual Beacon / QR Code Generator
 * This page runs on the teacher's laptop/classroom projector
 * Displays a rotating QR code that students scan to check in
 */

import React, { useState, useEffect, useCallback } from 'react';
import './ClassroomDisplay.css';
import { API_BASE_URL } from '../config/api';

const API_BASE = API_BASE_URL;

const ClassroomDisplay = () => {
    const [sessions, setSessions] = useState([]);
    const [selectedSession, setSelectedSession] = useState(null);
    const [qrData, setQrData] = useState(null);
    const [timeLeft, setTimeLeft] = useState(60);
    const [isActive, setIsActive] = useState(false);
    const [currentTime, setCurrentTime] = useState(new Date());
    const [checkedInCount, setCheckedInCount] = useState(0);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState(null);

    // Update clock every second
    useEffect(() => {
        const timer = setInterval(() => setCurrentTime(new Date()), 1000);
        return () => clearInterval(timer);
    }, []);

    // Fetch today's sessions
    useEffect(() => {
        fetchTodaySessions();
    }, []);

    const fetchTodaySessions = async () => {
        try {
            const res = await fetch(`${API_BASE}/session/today`);
            const data = await res.json();
            if (data.sessions && data.sessions.length > 0) {
                setSessions(data.sessions);
                setError(null);
            } else {
                // No sessions from API, use fallback
                loadDemoSessions();
            }
        } catch (err) {
            console.error('Failed to fetch sessions:', err);
            setError('Could not connect to backend. Using demo mode.');
            loadDemoSessions();
        }
    };

    const loadDemoSessions = () => {
        setSessions([
            { session_id: 1, course_name: 'Data Structures & Algorithms', start_time: '09:00:00', end_time: '10:00:00', location: 'Room 101' },
            { session_id: 2, course_name: 'Database Management Systems', start_time: '10:00:00', end_time: '11:00:00', location: 'Room 102' },
            { session_id: 3, course_name: 'Operating Systems', start_time: '11:00:00', end_time: '12:00:00', location: 'Room 103' },
        ]);
    };

    // Generate new QR code from backend
    const generateQR = useCallback(async () => {
        if (!selectedSession) return;

        setLoading(true);
        try {
            const res = await fetch(`${API_BASE}/session/${selectedSession.session_id}/generate-qr`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' }
            });
            const data = await res.json();

            if (data.success) {
                setQrData({
                    hash: data.qrHash,
                    shortCode: data.shortCode,
                    qrImage: data.qrImage,
                    generatedAt: new Date(data.generatedAt),
                    sessionId: selectedSession.session_id
                });
                setTimeLeft(data.expiresIn || 60);
                setError(null);
            } else {
                throw new Error(data.error || 'Failed to generate QR');
            }
        } catch (err) {
            console.error('Failed to generate QR:', err);
            setError('Backend not connected. Using demo QR code.');
            // Generate local QR for demo
            const timestamp = Date.now();
            const shortCode = `${selectedSession.session_id}${timestamp.toString(36)}`.toUpperCase().substring(0, 8);
            setQrData({
                hash: shortCode + timestamp.toString(16),
                shortCode: shortCode,
                qrImage: null, // Will show fallback
                generatedAt: new Date(),
                sessionId: selectedSession.session_id
            });
            setTimeLeft(60);
        } finally {
            setLoading(false);
        }
    }, [selectedSession]);

    // Auto-refresh QR every 60 seconds
    useEffect(() => {
        if (!isActive || !selectedSession) return;

        const interval = setInterval(() => {
            setTimeLeft(prev => {
                if (prev <= 1) {
                    generateQR();
                    return 60;
                }
                return prev - 1;
            });
        }, 1000);

        return () => clearInterval(interval);
    }, [isActive, selectedSession, generateQR]);

    // Start attendance for a session
    const startAttendance = async (session) => {
        setSelectedSession(session);
        setIsActive(true);
        setLoading(true);

        // Generate initial QR code
        try {
            const res = await fetch(`${API_BASE}/session/${session.session_id}/generate-qr`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' }
            });
            const data = await res.json();

            if (data.success) {
                setQrData({
                    hash: data.qrHash,
                    shortCode: data.shortCode,
                    qrImage: data.qrImage,
                    generatedAt: new Date(data.generatedAt),
                    sessionId: session.session_id
                });
                setTimeLeft(data.expiresIn || 60);
                setError(null);
            } else {
                throw new Error('Failed to generate QR');
            }
        } catch (err) {
            console.error('QR generation failed:', err);
            setError('Backend not connected. Using demo mode.');
            // Demo fallback
            const timestamp = Date.now();
            const shortCode = `${session.session_id}${timestamp.toString(36)}`.toUpperCase().substring(0, 8);
            setQrData({
                hash: shortCode + timestamp.toString(16),
                shortCode: shortCode,
                qrImage: null,
                generatedAt: new Date(),
                sessionId: session.session_id
            });
            setTimeLeft(60);
        } finally {
            setLoading(false);
        }
    };

    // Stop attendance
    const stopAttendance = () => {
        setIsActive(false);
        setSelectedSession(null);
        setQrData(null);
        setCheckedInCount(0);
        setError(null);
    };

    // Format time display
    const formatTime = (timeStr) => {
        if (!timeStr) return '';
        const parts = timeStr.split(':');
        const hour = parseInt(parts[0], 10);
        const minute = parts[1];
        const ampm = hour >= 12 ? 'PM' : 'AM';
        const hour12 = hour % 12 || 12;
        return `${hour12}:${minute} ${ampm}`;
    };

    // Session selection screen
    if (!isActive) {
        return (
            <div className="classroom-display setup-mode">
                <div className="header">
                    <h1>Attendance System</h1>
                    <p className="subtitle">Select a class session to begin attendance</p>
                    <div className="current-time">
                        {currentTime.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                    </div>
                </div>

                {error && <div className="error-banner">{error}</div>}

                <div className="sessions-grid">
                    {sessions.map(session => (
                        <div key={session.session_id} className="session-card" onClick={() => startAttendance(session)}>
                            <div className="session-icon"></div>
                            <h3>{session.course_name}</h3>
                            <p className="session-time">
                                {formatTime(session.start_time)} - {formatTime(session.end_time)}
                            </p>
                            <p className="session-location">Location: {session.location || 'Room TBD'}</p>
                            <button className="start-btn">Start Attendance</button>
                        </div>
                    ))}
                </div>

                <div className="demo-note">
                    <p><strong>Virtual Beacon Mode:</strong> Your laptop broadcasts the attendance code. Students scan the QR code to check in.</p>
                </div>
            </div>
        );
    }

    // Active attendance screen with QR code
    return (
        <div className="classroom-display active-mode">
            {/* Header */}
            <div className="active-header">
                <div className="session-info">
                    <h1>{selectedSession.course_name}</h1>
                    <p>
                        {formatTime(selectedSession.start_time)} - {formatTime(selectedSession.end_time)} |
                        {selectedSession.location || 'Room TBD'}
                    </p>
                </div>
                <div className="live-badge">
                    <span className="pulse"></span>
                    LIVE
                </div>
                <button className="stop-btn" onClick={stopAttendance}>End Session</button>
            </div>

            {error && <div className="error-banner">{error}</div>}

            {/* Main content */}
            <div className="qr-container">
                <div className="qr-box">
                    {loading && <div className="loading-spinner">Loading...</div>}

                    {!loading && qrData && qrData.qrImage && (
                        <img
                            src={qrData.qrImage}
                            alt="QR Code for attendance"
                            className="qr-image"
                        />
                    )}

                    {!loading && qrData && !qrData.qrImage && (
                        <div className="fallback-qr">
                            <div className="fallback-code">{qrData.shortCode}</div>
                            <p>Enter this code manually</p>
                        </div>
                    )}

                    <div className="qr-timer">
                        <div className="timer-bar" style={{ width: `${(timeLeft / 60) * 100}%` }}></div>
                    </div>
                    <p className="refresh-text">Refreshes in {timeLeft}s</p>
                </div>

                <div className="instructions">
                    <h2>Check In Now</h2>
                    <ol>
                        <li>Open the Attendance App on your phone</li>
                        <li>Scan this QR code <strong>OR</strong></li>
                        <li>Enter the code below manually</li>
                        <li>Verify with Face ID/Fingerprint</li>
                    </ol>

                    <div className="code-display">
                        <p>Manual Entry Code:</p>
                        <code className="big-code">{qrData?.shortCode || '--------'}</code>
                        <p className="session-id-note">Session ID: {selectedSession.session_id}</p>
                    </div>
                </div>
            </div>

            {/* Stats bar */}
            <div className="stats-bar">
                <div className="stat">
                    <span className="stat-value">{checkedInCount}</span>
                    <span className="stat-label">Checked In</span>
                </div>
                <div className="stat">
                    <span className="stat-value">{currentTime.toLocaleTimeString()}</span>
                    <span className="stat-label">Current Time</span>
                </div>
                <div className="stat">
                    <span className="stat-value">{qrData?.shortCode || '--------'}</span>
                    <span className="stat-label">Current Code</span>
                </div>
            </div>
        </div>
    );
};

export default ClassroomDisplay;
