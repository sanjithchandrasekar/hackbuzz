import React, { useState } from 'react';
import './UnifiedLogin.css';
import API_BASE_URL from '../config/api';

const UnifiedLogin = ({ onLogin, onBack, isAdminOnly = false }) => {
    const [identifier, setIdentifier] = useState(isAdminOnly ? 'admin' : ''); // Roll No, Name, or Username
    const [password, setPassword] = useState(''); // Password (Admin)
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');

    const handleLogin = async (e) => {
        e.preventDefault();
        setLoading(true);
        setError('');

        try {
            const response = await fetch(`${API_BASE_URL}/auth/unified`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ identifier, password })
            });

            const data = await response.json();

            if (data.success) {
                // Success: role will be 'student', 'faculty', or 'admin' 
                onLogin({ role: data.role, data: data.user, isFirstTime: data.isFirstTime });
            } else {
                setError(data.error || 'Authentication failed. Please check your credentials.');
            }
        } catch (err) {
            setError('Connection error. Please try again later.');
            console.error('Unified login error:', err);
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="unified-login-container">
            <div className="login-glass-card">
                <div className="login-header">
                    <div className="login-logo">
                        <div className="logo-icon"></div>
                    </div>
                    <h1>{isAdminOnly ? 'Admin Portal' : 'System Access'}</h1>
                    <p>{isAdminOnly ? 'Administrative credentials required' : 'Enter your ID to sign into your portal'}</p>
                </div>

                <form className="login-form-unified" onSubmit={handleLogin}>
                    <div className="input-box">
                        <label>{isAdminOnly ? 'Admin Username' : 'Identity (Roll Number / Name / Username)'}</label>
                        <input
                            type="text"
                            placeholder={isAdminOnly ? "Enter Username" : "Enter your Roll No, Name, or Admin username"}
                            value={identifier}
                            onChange={(e) => setIdentifier(e.target.value)}
                            required
                        />
                    </div>

                    <div className="input-box">
                        <label>Password {identifier.toLowerCase() === 'admin' && <span style={{ color: '#ff4d4d' }}>*</span>}</label>
                        <input
                            type="password"
                            placeholder={identifier.toLowerCase() === 'admin' ? "Enter Admin Password" : "Optional for Students & Faculty"}
                            value={password}
                            onChange={(e) => setPassword(e.target.value)}
                        />
                    </div>

                    {error && <div className="error-message-unified">{error}</div>}

                    <button type="submit" className="login-submit-btn" disabled={loading}>
                        {loading ? <div className="spinner"></div> : 'Sign In'}
                    </button>
                </form>

                <button className="back-link-btn" onClick={onBack}>
                    Return to Landing Page
                </button>

                <div className="login-footer">
                    <p>&copy; 2026 KEC Attendance Intelligence System</p>
                </div>
            </div>
        </div>
    );
};

export default UnifiedLogin;
