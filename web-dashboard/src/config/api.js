/**
 * API Configuration
 * Smartly selects API base based on environment
 */

const getApiBaseUrl = () => {
    const isLocal = window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';

    // In production (Vercel), we use /api same-origin proxy
    if (!isLocal) return '/api';

    // In local development, the backend usually runs on 3001
    return 'http://localhost:3001/api';
};

export const API_BASE_URL = getApiBaseUrl();

export default API_BASE_URL;
