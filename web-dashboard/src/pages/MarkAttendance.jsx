import React, { useState, useEffect } from 'react';
import './MarkAttendance.css';
import API_BASE from '../config/api';

const MarkAttendance = ({ student, onBack }) => {
    // Stage 1: Connection
    const [beaconStage, setBeaconStage] = useState('idle'); // idle, scanning, connected
    const [beaconId, setBeaconId] = useState('');

    // Stage 2: Session Data
    const [currentSession, setCurrentSession] = useState(null);
    const [checkingSession, setCheckingSession] = useState(true);

    // Stage 3: Input
    const [otp, setOtp] = useState('');
    const [submitting, setSubmitting] = useState(false);
    const [message, setMessage] = useState('');
    const [isError, setIsError] = useState(false);

    // Timer
    const [timeLeft, setTimeLeft] = useState(0);
    const [serverOffset, setServerOffset] = useState(0);

    // Sync with server time
    useEffect(() => {
        fetch(`${API_BASE}/health`)
            .then(res => res.json())
            .then(data => {
                if (data.timestamp) {
                    const serverTime = new Date(data.timestamp).getTime();
                    const localTime = Date.now();
                    setServerOffset(serverTime - localTime);
                    console.log(`[SYNC-STUDENT] Server Offset: ${serverTime - localTime}ms`);
                }
            })
            .catch(err => console.error("Time sync error:", err));
    }, []);

    // Poll for active session
    useEffect(() => {
        let interval;
        let isMounted = true;

        const checkSession = async () => {
            try {
                // Determine Proximity if connected
                let proximity = 'inactive';
                if (beaconStage === 'connected') {
                    // Simple logic: If beaconId contains 'FRONT' or is connected, default to front for demo
                    // In a real app, this would use RSSI values
                    proximity = 'Front';
                    if (window.location.hash.includes('back')) proximity = 'Back'; // URL hack for testing back
                } else if (beaconStage === 'scanning') {
                    proximity = 'Seeking...';
                }

                const res = await fetch(`${API_BASE}/attendance/active-session?studentId=${student.studentId}&proximity=${proximity}`);
                const data = await res.json();

                // Only update state if component is still mounted
                if (isMounted) {
                    if (data.success) {
                        setCurrentSession(data.session);
                    } else {
                        setCurrentSession(null);
                        setTimeLeft(0);
                    }
                    setCheckingSession(false);
                }
            } catch (e) {
                if (isMounted) {
                    console.error(e);
                    setCheckingSession(false);
                }
            }
        };

        checkSession(); // Initial check
        interval = setInterval(checkSession, 2000); // Poll every 2 seconds for ultra-fast OTP window

        return () => {
            isMounted = false;
            if (interval) clearInterval(interval);
        };
    }, [student.studentId]);

    // Timer Logic
    useEffect(() => {
        if (!currentSession || !currentSession.expiry) return;

        const updateTimer = () => {
            const now = Date.now() + serverOffset;
            const remaining = Math.max(0, Math.ceil((currentSession.expiry - now) / 1000));
            setTimeLeft(remaining);
            if (remaining <= 0) {
                setCurrentSession(null); // Auto-clear when time runs out
            }
        };

        updateTimer(); // Initial call
        const timer = setInterval(updateTimer, 100); // Smooth countdown

        return () => clearInterval(timer);
    }, [currentSession]);


    const handleConnectBeacon = async () => {
        setBeaconStage('scanning');
        setMessage('');

        try {
            if (!navigator.bluetooth) {
                throw new Error('Bluetooth is not supported in this browser.');
            }

            const device = await navigator.bluetooth.requestDevice({
                acceptAllDevices: true,
                optionalServices: []
            });

            const server = await device.gatt.connect();
            setBeaconId(device.name || device.id);
            setBeaconStage('connected');

        } catch (error) {
            console.error('Bluetooth Error:', error);
            setBeaconStage('idle');
            setMessage('Bluetooth Failed: ' + error.message);
        }
    };

    const handleBypass = () => {
        setBeaconStage('connected');
        setBeaconId('BYPASS-TEST-BEACON');
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        if (!currentSession || !otp) return;

        setSubmitting(true);
        setMessage('');
        setIsError(false);

        try {
            const res = await fetch(`${API_BASE}/attendance/mark`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    studentId: student.studentId,
                    sessionId: currentSession.sessionId, // Corrected parameter
                    otp,
                    beaconId,
                    timestamp: new Date().toISOString()
                })
            });

            const data = await res.json();

            if (data.success) {
                setMessage('Attendance Marked Successfully!');
                localStorage.removeItem(`student_dash_${student.studentId}`); // Force refresh on next view
                setOtp('');
                setTimeout(onBack, 2000);
            } else {
                setMessage(data.error || 'Invalid OTP');
                setIsError(true);
            }

        } catch (err) {
            setMessage('Connection Error');
            setIsError(true);
        } finally {
            setSubmitting(false);
        }
    };

    return (
        <div className="attendance-container">
            <button className="back-btn-att" onClick={onBack}>
                Back to Dashboard
            </button>

            <h2 style={{ marginTop: '40px', color: '#fff', borderLeft: '4px solid #00f2fe', paddingLeft: 10 }}>Mark Attendance</h2>

            {beaconStage !== 'connected' ? (
                <div className="radar-container">
                    <p style={{ color: '#94a3b8', marginBottom: 20 }}>
                        Ensure you are in the classroom and Bluetooth is ON.
                    </p>

                    <div className={`beacon-radar ${beaconStage === 'scanning' ? 'scanning' : ''}`}>
                    </div>

                    <div className="beacon-status">
                        {beaconStage === 'idle' && 'Ready to Connect'}
                        {beaconStage === 'scanning' && 'Scanning for Class Beacon...'}
                    </div>

                    <button
                        className="connect-btn"
                        onClick={handleConnectBeacon}
                        disabled={beaconStage === 'scanning'}
                    >
                        {beaconStage === 'scanning' ? 'Scanning...' : 'Connect to Beacon (Real)'}
                    </button>

                    <button onClick={handleBypass} style={{ marginTop: 20, background: 'transparent', border: '1px dashed #555', color: '#777', cursor: 'pointer', padding: 5 }}>
                        Dev Bypass
                    </button>

                    {message && <div style={{ marginTop: 20, color: '#ff4d4d' }}>{message}</div>}
                </div>
            ) : (
                <div className="otp-section">
                    <div className="success-banner">
                        <span>Connected to <strong>{beaconId}</strong></span>
                    </div>

                    <form onSubmit={handleSubmit}>
                        <div className="form-group">
                            <label className="form-label">Current Session</label>
                            {checkingSession ? (
                                <div style={{ color: '#94a3b8' }}>Checking...</div>
                            ) : currentSession ? (
                                <div style={{
                                    background: 'rgba(74, 222, 128, 0.1)',
                                    border: '1px solid #4ade80',
                                    color: '#4ade80',
                                    padding: '15px',
                                    borderRadius: 8,
                                    marginBottom: 10
                                }}>
                                    <div style={{ fontSize: 12, textTransform: 'uppercase', opacity: 0.8 }}>Active Class</div>
                                    <div style={{ fontSize: 16, fontWeight: 'bold' }}>{currentSession.courseName}</div>
                                    <div style={{ fontSize: 12, color: '#aaa' }}>{currentSession.courseId}</div>
                                </div>
                            ) : (
                                <div style={{
                                    background: 'rgba(255, 255, 255, 0.05)',
                                    padding: '20px',
                                    borderRadius: 8,
                                    color: '#94a3b8',
                                    textAlign: 'center',
                                    border: '1px dashed #475569'
                                }}>
                                    <div>Waiting for Faculty...</div>
                                    <div style={{ fontSize: 12, marginTop: 5 }}>The session will appear here when Faculty generates OTP.</div>
                                </div>
                            )}
                        </div>

                        {currentSession && (
                            <div className="form-group">
                                <label className="form-label">Enter Session OTP</label>

                                <div style={{ textAlign: 'center', margin: '15px 0' }}>
                                    <div style={{
                                        fontSize: '2rem',
                                        fontWeight: 'bold',
                                        fontFamily: 'monospace',
                                        color: timeLeft <= 5 ? '#ff4d4d' : '#00f2fe',
                                        transition: 'color 0.3s'
                                    }}>
                                        {timeLeft > 0 ? timeLeft : 0}s
                                    </div>
                                    <div style={{ fontSize: '0.8rem', color: '#94a3b8' }}>Time Remaining</div>
                                </div>

                                <input
                                    type="text"
                                    className="otp-input"
                                    placeholder="******"
                                    maxLength="6"
                                    value={otp}
                                    onChange={(e) => setOtp(e.target.value.replace(/\D/g, ''))}
                                    required
                                    autoFocus
                                    disabled={timeLeft <= 0}
                                />
                            </div>
                        )}

                        {message && (
                            <div style={{
                                color: isError ? '#ff4d4d' : '#4ade80',
                                textAlign: 'center',
                                marginBottom: 15,
                                fontWeight: 'bold'
                            }}>
                                {message}
                            </div>
                        )}

                        <button
                            type="submit"
                            className="submit-att-btn"
                            disabled={submitting || !currentSession}
                            style={{ opacity: (!currentSession) ? 0.5 : 1, cursor: (!currentSession) ? 'not-allowed' : 'pointer' }}
                        >
                            {submitting ? 'Verifying...' : 'Submit Attendance'}
                        </button>
                    </form>
                </div>
            )
            }
        </div >
    );
};
export default MarkAttendance;
