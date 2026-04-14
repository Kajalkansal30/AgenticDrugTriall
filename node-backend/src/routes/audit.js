const express = require('express');
const { proxyToPython } = require('../utils/pythonClient');
const { authenticateToken } = require('../middleware/auth');

const router = express.Router();

router.get('/logs', authenticateToken, async (req, res) => {
    try {
        const data = await proxyToPython('/api/audit/logs', 'GET', null, req.query);
        res.json(data);
    } catch (error) {
        res.status(error.status || 500).json({ error: error.message });
    }
});

router.get('/decisions', authenticateToken, async (req, res) => {
    try {
        const data = await proxyToPython('/api/audit/decisions', 'GET', null, req.query);
        res.json(data);
    } catch (error) {
        res.status(error.status || 500).json({ error: error.message });
    }
});

router.get('/verify-integrity', authenticateToken, async (req, res) => {
    try {
        const data = await proxyToPython('/api/audit/verify-integrity');
        res.json(data);
    } catch (error) {
        res.status(error.status || 500).json({ error: error.message });
    }
});

module.exports = router;
