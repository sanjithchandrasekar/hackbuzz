import React, { useState, useRef, useEffect, useCallback } from 'react';
import './AdminLogin.css';

/* ─────────────────────────────────────────────
   Admin credentials (must match for login)
───────────────────────────────────────────── */
const ADMIN_USERNAME = 'admin';
const ADMIN_PASSWORD = 'admin';

/* ─────────────────────────────────────────────
   Wait for face-api.js to be available
   (loaded as <script async> in index.html)
───────────────────────────────────────────── */
function waitForFaceApi(maxMs = 20000) {
    return new Promise(resolve => {
        const start = Date.now();
        const tick = () => {
            if (window.faceapi) return resolve(window.faceapi);
            if (Date.now() - start > maxMs) return resolve(null);
            setTimeout(tick, 300);
        };
        tick();
    });
}

/* ─────────────────────────────────────────────
   Component
───────────────────────────────────────────── */
const AdminLogin = ({ onLogin, onBack }) => {
    const videoRef = useRef(null);

    const [username, setUsername] = useState('');
    const [password, setPassword] = useState('');
    const [step, setStep] = useState('input');
    //  'input' | 'init' | 'scanning' | 'verified' | 'error'

    const [loadMsg, setLoadMsg] = useState('');
    const [statusMsg, setStatusMsg] = useState('');
    const [faceReady, setFaceReady] = useState(false);   // models + ref loaded
    const [fallback, setFallback] = useState(false);   // no face-api → creds only
    const [refDescriptor, setRefDescriptor] = useState(null);
    const [cameraActive, setCameraActive] = useState(false);

    /* ── Sound ── */
    const playSound = type => {
        try {
            const Ctx = window.AudioContext || window.webkitAudioContext;
            if (!Ctx) return;
            const ctx = new Ctx(), osc = ctx.createOscillator(), gain = ctx.createGain();
            osc.connect(gain); gain.connect(ctx.destination);
            if (type === 'success') {
                osc.type = 'sine';
                osc.frequency.setValueAtTime(587, ctx.currentTime);
                osc.frequency.exponentialRampToValueAtTime(1175, ctx.currentTime + 0.12);
                gain.gain.setValueAtTime(0.1, ctx.currentTime);
                gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.35);
                osc.start(); osc.stop(ctx.currentTime + 0.35);
            } else {
                osc.type = 'sawtooth';
                osc.frequency.setValueAtTime(200, ctx.currentTime);
                osc.frequency.linearRampToValueAtTime(80, ctx.currentTime + 0.45);
                gain.gain.setValueAtTime(0.15, ctx.currentTime);
                gain.gain.linearRampToValueAtTime(0.001, ctx.currentTime + 0.45);
                osc.start(); osc.stop(ctx.currentTime + 0.45);
            }
        } catch (_) { }
    };

    /* ── Camera ── */
    const stopCamera = useCallback(() => {
        if (videoRef.current?.srcObject) {
            videoRef.current.srcObject.getTracks().forEach(t => t.stop());
            videoRef.current.srcObject = null;
            setCameraActive(false);
        }
    }, []);

    useEffect(() => {
        navigator.mediaDevices?.getUserMedia({ video: { facingMode: 'user' } })
            .then(stream => {
                if (videoRef.current) {
                    videoRef.current.srcObject = stream;
                    setCameraActive(true);
                }
            })
            .catch(() => setCameraActive(false));
        return stopCamera;
    }, [stopCamera]);

    /* ── Load face-api models + reference descriptor ── */
    useEffect(() => {
        let cancelled = false;
        (async () => {
            setLoadMsg('Waiting for face-api.js…');
            const faceapi = await waitForFaceApi(20000);
            if (cancelled) return;

            if (!faceapi) {
                setFallback(true);
                setLoadMsg('');
                setStatusMsg('⚠ Biometric unavailable — credentials-only mode');
                return;
            }

            try {
                const MODEL_URL = 'https://justadudewhohacks.github.io/face-api.js/models';

                setLoadMsg('Loading detection model (1/3)…');
                await faceapi.nets.tinyFaceDetector.loadFromUri(MODEL_URL);
                if (cancelled) return;

                setLoadMsg('Loading landmark model (2/3)…');
                await faceapi.nets.faceLandmark68Net.loadFromUri(MODEL_URL);
                if (cancelled) return;

                setLoadMsg('Loading recognition model (3/3)…');
                await faceapi.nets.faceRecognitionNet.loadFromUri(MODEL_URL);
                if (cancelled) return;

                setLoadMsg('Loading reference photo…');
                const img = await faceapi.fetchImage('/assets/Shanjay%20Photo.jpg');
                const det = await faceapi
                    .detectSingleFace(img, new faceapi.TinyFaceDetectorOptions())
                    .withFaceLandmarks()
                    .withFaceDescriptor();

                if (cancelled) return;

                if (det) {
                    setRefDescriptor(det.descriptor);
                    setFaceReady(true);
                    setLoadMsg('');
                    console.log('[AdminLogin] Face-api ready ✔');
                } else {
                    console.warn('[AdminLogin] No face in reference photo — fallback mode');
                    setFallback(true);
                    setLoadMsg('');
                    setStatusMsg('⚠ Reference photo has no detectable face — credentials-only mode');
                }
            } catch (err) {
                if (cancelled) return;
                console.warn('[AdminLogin] Model/photo error:', err.message);
                setFallback(true);
                setLoadMsg('');
                setStatusMsg('⚠ AI models unavailable — credentials-only mode');
            }
        })();
        return () => { cancelled = true; };
    }, []);

    /* ── Auth logic ── */
    const credentialsOk = () =>
        username.trim() === ADMIN_USERNAME && password === ADMIN_PASSWORD;

    /* Credentials-only (fallback) */
    const handleCredentialLogin = () => {
        setStep('scanning');
        setStatusMsg('Verifying…');
        setTimeout(() => {
            if (credentialsOk()) {
                playSound('success');
                setStep('verified');
                setStatusMsg('ACCESS GRANTED');
                setTimeout(onLogin, 1500);
            } else {
                playSound('error');
                setStep('error');
                setStatusMsg('ACCESS DENIED — Invalid credentials');
                setTimeout(() => { setStep('input'); setStatusMsg(''); }, 2500);
            }
        }, 700);
    };

    /* Face + credentials */
    const handleFaceScan = async () => {
        const faceapi = window.faceapi;
        if (!faceapi || !refDescriptor) {
            setStatusMsg('System still initialising — please wait');
            return;
        }

        // Check credentials first (fast fail)
        if (!credentialsOk()) {
            playSound('error');
            setStep('error');
            setStatusMsg('ACCESS DENIED — Invalid credentials');
            setTimeout(() => { setStep('input'); setStatusMsg(''); }, 2500);
            return;
        }

        setStep('scanning');
        setStatusMsg('Scanning face…');

        try {
            const video = videoRef.current;
            if (!video || video.paused || video.ended || !video.srcObject) {
                throw new Error('Camera not active');
            }

            const opts = new faceapi.TinyFaceDetectorOptions({ inputSize: 512, scoreThreshold: 0.5 });
            const det = await faceapi
                .detectSingleFace(video, opts)
                .withFaceLandmarks()
                .withFaceDescriptor();

            if (!det) {
                playSound('error');
                setStep('error');
                setStatusMsg('NO FACE DETECTED — Centre your face in the box');
                setTimeout(() => { setStep('input'); setStatusMsg(''); }, 2500);
                return;
            }

            const dist = faceapi.euclideanDistance(det.descriptor, refDescriptor);
            console.log('[AdminLogin] Face distance:', dist.toFixed(4));

            if (dist < 0.6) {
                playSound('success');
                setStep('verified');
                setStatusMsg('BIOMETRIC MATCH — ACCESS GRANTED');
                stopCamera();
                setTimeout(onLogin, 2200);
            } else {
                playSound('error');
                setStep('error');
                setStatusMsg(`FACE MISMATCH (dist ${dist.toFixed(2)}) — Access Denied`);
                setTimeout(() => { setStep('input'); setStatusMsg(''); }, 2500);
            }
        } catch (err) {
            console.error('[AdminLogin] Scan error:', err);
            playSound('error');
            setStep('error');
            setStatusMsg('Scan error — try again');
            setTimeout(() => { setStep('input'); setStatusMsg(''); }, 2000);
        }
    };

    const handleSubmit = e => {
        e.preventDefault();
        if (fallback) handleCredentialLogin();
        else handleFaceScan();
    };

    /* ── Button label ── */
    const btnLabel = () => {
        if (loadMsg) return 'Loading AI…';
        if (step === 'scanning') return 'Verifying…';
        if (fallback) return 'Login';
        if (!faceReady) return 'Initialising…';
        return 'Authenticate';
    };

    const btnDisabled = (!!(loadMsg) || !faceReady && !fallback) || step === 'scanning';

    /* ── Render ── */
    return (
        <div className="admin-login-container">
            <div className="login-card">

                {/* ── LEFT: Form ── */}
                <div className="login-left">
                    <div className="brand-header">
                        <div className="brand-logo">SECURITY</div>
                        <p className="brand-subtitle">Restricted Access Portal</p>
                    </div>

                    {/* Loading progress */}
                    {loadMsg && (
                        <div style={{
                            background: 'rgba(255,255,255,0.04)',
                            border: '1px solid rgba(255,255,255,0.08)',
                            borderRadius: 8, padding: '8px 12px',
                            marginBottom: 14, fontSize: 11,
                            color: '#94a3b8', letterSpacing: 0.5
                        }}>
                            ⏳ {loadMsg}
                        </div>
                    )}

                    {/* Fallback notice */}
                    {fallback && (
                        <div style={{
                            background: 'rgba(245,158,11,0.07)',
                            border: '1px solid rgba(245,158,11,0.22)',
                            borderRadius: 8, padding: '8px 12px',
                            marginBottom: 14, fontSize: 11,
                            color: '#f59e0b', letterSpacing: 0.4
                        }}>
                            ⚠ Biometric offline — credentials login active
                        </div>
                    )}

                    <form className="login-form" onSubmit={handleSubmit}>
                        <div className="input-container">
                            <label className="input-label">Username</label>
                            <input
                                id="admin-username"
                                type="text"
                                className="input-field"
                                value={username}
                                onChange={e => setUsername(e.target.value)}
                                placeholder="Enter username"
                                autoComplete="username"
                                disabled={step === 'scanning'}
                                required
                            />
                        </div>

                        <div className="input-container">
                            <label className="input-label">Password</label>
                            <input
                                id="admin-password"
                                type="password"
                                className="input-field"
                                value={password}
                                onChange={e => setPassword(e.target.value)}
                                placeholder="••••••••"
                                autoComplete="current-password"
                                disabled={step === 'scanning'}
                                required
                            />
                        </div>

                        <div className="login-actions">
                            <button
                                id="admin-authenticate-btn"
                                type="submit"
                                className="submit-btn"
                                disabled={btnDisabled}
                            >
                                {btnLabel()}
                            </button>
                        </div>
                    </form>

                    {/* Info: what photo is used */}
                    {faceReady && !fallback && (
                        <p style={{
                            marginTop: 16, fontSize: 10, color: '#4b5563',
                            textAlign: 'center', letterSpacing: 0.4
                        }}>
                            🔒 Biometric reference: <em>Shanjay Photo.jpg</em>
                        </p>
                    )}

                    <button type="button" className="text-btn" onClick={onBack}>
                        Back to Home
                    </button>
                </div>

                {/* ── RIGHT: Camera ── */}
                <div className="login-right">
                    <div className="camera-container">
                        {cameraActive ? (
                            <>
                                <video
                                    ref={videoRef}
                                    autoPlay
                                    playsInline
                                    muted
                                    className="camera-feed"
                                />
                                <div className="camera-overlay" />

                                <div className={`face-scanner
                                    ${step === 'scanning' ? 'scanning' : ''}
                                    ${step === 'error' ? 'error' : ''}
                                    ${step === 'verified' ? 'verified' : ''}`}
                                >
                                    <div className="scanner-corner tl" />
                                    <div className="scanner-corner tr" />
                                    <div className="scanner-corner bl" />
                                    <div className="scanner-corner br" />

                                    {step === 'scanning' && <div className="scan-beam" />}

                                    {step === 'verified' && (
                                        <div className="verified-photo-overlay">
                                            <div className="verified-image-container">
                                                <img
                                                    src="/assets/Shanjay%20Photo.jpg"
                                                    alt="Identity matched"
                                                    className="verified-image"
                                                />
                                                <div className="match-overlay">
                                                    <span>IDENTITY VERIFIED</span>
                                                </div>
                                            </div>
                                        </div>
                                    )}

                                    {statusMsg && (
                                        <div className="scan-status" style={{
                                            opacity: 1,
                                            color: step === 'error' ? '#f87171'
                                                : step === 'verified' ? '#4ade80'
                                                    : '#f59e0b'
                                        }}>
                                            {statusMsg}
                                        </div>
                                    )}
                                </div>
                            </>
                        ) : (
                            /* No camera panel */
                            <div style={{
                                width: '100%', height: '100%',
                                display: 'flex', flexDirection: 'column',
                                alignItems: 'center', justifyContent: 'center', gap: 16
                            }}>
                                <div style={{
                                    width: 88, height: 88, borderRadius: '50%',
                                    background: step === 'verified' ? 'rgba(74,222,128,0.1)'
                                        : step === 'error' ? 'rgba(248,113,113,0.1)'
                                            : 'rgba(255,255,255,0.05)',
                                    border: `2px solid ${step === 'verified' ? '#4ade80'
                                            : step === 'error' ? '#f87171'
                                                : 'rgba(255,255,255,0.12)'
                                        }`,
                                    display: 'flex', alignItems: 'center',
                                    justifyContent: 'center', fontSize: 38,
                                    transition: 'all 0.3s'
                                }}>
                                    {step === 'verified' ? '✅'
                                        : step === 'error' ? '❌'
                                            : step === 'scanning' ? '⏳'
                                                : '🔐'}
                                </div>
                                {statusMsg && (
                                    <div style={{
                                        color: step === 'error' ? '#f87171'
                                            : step === 'verified' ? '#4ade80'
                                                : '#f59e0b',
                                        fontSize: 11, fontWeight: 700,
                                        letterSpacing: 1, textTransform: 'uppercase',
                                        textAlign: 'center', maxWidth: 200
                                    }}>{statusMsg}</div>
                                )}
                                <div style={{ color: '#374151', fontSize: 10, textAlign: 'center' }}>
                                    {faceReady ? 'Biometric ready — camera access required'
                                        : fallback ? 'Credentials-only mode' : 'Loading…'}
                                </div>
                            </div>
                        )}
                    </div>
                </div>

            </div>
        </div>
    );
};

export default AdminLogin;
