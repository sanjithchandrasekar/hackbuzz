import React, { useState } from 'react';
import './FacultyLogin.css';
import API_BASE from '../config/api';

const FacultyLogin = ({ onLogin, onBack }) => {
    const [name, setName] = useState('');
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');

    

    const handleLogin = async (e) => {
        e.preventDefault();
        setLoading(true);
        setError('');

        try {
            const res = await fetch(`${API_BASE}/faculty/login`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ name })
            });
            const data = await res.json();
            if (data.success) {
                onLogin(data.faculty);
            } else {
                setError(data.error || 'Login failed');
            }
        } catch (err) {
            setError('Connection error');
        } finally {
            setLoading(false);
        }
    };

    const handleForceUpdate = async () => {
        if (!window.confirm("Update Faculty List in Database?")) return;
        setLoading(true);
        try {
            const res = await fetch(`${API_BASE}/admin/seed-faculty`, { method: 'POST' });
            const d = await res.json();
            if (d.success) {
                alert('Success! Try logging in now.');
            } else {
                alert('Failed: ' + d.error);
            }
        } catch (e) {
            alert('Connection Error');
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="faculty-login-container">
            <button className="back-btn-login" onClick={onBack}>← Back</button>
            <div className="login-box-faculty">
                <h2>👨‍🏫 Faculty Portal</h2>
                <div className="login-subtitle">Sign in with your Name</div>

                <form onSubmit={handleLogin}>
                    <div className="input-group">
                        <label>Faculty Name</label>
                        <input
                            type="text"
                            placeholder="Enter your Name (e.g. Shanthi N)"
                            value={name}
                            onChange={(e) => setName(e.target.value)}
                            required
                        />
                    </div>
                    {error && <div className="error-msg">{error}</div>}
                    <button type="submit" disabled={loading} className="login-btn-faculty">
                        {loading ? 'Verifying...' : 'Access Dashboard'}
                    </button>

                    <div className="hint-text">
                        Try: <b onClick={() => setName('Shanthi N')}>Shanthi N</b>

                        <div style={{ marginTop: 15, borderTop: '1px solid rgba(255,255,255,0.1)', paddingTop: 10 }}>
                            <span
                                onClick={handleForceUpdate}
                                style={{ cursor: 'pointer', color: '#fbbf24', fontSize: '11px', textDecoration: 'underline' }}
                            >
                                ⚠️ Name not found? Click to Update Database.
                            </span>
                        </div>
                    </div>
                </form>
            </div>
        </div>
    );
};
export default FacultyLogin;
