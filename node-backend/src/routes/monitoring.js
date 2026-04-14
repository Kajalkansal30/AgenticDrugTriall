const express = require('express');
const { authenticateToken } = require('../middleware/auth');
const { proxyToPython } = require('../utils/pythonClient');

const router = express.Router();

router.get('/overview', authenticateToken, async (req, res) => {
    try {
        const data = await proxyToPython('/api/monitoring/overview');
        res.json(data);
    } catch (error) {
        res.status(error.status || 500).json({ error: error.message });
    }
});

router.get('/enrollment/:trialId', authenticateToken, async (req, res) => {
    try {
        const data = await proxyToPython(`/api/monitoring/enrollment/${req.params.trialId}`);
        res.json(data);
    } catch (error) {
        res.status(error.status || 500).json({ error: error.message });
    }
});

module.exports = router;
