import React, { useState } from 'react';
import './FacultyLogin.css';
import API_BASE_URL from '../config/api';

const FacultyLogin = ({ onLogin, onBack }) => {
    const [name, setName] = useState('');
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');



    // Test API connectivity
    const testApiConnection = async () => {
        try {
            console.log('Testing API connectivity...');
            console.log('API Base URL:', API_BASE_URL);
            
            const testUrl = `${API_BASE_URL}/health`;
            console.log('Testing URL:', testUrl);
            
            const response = await fetch(testUrl, {
                method: 'GET',
                headers: { 'Content-Type': 'application/json' }
            });
            
            console.log('Test response status:', response.status);
            console.log('Test response headers:', Object.fromEntries(response.headers.entries()));
            
            if (response.ok) {
                const data = await response.json();
                console.log('Test successful:', data);
                return true;
            } else {
                console.log('Test failed with status:', response.status);
                return false;
            }
        } catch (err) {
            console.error('Test failed with error:', err);
            console.error('Error type:', err.name);
            console.error('Error message:', err.message);
            return false;
        }
    };

    const handleLogin = async (e) => {
        e.preventDefault();
        setLoading(true);
        setError('');

        // Force console logs to appear even if fetch fails completely
        console.log('=== FACULTY LOGIN ATTEMPT START ===');
        console.log('Faculty name:', name);
        console.log('API_BASE_URL:', API_BASE_URL);
        console.log('Full URL:', `${API_BASE_URL}/faculty/login`);
        console.log('Attempting fetch...');

        try {
            const controller = new AbortController();
            const timeoutId = setTimeout(() => controller.abort(), 10000); // 10 second timeout

            const res = await fetch(`${API_BASE_URL}/faculty/login`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ name }),
                signal: controller.signal
            });

            clearTimeout(timeoutId);
            console.log('Fetch completed successfully');

            console.log('Response status:', res.status);
            console.log('Response headers:', Object.fromEntries(res.headers.entries()));

            // Check if response is HTML (error page) instead of JSON
            const contentType = res.headers.get('content-type');
            if (!contentType || !contentType.includes('application/json')) {
                const htmlText = await res.text();
                console.error('API returned HTML instead of JSON:', htmlText.substring(0, 200));
                setError('Server error. Please try again later.');
                return;
            }

            const data = await res.json();
            console.log('Response data:', data);

            if (data.success) {
                console.log('Login successful for faculty:', data.faculty);
                onLogin(data.faculty);
            } else {
                console.log('Login failed:', data.error);
                setError(data.error || 'Login failed');
            }
        } catch (err) {
            console.log('=== CATCH BLOCK REACHED ===');
            console.error('Error type:', err.name);
            console.error('Error message:', err.message);
            console.error('Error stack:', err.stack);
            console.error('Full error object:', err);

            if (err.name === 'TypeError') {
                if (err.message.includes('fetch')) {
                    console.error('NETWORK ERROR: Fetch failed - check if backend is running');
                    setError('Network error: Backend server may not be running. Please check if the server is active on port 3001.');
                } else if (err.message.includes('Failed to fetch')) {
                    console.error('CORS ERROR: Cross-origin request blocked');
                    setError('CORS error: Cross-origin request blocked. Please check server configuration.');
                } else {
                    console.error('TYPE ERROR: Unknown type error occurred');
                    setError('Type error: ' + err.message);
                }
            } else if (err.name === 'AbortError') {
                console.error('TIMEOUT ERROR: Request timed out after 10 seconds');
                setError('Timeout error: Server took too long to respond. Please check if the backend server is running.');
            } else {
                console.error('UNKNOWN ERROR: Unexpected error occurred');
                setError('Unexpected error: ' + err.message);
            }
        } finally {
            console.log('=== FACULTY LOGIN ATTEMPT END ===');
            setLoading(false);
        }
    };

    const handleForceUpdate = async () => {
        if (!window.confirm("Update Faculty List in Database?")) return;
        setLoading(true);
        try {
            const res = await fetch(`${API_BASE_URL}/admin/seed-faculty`, { method: 'POST' });

            // Check if response is HTML (error page) instead of JSON
            const contentType = res.headers.get('content-type');
            if (!contentType || !contentType.includes('application/json')) {
                const htmlText = await res.text();
                console.error('API returned HTML instead of JSON:', htmlText.substring(0, 200));
                alert('Server error. Please try again later.');
                return;
            }

            const d = await res.json();
            if (d.success) {
                alert('Success! Try logging in now.');
            } else {
                alert('Failed: ' + d.error);
            }
        } catch (e) {
            console.error('Force update error:', e);
            alert('Connection Error: ' + (e.message || 'Please try again later'));
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="faculty-login-container">
            {/* <button className="back-btn-login" onClick={onBack}>Back</button> */}
            <div className="login-box-faculty">
                <h2>Faculty Portal</h2>
                <div className="login-subtitle">Access Faculty Dashboard</div>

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
                        {loading ? 'Verifying...' : 'Login'}
                    </button>

                    <button type="button" className="text-btn" onClick={onBack}>
                        Back to Home
                    </button>

                    {/* <div className="hint-text">
                        Try: <b onClick={() => setName('Shanthi N')}>Shanthi N</b>

                        <div style={{ marginTop: 15, borderTop: '1px solid rgba(255,255,255,0.1)', paddingTop: 10 }}>
                            <span
                                onClick={handleForceUpdate}
                                style={{ cursor: 'pointer', color: '#fbbf24', fontSize: '11px', textDecoration: 'underline' }}
                            >
                                Name not found? Click to Update Database.
                            </span>
                        </div>
                    </div> */}
                </form>
            </div>
        </div>
    );
};
export default FacultyLogin;
