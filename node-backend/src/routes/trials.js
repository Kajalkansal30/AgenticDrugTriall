const express = require('express');
const { proxyToPython } = require('../utils/pythonClient');
const { authenticateToken } = require('../middleware/auth');

const router = express.Router();

router.get('/', authenticateToken, async (req, res) => {
    try {
        const createdBy = req.query.created_by;
        const url = createdBy ? `/api/trials?created_by=${encodeURIComponent(createdBy)}` : '/api/trials';
        const data = await proxyToPython(url);
        res.json(data);
    } catch (error) {
        res.status(error.status || 500).json({ error: error.message });
    }
});

router.post('/', authenticateToken, async (req, res) => {
    try {
        const data = await proxyToPython('/api/trials', 'POST', req.body);
        res.json(data);
    } catch (error) {
        res.status(error.status || 500).json({ error: error.message });
    }
});

router.get('/state/:trialId', authenticateToken, async (req, res) => {
    try {
        const data = await proxyToPython(`/api/trials/state/${req.params.trialId}`);
        res.json(data);
    } catch (error) {
        res.status(error.status || 500).json({ error: error.message });
    }
});

router.get('/:trialId', authenticateToken, async (req, res) => {
    try {
        const data = await proxyToPython(`/api/trials/${req.params.trialId}`);
        res.json(data);
    } catch (error) {
        res.status(error.status || 500).json({ error: error.message });
    }
});

router.post('/:trialId/run-pipeline', authenticateToken, async (req, res) => {
    try {
        const data = await proxyToPython(`/api/trials/${req.params.trialId}/run-pipeline`, 'POST', req.body);
        res.json(data);
    } catch (error) {
        res.status(error.status || 500).json({ error: error.message });
    }
});

module.exports = router;
