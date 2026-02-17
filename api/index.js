export default (req, res) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.json({
        name: 'Attendance System API',
        version: '1.0.0',
        status: 'running',
        endpoints: {
            health: '/api/health',
            studentLogin: '/api/student-login',
            courses: '/api/courses'
        },
        documentation: 'https://github.com/Shanjay-M/attendance-system',
        timestamp: new Date().toISOString()
    });
};
