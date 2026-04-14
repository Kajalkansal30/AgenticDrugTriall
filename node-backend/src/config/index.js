require('dotenv').config();

module.exports = {
    port: process.env.PORT || 4500,
    jwtSecret: process.env.JWT_SECRET || (() => { throw new Error('JWT_SECRET environment variable is required'); })(),
    pythonBackendUrl: process.env.PYTHON_BACKEND_URL || 'http://localhost:8301',
    corsOrigins: (process.env.CORS_ORIGINS || 'http://localhost:3200').split(','),
    nodeEnv: process.env.NODE_ENV || 'development',
};
