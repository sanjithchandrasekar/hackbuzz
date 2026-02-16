/**
 * AUTOMATED ATTENDANCE SYSTEM - API Service
 * React Native API integration layer
 */

const API_BASE_URL = process.env.REACT_APP_API_URL || 'http://localhost:3001/api';

/**
 * Custom fetch wrapper with error handling
 */
const apiRequest = async (endpoint, options = {}) => {
    const url = `${API_BASE_URL}${endpoint}`;

    const defaultHeaders = {
        'Content-Type': 'application/json',
        'Accept': 'application/json',
    };

    try {
        const response = await fetch(url, {
            ...options,
            headers: {
                ...defaultHeaders,
                ...options.headers,
            },
        });

        const data = await response.json();

        if (!response.ok) {
            throw new Error(data.error || data.message || 'API request failed');
        }

        return data;
    } catch (error) {
        console.error(`[API] ${endpoint} failed:`, error);
        throw error;
    }
};

/**
 * Attendance API endpoints
 */
export const attendanceApi = {
    /**
     * Submit check-in request with Triple-Lock verification
     */
    checkIn: async (sessionId, checkInData) => {
        return apiRequest(`/check-in`, {
            method: 'POST',
            body: JSON.stringify({
                sessionId,
                ...checkInData,
            }),
        });
    },

    /**
     * Get current session details including active QR hash
     */
    getSession: async (sessionId) => {
        return apiRequest(`/sessions/${sessionId}`);
    },

    /**
     * Get student's attendance history
     */
    getAttendanceHistory: async (studentId, courseId = null) => {
        const params = courseId ? `?courseId=${courseId}` : '';
        return apiRequest(`/students/${studentId}/attendance${params}`);
    },

    /**
     * Get today's sessions for a student
     */
    getTodaySessions: async (studentId) => {
        return apiRequest(`/students/${studentId}/sessions/today`);
    },
};

/**
 * Device API endpoints
 */
export const deviceApi = {
    /**
     * Register device to student account
     */
    registerDevice: async (studentId, deviceData) => {
        return apiRequest(`/students/${studentId}/register-device`, {
            method: 'POST',
            body: JSON.stringify(deviceData),
        });
    },

    /**
     * Verify if device is registered
     */
    verifyDevice: async (studentId, deviceFingerprint) => {
        return apiRequest(`/students/${studentId}/verify-device`, {
            method: 'POST',
            body: JSON.stringify({ deviceFingerprint }),
        });
    },
};

/**
 * Dashboard API endpoints (for admin web app)
 */
export const dashboardApi = {
    /**
     * Get students at risk (< 75% attendance)
     */
    getStudentsAtRisk: async (courseId = null) => {
        const params = courseId ? `?courseId=${courseId}` : '';
        return apiRequest(`/dashboard/students-at-risk${params}`);
    },

    /**
     * Get course attendance summary
     */
    getCourseSummary: async () => {
        return apiRequest(`/dashboard/course-summary`);
    },

    /**
     * Get attendance trends for charts
     */
    getAttendanceTrends: async (days = 30) => {
        return apiRequest(`/dashboard/attendance-trends?days=${days}`);
    },

    /**
     * Get fraud alerts
     */
    getFraudAlerts: async (status = 'pending') => {
        return apiRequest(`/dashboard/fraud-alerts?status=${status}`);
    },

    /**
     * Get dashboard stats
     */
    getStats: async () => {
        return apiRequest(`/dashboard/stats`);
    },
};

export default { attendanceApi, deviceApi, dashboardApi };
