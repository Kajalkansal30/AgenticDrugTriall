const axios = require('axios');
const config = require('../config');

const pythonApi = axios.create({
    baseURL: config.pythonBackendUrl,
    timeout: 300000,
    headers: { 'Content-Type': 'application/json' },
});

async function proxyToPython(path, method = 'GET', data = null, params = null) {
    try {
        const response = await pythonApi({
            method,
            url: path,
            data,
            params,
        });
        return response.data;
    } catch (error) {
        const status = error.response?.status || 500;
        const message = error.response?.data?.detail || error.message;
        throw { status, message };
    }
}

module.exports = { pythonApi, proxyToPython };
