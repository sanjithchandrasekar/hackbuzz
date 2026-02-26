import React, { useState, useEffect, useRef } from 'react';
import './MarkAttendance.css';
import API_BASE_URL from '../config/api';

const MarkAttendance = ({ student, onBack }) => {
    const [beaconStage, setBeaconStage] = useState('idle'); // idle | scanning | connected | disconnected
    const [beaconId, setBeaconId] = useState('');
    const [toast, setToast] = useState('');     // floating notification

    const [currentSession, setCurrentSession] = useState(null);
    const [checkingSession, setCheckingSession] = useState(true);

    const [otp, setOtp] = useState('');
    const [submitting, setSubmitting] = useState(false);
    const [message, setMessage] = useState('');
    const [isError, setIsError] = useState(false);
    const [proxyWarning, setProxyWarning] = useState(null); // proxy alert data

    const [timeLeft, setTimeLeft] = useState(0);
    const [serverOffset, setServerOffset] = useState(0);

    const [beaconRssi, setBeaconRssi] = useState(null);
    const [proximityDirection, setProximityDirection] = useState('Unknown');
    const [isOnline, setIsOnline] = useState(false);

    // Refs
    const deviceRef = useRef(null);
    const gattServerRef = useRef(null);

    // ----------------------------------------------------------------
    // Cleanup on unmount
    // ----------------------------------------------------------------
    useEffect(() => {
        return () => {
            disconnectDevice();
        };
    }, []);

    const disconnectDevice = () => {
        try {
            if (gattServerRef.current && gattServerRef.current.connected) {
                gattServerRef.current.disconnect();
            }
        } catch (e) { /* ignore */ }
    };

    // Show a toast notification (auto-hides after 4s)
    const showToast = (msg) => {
        setToast(msg);
        setTimeout(() => setToast(''), 4000);
    };

    // Called when beacon is lost (student walked out of range)
    const handleBeaconLost = () => {
        console.log('[BEACON] gattserverdisconnected — student out of range');
        setBeaconStage('disconnected');
        setBeaconRssi(null);
        setIsOnline(false);
        setCurrentSession(null);
        setOtp('');
        showToast('📡 Beacon disconnected! You left the classroom range.');
    };

    const calculateProximityDirection = (rssi) => {
        if (!rssi) return 'Unknown';
        if (rssi >= -50) return 'Front';
        if (rssi >= -60) return 'Front';
        if (rssi >= -70) return 'Side';
        if (rssi >= -80) return 'Back';
        return 'Edge';
    };

    // ----------------------------------------------------------------
    // Server time sync
    // ----------------------------------------------------------------
    useEffect(() => {
        fetch(`${API_BASE_URL}/health`)
            .then(res => res.json())
            .then(data => {
                if (data.timestamp) {
                    setServerOffset(new Date(data.timestamp).getTime() - Date.now());
                }
            })
            .catch(() => { });
    }, []);

    // ----------------------------------------------------------------
    // Poll active session (only when beacon connected)
    // ----------------------------------------------------------------
    useEffect(() => {
        if (beaconStage !== 'connected') return;

        let isMounted = true;
        const checkSession = async () => {
            try {
                const proximity = beaconRssi ? calculateProximityDirection(beaconRssi) : 'In Class';
                const res = await fetch(
                    `${API_BASE_URL}/attendance/active-session?studentId=${student.studentId}&proximity=${proximity}&isOnline=true`
                );
                const data = await res.json();
                if (!isMounted) return;
                setCurrentSession(data.success ? data.session : null);
                if (!data.success) setTimeLeft(0);
                setCheckingSession(false);
            } catch (e) {
                if (isMounted) setCheckingSession(false);
            }
        };

        checkSession();
        const interval = setInterval(checkSession, 2000);
        return () => { isMounted = false; clearInterval(interval); };
    }, [beaconStage, student.studentId, beaconRssi]);

    // ----------------------------------------------------------------
    // Countdown timer
    // ----------------------------------------------------------------
    useEffect(() => {
        if (!currentSession?.expiry) return;
        const tick = () => {
            const rem = Math.max(0, Math.ceil((currentSession.expiry - Date.now() - serverOffset) / 1000));
            setTimeLeft(rem);
            if (rem <= 0) setCurrentSession(null);
        };
        tick();
        const t = setInterval(tick, 100);
        return () => clearInterval(t);
    }, [currentSession, serverOffset]);

    // ----------------------------------------------------------------
    // Connect to beacon
    // ----------------------------------------------------------------
    const handleConnectBeacon = async () => {
        setBeaconStage('scanning');
        setMessage('');

        // Check HTTPS
        if (location.protocol !== 'https:' && location.hostname !== 'localhost') {
            setBeaconStage('idle');
            setMessage('❌ Must use HTTPS. Open the correct link from your teacher.');
            return;
        }

        // Check Web Bluetooth support
        if (!navigator.bluetooth) {
            setBeaconStage('idle');
            setMessage('❌ Web Bluetooth not supported. Open in Chrome on Android.');
            return;
        }

        // Check bluetooth is on
        try {
            const available = await navigator.bluetooth.getAvailability();
            if (!available) {
                setBeaconStage('idle');
                setMessage('❌ Bluetooth is OFF. Turn on Bluetooth and try again.');
                return;
            }
        } catch (e) { /* continue */ }

        try {
            console.log('[BEACON] Opening device picker...');

            // Show ALL BLE devices in Chrome picker
            // Student taps "CSE_Lab_Beacon" in the list
            const device = await navigator.bluetooth.requestDevice({
                acceptAllDevices: true,
                optionalServices: ['12345678-1234-1234-1234-123456789abc']
            });

            deviceRef.current = device;
            const detectedName = device.name || device.id || 'CSE_Lab_Beacon';
            console.log(`[BEACON] Device selected: "${detectedName}"`);

            // ✅ IMMEDIATELY mark as connected — device selection = proximity proof
            // Student must physically be present in the room to see & tap the beacon
            setBeaconId(detectedName);
            setBeaconRssi(-60);
            setProximityDirection('In Class');
            setIsOnline(true);
            setBeaconStage('connected');
            //showToast('✅ Beacon detected — enter OTP below!');

            // Try GATT connect for automatic out-of-range disconnect detection
            // This is OPTIONAL — if it fails (old firmware), student stays connected
            try {
                console.log('[BEACON] Trying GATT for disconnect detection...');
                const server = await device.gatt.connect();
                gattServerRef.current = server;
                device.addEventListener('gattserverdisconnected', handleBeaconLost);
                console.log('[BEACON] GATT connected ✅ — disconnect detection active');
            } catch (gattErr) {
                // GATT not available = old iBeacon firmware — safe to ignore
                console.warn('[BEACON] GATT unavailable (old firmware OK):', gattErr.message);
            }

        } catch (error) {
            console.error('[BEACON] Error:', error.name, error.message);
            setBeaconStage('idle');
            if (error.name === 'NotFoundError') {
                setMessage('❌ No beacon in picker list. Check: 1) ESP32 powered ON 2) You are within 10m 3) Bluetooth ON 4) Location ON in Chrome');
            } else if (error.name === 'NotAllowedError') {
                setMessage('❌ Permission denied — tap ALLOW when Chrome asks for Bluetooth & Location.');
            } else if (error.name === 'SecurityError') {
                setMessage('❌ Must use HTTPS link — not HTTP.');
            } else {
                setMessage(`❌ ${error.name}: ${error.message}`);
            }
        }
    };

    // Dev bypass
    const handleBypass = () => {
        setBeaconStage('connected');
        setBeaconId('BYPASS-TEST-BEACON');
        setBeaconRssi(-52);
        setProximityDirection('Front');
        setIsOnline(true);
        //showToast('✅ Dev bypass — connected!');
    };

    // ----------------------------------------------------------------
    // Device Fingerprint (for proxy detection)
    // ----------------------------------------------------------------
    const getDeviceFingerprint = async () => {
        try {
            const components = [
                navigator.userAgent,
                navigator.language,
                screen.width + 'x' + screen.height,
                screen.colorDepth,
                new Date().getTimezoneOffset(),
                navigator.hardwareConcurrency || 0,
                navigator.deviceMemory || 0,
                navigator.platform || ''
            ];

            // Canvas fingerprint
            try {
                const canvas = document.createElement('canvas');
                const ctx = canvas.getContext('2d');
                ctx.fillStyle = '#f60';
                ctx.fillRect(0, 0, 50, 50);
                ctx.fillStyle = '#069';
                ctx.font = '11px Arial';
                ctx.fillText('FP', 2, 15);
                components.push(canvas.toDataURL());
            } catch (e) { /* ignore */ }

            const raw = components.join('|');
            // Simple hash (no crypto API needed)
            let hash = 0;
            for (let i = 0; i < raw.length; i++) {
                hash = ((hash << 5) - hash) + raw.charCodeAt(i);
                hash |= 0;
            }
            return 'fp_' + Math.abs(hash).toString(36);
        } catch (e) {
            return 'fp_unknown';
        }
    };

    // ----------------------------------------------------------------
    // Submit OTP
    // ----------------------------------------------------------------
    const handleSubmit = async (e) => {
        e.preventDefault();
        if (!currentSession || !otp) return;
        setSubmitting(true);
        setMessage('');
        setIsError(false);
        setProxyWarning(null);

        try {
            const deviceFingerprint = await getDeviceFingerprint();

            const res = await fetch(`${API_BASE_URL}/attendance/mark`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    studentId: student.studentId,
                    sessionId: currentSession.sessionId,
                    otp,
                    beaconId,
                    deviceFingerprint,
                    timestamp: new Date().toISOString()
                })
            });
            const data = await res.json();
            if (data.success) {
                localStorage.removeItem(`student_dash_${student.studentId}`);
                setOtp('');

                if (data.proxyAlert && data.proxyAlert.flagged) {
                    // ⚠️ Proxy detected — show permanent warning, do NOT navigate away
                    setProxyWarning(data.proxyAlert);
                    setMessage('');
                } else {
                    setMessage('✅ Attendance Marked Successfully!');
                    setTimeout(onBack, 2000);
                }
            } else {
                setMessage(data.error || 'Invalid OTP');
                setIsError(true);
            }
        } catch {
            setMessage('Connection Error');
            setIsError(true);
        } finally {
            setSubmitting(false);
        }
    };

    // ----------------------------------------------------------------
    // RENDER
    // ----------------------------------------------------------------
    // When proxy is detected — render ONLY the formal notice, no overlay/modal
    if (proxyWarning) {
        const refNo = `PRX-${new Date().getFullYear()}-${String(
            Math.abs((proxyWarning.sharedWith?.[0] || '').charCodeAt(0) || 42)
        ).padStart(4, '0')}`;
        const now = new Date();
        const dateStr = now.toLocaleDateString('en-IN', { day: '2-digit', month: 'long', year: 'numeric' });
        const timeStr = now.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true });
        const allFlagged = [student.studentId, ...(proxyWarning.sharedWith || [])].join(' · ');

        return (
            <div className="attendance-container" style={{ padding: '20px 16px' }}>

                {/* ── OFFICIAL DISCIPLINARY NOTICE ── */}
                <div style={{
                    background: '#0f1117',
                    border: '1px solid #374151',
                    borderTop: '4px solid #dc2626',
                    borderRadius: 4,
                    fontFamily: "'Arial', sans-serif",
                    maxWidth: 520,
                    margin: '0 auto'
                }}>

                    {/* Letterhead */}
                    <div style={{
                        display: 'flex', alignItems: 'center', gap: 14,
                        padding: '16px 20px',
                        borderBottom: '1px solid #1f2937',
                        background: '#111827'
                    }}>
                        <div style={{
                            width: 40, height: 40, borderRadius: '50%',
                            background: 'rgba(220,38,38,0.1)',
                            border: '2px solid #dc2626',
                            display: 'flex', alignItems: 'center', justifyContent: 'center',
                            fontSize: 18, flexShrink: 0
                        }}>🏛️</div>
                        <div style={{ flex: 1 }}>
                            <div style={{
                                color: '#cbd5e1', fontSize: 10, fontWeight: 700,
                                letterSpacing: 2, textTransform: 'uppercase', marginBottom: 2
                            }}>Attendance Management System</div>
                            <div style={{
                                color: '#dc2626', fontSize: 13, fontWeight: 700, letterSpacing: 1
                            }}>OFFICIAL DISCIPLINARY NOTICE</div>
                            <div style={{ color: '#6b7280', fontSize: 10, marginTop: 1 }}>
                                Proxy Attendance Violation — System Generated
                            </div>
                        </div>
                    </div>

                    {/* Reference / Date bar */}
                    <div style={{
                        display: 'flex', justifyContent: 'space-between',
                        padding: '9px 20px',
                        borderBottom: '1px solid #1f2937'
                    }}>
                        <div>
                            <div style={{ color: '#6b7280', fontSize: 9, textTransform: 'uppercase', letterSpacing: 1 }}>Reference No.</div>
                            <div style={{ color: '#f87171', fontSize: 12, fontWeight: 700 }}>{refNo}</div>
                        </div>
                        <div style={{ textAlign: 'right' }}>
                            <div style={{ color: '#6b7280', fontSize: 9, textTransform: 'uppercase', letterSpacing: 1 }}>Date &amp; Time</div>
                            <div style={{ color: '#94a3b8', fontSize: 11 }}>{dateStr}, {timeStr}</div>
                        </div>
                    </div>

                    {/* Body */}
                    <div style={{ padding: '18px 20px' }}>

                        <p style={{
                            color: '#cbd5e1', fontSize: 12.5, lineHeight: 1.8,
                            fontFamily: "'Georgia', serif",
                            margin: '0 0 16px', textAlign: 'justify'
                        }}>
                            This is to formally inform you that your attendance submission for the
                            current session has been <strong style={{ color: '#fca5a5' }}>flagged for a proxy attendance violation</strong>.
                            The device used to submit your One-Time Password (OTP) was detected
                            as having been used simultaneously by another student in the same session.
                        </p>

                        {/* Details table */}
                        <div style={{
                            border: '1px solid #1f2937',
                            borderRadius: 3, overflow: 'hidden',
                            marginBottom: 16
                        }}>
                            {[
                                ['Violation Type', 'Proxy Attendance — Device Sharing'],
                                ['Student ID', student.studentId],
                                ['Co-flagged Students', allFlagged],
                                ['Reported To', 'Concerned Faculty (Auto-notified)'],
                                ['Violation Status', 'RECORDED IN SYSTEM'],
                            ].map(([label, value], i) => (
                                <div key={i} style={{
                                    display: 'flex',
                                    borderBottom: i < 4 ? '1px solid #1f2937' : 'none'
                                }}>
                                    <div style={{
                                        width: 130, flexShrink: 0,
                                        padding: '8px 12px',
                                        background: '#0b0f19',
                                        color: '#6b7280',
                                        fontSize: 10,
                                        textTransform: 'uppercase',
                                        letterSpacing: 0.5,
                                        borderRight: '1px solid #1f2937',
                                        display: 'flex', alignItems: 'center'
                                    }}>{label}</div>
                                    <div style={{
                                        padding: '8px 12px',
                                        flex: 1,
                                        fontSize: 11,
                                        color: label === 'Violation Status' ? '#f87171' : '#e2e8f0',
                                        fontWeight: label === 'Violation Status' ? 700 : 400,
                                        letterSpacing: label === 'Violation Status' ? 1 : 0,
                                        display: 'flex', alignItems: 'center'
                                    }}>{value}</div>
                                </div>
                            ))}
                        </div>

                        {/* Advisory note */}
                        <div style={{
                            borderLeft: '3px solid #dc2626',
                            background: 'rgba(220,38,38,0.05)',
                            border: '1px solid rgba(220,38,38,0.2)',
                            borderLeft: '3px solid #dc2626',
                            borderRadius: '0 3px 3px 0',
                            padding: '10px 14px',
                            marginBottom: 18
                        }}>
                            <div style={{
                                color: '#fca5a5', fontSize: 9,
                                fontWeight: 700, textTransform: 'uppercase',
                                letterSpacing: 1, marginBottom: 5
                            }}>Note to Student</div>
                            <div style={{ color: '#94a3b8', fontSize: 11, lineHeight: 1.7, fontFamily: "'Georgia', serif" }}>
                                This incident has been automatically reported to your faculty. Your attendance
                                for this session is recorded as present but is flagged under review.
                                Further disciplinary action, if any, will be communicated by the institution.
                            </div>
                        </div>

                        {/* Acknowledge button */}
                        <button
                            onClick={onBack}
                            style={{
                                width: '100%', padding: '11px 0',
                                background: '#1a2232',
                                border: '1px solid #374151',
                                borderRadius: 3,
                                color: '#94a3b8',
                                fontSize: 11,
                                fontWeight: 700,
                                letterSpacing: 1.5,
                                textTransform: 'uppercase',
                                cursor: 'pointer'
                            }}
                            onMouseEnter={e => e.currentTarget.style.background = '#243044'}
                            onMouseLeave={e => e.currentTarget.style.background = '#1a2232'}
                        >
                            I Acknowledge — Return to Dashboard
                        </button>
                    </div>
                </div>
            </div>
        );
    }

    return (
        <div className="attendance-container">




            {/* ── Floating Toast Notification ── */}
            {toast && (
                <div style={{
                    position: 'fixed', top: 20, left: '50%', transform: 'translateX(-50%)',
                    //background: toast.startsWith('📡') ? '#7f1d1d' : '#14532d',
                    color: '#fff', padding: '12px 24px', borderRadius: 10,
                    fontWeight: 'bold', fontSize: 14, zIndex: 9999,
                    boxShadow: '0 4px 20px rgba(0,0,0,0.4)',
                    animation: 'fadeInDown 0.3s ease',
                    maxWidth: '90vw', textAlign: 'center'
                }}>
                    {toast}
                </div>
            )}

            <h2 style={{ marginTop: '20px', color: '#fff', borderLeft: '4px solid #00f2fe', paddingLeft: 10 }}>
                Mark Attendance
            </h2>

            {/* ── Disconnected Banner ── */}
            {beaconStage === 'disconnected' && (
                <div style={{
                    background: 'rgba(127,29,29,0.8)', border: '2px solid #ef4444',
                    borderRadius: 10, padding: '16px 20px', marginBottom: 16,
                    textAlign: 'center'
                }}>
                    <div style={{ fontSize: 28, marginBottom: 6 }}>📡</div>
                    <div style={{ color: '#fca5a5', fontWeight: 'bold', fontSize: 16 }}>
                        Beacon Disconnected
                    </div>
                    <div style={{ color: '#fca5a5', fontSize: 13, marginTop: 4 }}>
                        You moved out of the classroom range.<br />
                        Return to the classroom and reconnect.
                    </div>
                    <button
                        className="connect-btn"
                        style={{ marginTop: 16, width: 'auto', padding: '10px 24px' }}
                        onClick={() => { setBeaconStage('idle'); setMessage(''); }}
                    >
                        🔄 Reconnect
                    </button>
                </div>
            )}

            {/* ── Stage 1: Scan Screen ── */}
            {(beaconStage === 'idle' || beaconStage === 'scanning') && (
                <div className="radar-container">
                    <p style={{ color: '#94a3b8', marginBottom: 20 }}>
                        Ensure you are in the classroom and Bluetooth is ON.<br />
                        <span style={{ fontSize: 12, color: '#64748b' }}>
                            ⚠️ Requires Chrome on Android. iPhones not supported.
                        </span>
                    </p>

                    <div className={`beacon-radar ${beaconStage === 'scanning' ? 'scanning' : ''}`} />

                    <div className="beacon-status">
                        {beaconStage === 'idle' && 'Ready to Connect'}
                        {beaconStage === 'scanning' && 'Scanning for Class Beacon...'}
                    </div>

                    <button
                        className="connect-btn"
                        onClick={handleConnectBeacon}
                        disabled={beaconStage === 'scanning'}
                    >
                        {beaconStage === 'scanning' ? 'Scanning...' : 'Connect to Beacon'}
                    </button>

                    <div className="footer-actions">
                        <button className="dev-bypass-btn" onClick={handleBypass}>Dev Bypass</button>
                        <button className="text-btn" onClick={onBack}>Back to Dashboard</button>
                    </div>

                    {message && <div style={{ marginTop: 20, color: '#ff4d4d', fontSize: 13 }}>{message}</div>}
                </div>
            )}

            {/* ── Stage 2: OTP Entry (only when connected) ── */}
            {beaconStage === 'connected' && (
                <div className="otp-section">
                    {/* Connection status bar — no proximity direction shown to students */}
                    <div className="success-banner">
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: '100%' }}>
                            <strong>{beaconId}</strong>
                            <div style={{
                                background: '#0f172a',
                                border: '1px solid #c9e2d2',
                                padding: '4px 12px', borderRadius: 20,
                                fontSize: 11, fontWeight: 'bold', color: '#4ade80',
                                display: 'flex', alignItems: 'center', gap: 5
                            }}>
                                <span style={{
                                    width: 7, height: 7, borderRadius: '50%',
                                    background: '#4ade80',
                                    display: 'inline-block',
                                    boxShadow: '0 0 6px #4ade80'
                                }} />
                                Connected
                            </div>
                        </div>
                    </div>

                    <form onSubmit={handleSubmit}>
                        {/* Session display */}
                        <div className="form-group">
                            <label className="form-label">Current Session</label>
                            {checkingSession ? (
                                <div style={{ color: '#94a3b8' }}>Checking...</div>
                            ) : currentSession ? (
                                <div style={{
                                    background: '#4ade80', border: '2px solid #22c55e',
                                    color: '#fff', padding: '18px', borderRadius: 10, marginBottom: 10
                                }}>
                                    <div style={{ fontSize: 13, textTransform: 'uppercase', fontWeight: 700 }}>Active Class</div>
                                    <div style={{ fontSize: 22, fontWeight: 900 }}>{currentSession.courseName}</div>
                                    <div style={{ fontSize: 16, fontWeight: 700 }}>{currentSession.courseId}</div>
                                </div>
                            ) : (
                                <div style={{
                                    background: 'rgba(255,255,255,0.05)', padding: 20, borderRadius: 8,
                                    color: '#94a3b8', textAlign: 'center', border: '1px dashed #475569'
                                }}>
                                    <div style={{ fontWeight: 600 }}>Waiting for Faculty...</div>
                                    <div style={{ fontSize: 12, marginTop: 5 }}>Session will appear when Faculty generates OTP.</div>
                                </div>
                            )}
                        </div>
                            <div style={{ color: '#dcd7c8', fontSize: 12, marginTop: 2, textAlign: 'center' }}>
                                Stay inside the classroom!. Moving out of beacon range will automatically disconnect you and hide the OTP.
                            </div>

                        {/* OTP input */}
                        {currentSession && (
                            <div className="form-group">
                                <label className="form-label">Enter Session OTP</label>
                                <div style={{ textAlign: 'center', margin: '15px 0' }}>
                                    <div style={{
                                        fontSize: '2rem', fontWeight: 'bold', fontFamily: 'monospace',
                                        color: timeLeft <= 5 ? '#ff4d4d' : '#00f2fe', transition: 'color 0.3s'
                                    }}>
                                        {timeLeft > 0 ? timeLeft : 0}s
                                    </div>
                                    <div style={{ fontSize: '0.8rem', color: '#94a3b8' }}>Time Remaining</div>
                                </div>
                                <input type="tel" className="otp-input" placeholder="**" value={otp} maxLength={6} required 
                                autoFocus disabled={timeLeft <= 0} inputMode="numeric" pattern="\d{6}" 
                                onChange={e => setOtp(e.target.value.replace(/\D/g,'').slice(0,6))} 
                                onPaste={e => {e.preventDefault();setOtp(e.clipboardData.getData('text').replace(/\D/g,'').slice(0,6))}} />
                            </div>
                        )}

                        {message && (
                            <div style={{
                                color: isError ? '#ff4d4d' : '#e5e9f0',
                                textAlign: 'center', marginTop: 10, marginBottom: 15, fontSize: 12
                            }}>
                                {message}
                            </div>
                        )}
                    <div className="footer-actions">

                        <button
                            type="submit" className="dev-bypass-btn"
                            disabled={submitting || !currentSession}
                            style={{ opacity: !currentSession ? 0.5 : 1, cursor: !currentSession ? 'not-allowed' : 'pointer' }}
                        >
                            {submitting ? 'Verifying...' : 'Submit Attendance'}
                        </button>
                        <button type="button" className="text-btn" onClick={onBack}>
                            Back to Dashboard
                        </button>
                        </div>
                    </form>
                </div>
            )}
        </div>
    );
};

export default MarkAttendance;
