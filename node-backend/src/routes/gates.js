const express = require('express');
const { proxyToPython } = require('../utils/pythonClient');
const { authenticateToken } = require('../middleware/auth');

const router = express.Router();

router.get('/pending', authenticateToken, async (req, res) => {
    try {
        const data = await proxyToPython('/api/gates/pending', 'GET', null, req.query);
        res.json(data);
    } catch (error) {
        res.status(error.status || 500).json({ error: error.message });
    }
});

router.get('/history', authenticateToken, async (req, res) => {
    try {
        const data = await proxyToPython('/api/gates/history', 'GET', null, req.query);
        res.json(data);
    } catch (error) {
        res.status(error.status || 500).json({ error: error.message });
    }
});

router.post('/resolve', authenticateToken, async (req, res) => {
    try {
        const data = await proxyToPython('/api/gates/resolve', 'POST', req.body);
        res.json(data);
    } catch (error) {
        res.status(error.status || 500).json({ error: error.message });
    }
});

router.post('/rerun', authenticateToken, async (req, res) => {
    try {
        const data = await proxyToPython('/api/gates/rerun', 'POST', req.body);
        res.json(data);
    } catch (error) {
        res.status(error.status || 500).json({ error: error.message });
    }
});

module.exports = router;
