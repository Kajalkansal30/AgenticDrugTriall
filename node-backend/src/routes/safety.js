const express = require('express');
const { proxyToPython } = require('../utils/pythonClient');
const { authenticateToken } = require('../middleware/auth');

const router = express.Router();

router.post('/report', authenticateToken, async (req, res) => {
    try {
        const data = await proxyToPython('/api/safety/report', 'POST', req.body);
        res.json(data);
    } catch (error) {
        res.status(error.status || 500).json({ error: error.message });
    }
});

router.get('/signals/:trialId', authenticateToken, async (req, res) => {
    try {
        const data = await proxyToPython(`/api/safety/signals/${req.params.trialId}`);
        res.json(data);
    } catch (error) {
        res.status(error.status || 500).json({ error: error.message });
    }
});

module.exports = router;
