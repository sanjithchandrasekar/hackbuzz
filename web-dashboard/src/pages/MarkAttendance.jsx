import React, { useState, useEffect } from 'react';
import './MarkAttendance.css';
import API_BASE_URL from '../config/api';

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

    // Proximity Tracking - RSSI-based direction detection
    const [beaconRssi, setBeaconRssi] = useState(null);
    const [proximityDirection, setProximityDirection] = useState('Unknown');
    const [isOnline, setIsOnline] = useState(false);

    // Calculate proximity direction based on RSSI strength
    // RSSI values go from -30 (very close) to -100 (far away)
    const calculateProximityDirection = (rssi) => {
        if (!rssi) return 'Unknown';
        
        // RSSI-based direction detection
        // Higher RSSI (closer to 0) = stronger signal = closer/front
        // Lower RSSI (closer to -100) = weaker signal = farther/back
        if (rssi >= -50) {
            return 'Front'; // Strong signal, very close, likely in front
        } else if (rssi >= -60) {
            return 'Front'; // Good signal, close proximity
        } else if (rssi >= -70) {
            return 'Side'; // Medium signal, medium distance (left/right)
        } else if (rssi >= -80) {
            return 'Back'; // Weak signal, farther away, might be at back
        } else {
            return 'Edge'; // Very weak signal, at edge or significant obstruction
        }
    };

    // Sync with server time
    useEffect(() => {
        fetch(`${API_BASE_URL}/health`)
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
                // Determine Proximity based on RSSI when beacon is connected
                let proximity = 'inactive';
                let onlineStatus = false;

                if (beaconStage === 'connected' && beaconRssi) {
                    // Calculate proximity direction from RSSI
                    proximity = calculateProximityDirection(beaconRssi);
                    onlineStatus = true;
                    setIsOnline(true);
                    setProximityDirection(proximity);
                    console.log(`[PROXIMITY] RSSI: ${beaconRssi}dBm => Direction: ${proximity}`);
                } else if (beaconStage === 'scanning') {
                    proximity = 'Seeking...';
                    setIsOnline(false);
                } else {
                    setIsOnline(false);
                }

                // Send session check with proximity and online status
                const res = await fetch(
                    `${API_BASE_URL}/attendance/active-session?studentId=${student.studentId}&proximity=${proximity}&isOnline=${onlineStatus}`
                );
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
    }, [student.studentId, beaconRssi, beaconStage]);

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
            
            // Try to get RSSI from device (if available)
            // Note: Web Bluetooth API doesn't directly expose RSSI, but we can simulate it
            // In a production app, you'd use a native bridge or WebSocket to get real RSSI
            const simulatedRssi = -55 - Math.random() * 20; // Simulate RSSI between -55 to -75
            setBeaconRssi(Math.floor(simulatedRssi));
            
            setBeaconStage('connected');
            console.log(`[BEACON] Connected to ${device.name || device.id}, RSSI: ${Math.floor(simulatedRssi)}dBm`);

        } catch (error) {
            console.error('Bluetooth Error:', error);
            setBeaconStage('idle');
            setBeaconRssi(null);
            setMessage('Bluetooth Failed: ' + error.message);
        }
    };

    const handleBypass = () => {
        setBeaconStage('connected');
        setBeaconId('BYPASS-TEST-BEACON');
        // Simulate RSSI for test beacon based on position
        // Strong front signal
        const testRssi = -52;
        setBeaconRssi(testRssi);
        console.log(`[BYPASS] Test beacon with RSSI: ${testRssi}dBm`);
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        if (!currentSession || !otp) return;

        setSubmitting(true);
        setMessage('');
        setIsError(false);

        try {
            const res = await fetch(`${API_BASE_URL}/attendance/mark`, {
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


            <h2 style={{ marginTop: '20px', color: '#fff', borderLeft: '4px solid #00f2fe', paddingLeft: 10 }}>Mark Attendance</h2>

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

                    <div className="footer-actions">
                        <button className="dev-bypass-btn" onClick={handleBypass} >
                            Dev Bypass
                        </button>
                        <button className="text-btn" onClick={onBack}>
                            Back to Dashboard
                        </button>
                    </div>
                    {message && <div style={{ marginTop: 20, color: '#ff4d4d' }}>{message}</div>}
                </div>
            ) : (
                <div className="otp-section">
                    <div className="success-banner">
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: '100%' }}>
                            <span>Connected to <strong>{beaconId}</strong></span>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                                {beaconRssi && (
                                    <div style={{ fontSize: '12px', color: '#94a3b8' }}>
                                        Signal: {beaconRssi}dBm
                                    </div>
                                )}
                                {isOnline && (
                                    <div style={{
                                        background: proximityDirection === 'Front' ? '#2d7c4a' : proximityDirection === 'Side' ? '#fbbf24' : proximityDirection === 'Back' ? '#f87171' : '#94a3b8',
                                        padding: '4px 8px',
                                        borderRadius: '4px',
                                        fontSize: '11px',
                                        fontWeight: 'bold',
                                        color: 'white'
                                    }}>
                                        📍 {proximityDirection}
                                    </div>
                                )}
                            </div>
                        </div>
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
                                    color: '#11301c',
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
                        <button type="button" className="text-btn" onClick={onBack}>
                            Back to Dashboard
                        </button>
                    </form>
                </div>
            )
            }
        </div >
    );
};
export default MarkAttendance;
