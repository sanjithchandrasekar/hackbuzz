import React, { useState } from 'react';
import './StudentLogin.css';
import API_BASE_URL from '../config/api';

const StudentLogin = ({ onLogin, onBack }) => {
    const [rollNumber, setRollNumber] = useState('');
    const [error, setError] = useState('');
    const [loading, setLoading] = useState(false);

    const handleSubmit = async (e) => {
        e.preventDefault();
        setError('');
        setLoading(true);

        try {
            const response = await fetch(`${API_BASE_URL}/student/login`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ rollNumber })
            });

            const data = await response.json();

            if (data.success) {
                onLogin(data);
            } else {
                setError(data.error || 'Login failed');
            }
        } catch (err) {
            //setError('System error. Please try again.');
            setError(err.message || 'System error. Please try again.');
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="student-login-container">
            <div className="student-login-card">
                <div className="brand-header">
                    <div className="brand-logo"></div>
                    <h2>Student Portal</h2>
                    <p>Access your attendance dashboard</p>
                </div>

                <form onSubmit={handleSubmit}>
                    <div className="input-group">
                        <label>Roll Number / Register Number</label>
                        <input
                            type="text"
                            value={rollNumber}
                            onChange={(e) => setRollNumber(e.target.value.toUpperCase())}
                            placeholder="e.g. 24CSR123"
                            required
                        />
                    </div>

                    {error && <div className="error-msg">{error}</div>}

                    <button type="submit" className="login-btn" disabled={loading}>
                        {loading ? 'Verifying...' : 'Login'}
                    </button>

                    <button type="button" className="text-btn" onClick={onBack}>
                        Back to Home
                    </button>
                </form>
            </div>
        </div>
    );
};

export default StudentLogin;
