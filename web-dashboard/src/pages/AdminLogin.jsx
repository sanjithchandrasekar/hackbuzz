import React, { useState, useRef, useEffect, useCallback } from 'react';
import './FacultyLogin.css';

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
        <div className="faculty-login-container">
            <div className="login-box-faculty">
                <h2>Admin Portal</h2>
                <div className="login-subtitle">Restricted Access Portal</div>

                {/* Loading & fallback notices */}
                {loadMsg && (
                    <div style={{
                        marginBottom: 12, fontSize: 12, color: 'rgba(255,255,255,0.7)', textAlign: 'center'
                    }}>
                        ⏳ {loadMsg}
                    </div>
                )}

                {fallback && (
                    <div style={{
                        marginBottom: 12, fontSize: 12, color: '#f59e0b', textAlign: 'center'
                    }}>
                        ⚠ Biometric offline — credentials login active
                    </div>
                )}

                <form onSubmit={handleSubmit}>
                    <div className="input-group">
                        <label>Username</label>
                        <input
                            id="admin-username"
                            type="text"
                            value={username}
                            onChange={e => setUsername(e.target.value)}
                            placeholder="Enter username"
                            autoComplete="username"
                            disabled={step === 'scanning'}
                            required
                        />
                    </div>

                    <div className="input-group">
                        <label>Password</label>
                        <input
                            id="admin-password"
                            type="password"
                            value={password}
                            onChange={e => setPassword(e.target.value)}
                            placeholder="••••••••"
                            autoComplete="current-password"
                            disabled={step === 'scanning'}
                            required
                        />
                    </div>

                    {statusMsg && <div className="error-msg" style={{ background: 'transparent', border: 'none', color: step === 'error' ? '#ff6b6b' : '#f59e0b' }}>{statusMsg}</div>}

                    <button type="submit" disabled={btnDisabled} className="login-btn-faculty">
                        {btnLabel()}
                    </button>
                </form>

                {/* Camera / biometric preview (kept but visually compact inside the same card) */}
                <div style={{ marginTop: 18 }}>
                    {cameraActive ? (
                        <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
                            <video
                                ref={videoRef}
                                autoPlay
                                playsInline
                                muted
                                style={{ width: 120, height: 90, borderRadius: 8, objectFit: 'cover', background: 'black' }}
                            />
                            <div style={{ fontSize: 12, color: '#cbd5e1' }}>
                                {step === 'scanning' ? 'Scanning face…' : faceReady ? 'Camera active' : 'Camera ready'}
                                {faceReady && !fallback && (
                                    <div style={{ marginTop: 6, fontSize: 11, color: '#94a3b8' }}>🔒 Biometric reference: <em>Shanjay Photo.jpg</em></div>
                                )}
                            </div>
                        </div>
                    ) : (
                        <div style={{ fontSize: 12, color: '#94a3b8', textAlign: 'center' }}>
                            {faceReady ? 'Biometric ready — camera access required' : fallback ? 'Credentials-only mode' : 'Loading…'}
                        </div>
                    )}
                </div>

                <button type="button" className="text-btn" onClick={onBack} style={{ marginTop: 18 }}>
                    Back to Home
                </button>
            </div>
        </div>
    );
};

export default AdminLogin;
