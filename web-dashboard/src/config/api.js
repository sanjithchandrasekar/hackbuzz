/**
 * API Configuration
 * Uses Vercel serverless functions at /api
 */

const getApiBaseUrl = () => {
    // All environments use /api (same origin)
    return '/api';
};

export const API_BASE_URL = getApiBaseUrl();

export default API_BASE_URL;
