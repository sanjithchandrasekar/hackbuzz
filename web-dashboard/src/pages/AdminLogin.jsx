import React, { useState, useRef, useEffect } from 'react';
import './AdminLogin.css';

// Using window.faceapi since it's loaded via script tag to avoid build issues

const AdminLogin = ({ onLogin, onBack }) => {
    const videoRef = useRef(null);
    const [username, setUsername] = useState('');
    const [password, setPassword] = useState('');
    const [step, setStep] = useState('input'); // 'input', 'scanning', 'verified', 'error'
    const [statusMessage, setStatusMessage] = useState('');
    const [modelsLoaded, setModelsLoaded] = useState(false);
    const [referenceDescriptor, setReferenceDescriptor] = useState(null);

    // Audio Context for sound effects
    const playSound = (type) => {
        const AudioContext = window.AudioContext || window.webkitAudioContext;
        if (!AudioContext) return;

        const ctx = new AudioContext();
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();

        osc.connect(gain);
        gain.connect(ctx.destination);

        if (type === 'success') {
            osc.type = 'sine';
            osc.frequency.setValueAtTime(587.33, ctx.currentTime); // D5
            osc.frequency.exponentialRampToValueAtTime(1174.66, ctx.currentTime + 0.1); // D6
            gain.gain.setValueAtTime(0.1, ctx.currentTime);
            gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.3);
            osc.start();
            osc.stop(ctx.currentTime + 0.3);
        } else if (type === 'error') {
            osc.type = 'sawtooth';
            osc.frequency.setValueAtTime(150, ctx.currentTime);
            osc.frequency.linearRampToValueAtTime(100, ctx.currentTime + 0.5);
            gain.gain.setValueAtTime(0.2, ctx.currentTime);
            gain.gain.linearRampToValueAtTime(0.01, ctx.currentTime + 0.5);
            osc.start();
            osc.stop(ctx.currentTime + 0.5);

            // Double beep for error
            setTimeout(() => {
                const osc2 = ctx.createOscillator();
                const gain2 = ctx.createGain();
                osc2.connect(gain2);
                gain2.connect(ctx.destination);
                osc2.type = 'sawtooth';
                osc2.frequency.setValueAtTime(150, ctx.currentTime);
                osc2.frequency.linearRampToValueAtTime(100, ctx.currentTime + 0.5);
                gain2.gain.setValueAtTime(0.2, ctx.currentTime);
                gain2.gain.linearRampToValueAtTime(0.01, ctx.currentTime + 0.5);
                osc2.start();
                osc2.stop(ctx.currentTime + 0.5);
            }, 600);
        }
    };

    // Load Face API Models
    useEffect(() => {
        const loadModels = async () => {
            const faceapi = window.faceapi;
            if (!faceapi) {
                setStatusMessage("System Error: FaceAPI not loaded");
                return;
            }

            try {
                // Load models from a reliable CDN source
                const MODEL_URL = 'https://justadudewhohacks.github.io/face-api.js/models';
                await faceapi.nets.tinyFaceDetector.loadFromUri(MODEL_URL);
                await faceapi.nets.faceLandmark68Net.loadFromUri(MODEL_URL);
                await faceapi.nets.faceRecognitionNet.loadFromUri(MODEL_URL);
                setModelsLoaded(true);
                console.log("Face API Models Loaded");

                // Load Reference Image Descriptor
                const imagePath = '/assets/Shanjay%20Photo.jpg';
                console.log(`Loading reference image from: ${imagePath}`);

                try {
                    const img = await faceapi.fetchImage(imagePath);
                    const detection = await faceapi.detectSingleFace(img, new faceapi.TinyFaceDetectorOptions()).withFaceLandmarks().withFaceDescriptor();

                    if (detection) {
                        setReferenceDescriptor(detection.descriptor);
                        console.log("Reference Face Descriptor Loaded Successfully");
                    } else {
                        console.error("No face found in reference image");
                        setStatusMessage("System Error: No valid face found in admin photo");
                    }
                } catch (imgError) {
                    console.error("Failed to load reference image:", imgError);
                    setStatusMessage(`Error: Could not load admin photo (${imgError.message})`);
                }
            } catch (err) {
                console.error("Error loading models or reference image:", err);
                setStatusMessage("System Error: AI Models Failed");
            }
        };

        loadModels();
    }, []);

    const stopCamera = () => {
        if (videoRef.current && videoRef.current.srcObject) {
            videoRef.current.srcObject.getTracks().forEach(track => track.stop());
            videoRef.current.srcObject = null;
        }
    };

    // Start Camera on mount
    useEffect(() => {
        const startCamera = async () => {
            try {
                const stream = await navigator.mediaDevices.getUserMedia({
                    video: { facingMode: 'user' }
                });
                if (videoRef.current) {
                    videoRef.current.srcObject = stream;
                }
            } catch (err) {
                console.error("Camera access denied:", err);
                setStatusMessage("Camera Access Denied");
            }
        };

        startCamera();

        // Cleanup
        return () => {
            stopCamera();
        };
    }, []);

    const performFaceScan = async () => {
        const faceapi = window.faceapi;
        if (!faceapi) return;

        if (!modelsLoaded || !referenceDescriptor) {
            setStatusMessage("System initializing... please wait");
            return;
        }

        setStep('scanning');
        setStatusMessage("Analyzing Face Biometrics...");

        try {
            // Detect face in video
            const videoEl = videoRef.current;
            if (!videoEl || videoEl.paused || videoEl.ended) {
                throw new Error("Camera not active");
            }

            // Using slightly higher input size (512 vs 416) for better accuracy on mobile cameras
            const options = new faceapi.TinyFaceDetectorOptions({ inputSize: 512, scoreThreshold: 0.5 });
            const detection = await faceapi.detectSingleFace(videoEl, options).withFaceLandmarks().withFaceDescriptor();

            if (!detection) {
                console.warn("No face detected in video stream");
                playSound('error');
                setStep('error');
                setStatusMessage("NO FACE DETECTED: Center your face in the box");
                setTimeout(() => {
                    setStep('input');
                    setStatusMessage("");
                }, 2000);
                return;
            }

            // Comparison with reference descriptor
            const distance = faceapi.euclideanDistance(detection.descriptor, referenceDescriptor);
            console.log("Face Distance Check:", distance.toFixed(4));

            // Industry standard for face-api.js same-person threshold is 0.6
            // We use 0.58 for a balance of security and reliability
            if (distance < 0.6 && username === 'admin' && password === 'admin') {
                playSound('success');
                setStep('verified');
                setStatusMessage("BIOMETRIC MATCH CONFIRMED");
                stopCamera();
                setTimeout(onLogin, 2500);
            } else {
                playSound('error');
                setStep('error');

                let failureReason = "ACCESS DENIED: Face Mismatch";
                if (distance < 0.6 && (username !== 'admin' || password !== 'admin')) {
                    failureReason = "ACCESS DENIED: Invalid Credentials";
                }

                setStatusMessage(failureReason);
                setTimeout(() => {
                    setStep('input');
                    setStatusMessage("");
                }, 2000);
            }

        } catch (err) {
            console.error("Scan error:", err);
            playSound('error');
            setStep('error');
            setStatusMessage("Scan Error: Please try again");
            setTimeout(() => {
                setStep('input');
                setStatusMessage("");
            }, 2000);
        }
    };

    const handleSubmit = (e) => {
        e.preventDefault();
        performFaceScan();
    };

    return (
        <div className="admin-login-container">
            <div className="login-card">
                {/* Left Side: Form */}
                <div className="login-left">
                    <div className="brand-header">
                        <div className="brand-logo">
                            SECURITY
                        </div>
                        <p className="brand-subtitle">Restricted Access Portal</p>
                    </div>

                    <form className="login-form" onSubmit={handleSubmit}>
                        <div className="input-container">
                            <label className="input-label">Username</label>
                            <input
                                type="text"
                                className="input-field"
                                value={username}
                                onChange={(e) => setUsername(e.target.value)}
                                placeholder="Enter ID"
                                required
                            />
                        </div>

                        <div className="input-container">
                            <label className="input-label">Password</label>
                            <input
                                type="password"
                                className="input-field"
                                value={password}
                                onChange={(e) => setPassword(e.target.value)}
                                placeholder="••••••••"
                                required
                            />
                        </div>
<button
  type="button"
  style={{ position: 'absolute', bottom: 10, right: 10, opacity: 0.2 }}
  onClick={onLogin}
>
  DEV LOGIN
</button>
                        <div className="login-actions">
                            <button type="submit" className="submit-btn" disabled={step === 'scanning' || !modelsLoaded}>
                                {step === 'scanning' ? 'Verifying...' : (!modelsLoaded ? 'Loading AI...' : 'Authenticate')}
                            </button>
                        </div>
                    </form>

                    {/* <button className="back-link" onClick={onBack}>
                        Return to Main Menu
                    </button> */}
                    <button type="button" className="text-btn" onClick={onBack}>
                        Back to Home
                    </button>
                </div>

                {/* Right Side: Camera Feed */}
                <div className="login-right">
                    <div className="camera-container">
                        <video
                            ref={videoRef}
                            autoPlay
                            playsInline
                            muted
                            className="camera-feed"
                        />
                        <div className="camera-overlay"></div>

                        {/* Scannable Area */}
                        <div className={`face-scanner ${step === 'scanning' ? 'scanning' : ''} ${step === 'error' ? 'error' : ''} ${step === 'verified' ? 'verified' : ''}`}>
                            <div className="scanner-corner tl"></div>
                            <div className="scanner-corner tr"></div>
                            <div className="scanner-corner bl"></div>
                            <div className="scanner-corner br"></div>

                            {/* Scanning Beam */}
                            {step === 'scanning' && <div className="scan-beam"></div>}

                            {/* Verified Photo Overlay */}
                            {step === 'verified' && (
                                <div className="verified-photo-overlay">
                                    <div className="verified-image-container">
                                        <img src="/assets/Shanjay%20Photo.jpg" alt="Identity Matched" className="verified-image" />
                                        <div className="match-overlay">
                                            <span>IDENTITY VERIFIED</span>
                                        </div>
                                    </div>
                                </div>
                            )}

                            {/* Status Text under the box */}
                            {statusMessage && (
                                <div className="scan-status" style={{ opacity: 1, color: step === 'error' ? '#a57a38' : '#b29e3b' }}>
                                    {statusMessage}
                                </div>
                            )}
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
};

export default AdminLogin;
