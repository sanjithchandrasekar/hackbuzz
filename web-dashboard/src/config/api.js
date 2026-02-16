/**
 * API Configuration
 * Handles different API endpoints for development and production
 */

const getApiBaseUrl = () => {
    // Check if we're in development (localhost)
    if (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1') {
        return 'http://localhost:3001/api';
    }
    
    // Production: Use environment variable or fallback
    // Set REACT_APP_API_URL in Vercel environment variables
    return process.env.REACT_APP_API_URL || 'https://attendance-system-n4w1.onrender.com/api';
};

export const API_BASE_URL = getApiBaseUrl();

export default API_BASE_URL;
