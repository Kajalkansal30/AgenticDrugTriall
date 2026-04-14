const express = require('express');
const { proxyToPython } = require('../utils/pythonClient');
const { authenticateToken } = require('../middleware/auth');

const router = express.Router();

router.get('/recent', authenticateToken, async (req, res) => {
    try {
        const data = await proxyToPython('/api/events/recent');
        res.json(data);
    } catch (error) {
        res.status(error.status || 500).json({ error: error.message });
    }
});

router.get('/trial/:trialId', authenticateToken, async (req, res) => {
    try {
        const data = await proxyToPython(`/api/events/trial/${req.params.trialId}`);
        res.json(data);
    } catch (error) {
        res.status(error.status || 500).json({ error: error.message });
    }
});

router.post('/publish', authenticateToken, async (req, res) => {
    try {
        const data = await proxyToPython('/api/events/publish', 'POST', req.body);
        res.json(data);
    } catch (error) {
        res.status(error.status || 500).json({ error: error.message });
    }
});

module.exports = router;
