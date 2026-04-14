const express = require('express');
const { proxyToPython } = require('../utils/pythonClient');
const { authenticateToken } = require('../middleware/auth');

const router = express.Router();

router.get('/status', authenticateToken, async (req, res) => {
    try {
        const data = await proxyToPython('/api/agents/status');
        res.json(data);
    } catch (error) {
        res.status(error.status || 500).json({ error: error.message });
    }
});

router.get('/pipelines', authenticateToken, async (req, res) => {
    try {
        const data = await proxyToPython('/api/agents/pipelines');
        res.json(data);
    } catch (error) {
        res.status(error.status || 500).json({ error: error.message });
    }
});

router.get('/catalog', authenticateToken, async (req, res) => {
    try {
        const data = await proxyToPython('/api/agents/catalog');
        res.json(data);
    } catch (error) {
        res.status(error.status || 500).json({ error: error.message });
    }
});

router.post('/trigger', authenticateToken, async (req, res) => {
    try {
        const data = await proxyToPython('/api/agents/trigger', 'POST', req.body);
        res.json(data);
    } catch (error) {
        res.status(error.status || 500).json({ error: error.message });
    }
});

module.exports = router;
