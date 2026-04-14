const express = require('express');
const authRoutes = require('./auth');
const trialRoutes = require('./trials');
const agentRoutes = require('./agents');
const gateRoutes = require('./gates');
const auditRoutes = require('./audit');
const patientRoutes = require('./patients');
const safetyRoutes = require('./safety');
const chatRoutes = require('./chat');
const eventRoutes = require('./events');
const fdaRoutes = require('./fda');
const monitoringRoutes = require('./monitoring');

const router = express.Router();

router.use('/auth', authRoutes);
router.use('/trials', trialRoutes);
router.use('/agents', agentRoutes);
router.use('/gates', gateRoutes);
router.use('/audit', auditRoutes);
router.use('/patients', patientRoutes);
router.use('/safety', safetyRoutes);
router.use('/chat', chatRoutes);
router.use('/events', eventRoutes);
router.use('/fda', fdaRoutes);
router.use('/monitoring', monitoringRoutes);

router.get('/health', (req, res) => {
    res.json({ status: 'healthy', service: 'agentictrial-node-backend', timestamp: new Date().toISOString() });
});

router.get('/stream/agents', async (req, res) => {
    try {
        const axios = require('axios');
        const config = require('../config');
        const response = await axios({
            method: 'GET',
            url: `${config.pythonBackendUrl}/api/stream/agents`,
            responseType: 'stream',
            headers: { Accept: 'text/event-stream' },
        });
        res.setHeader('Content-Type', 'text/event-stream');
        res.setHeader('Cache-Control', 'no-cache');
        res.setHeader('Connection', 'keep-alive');
        response.data.pipe(res);
    } catch (error) {
        res.status(500).json({ error: 'Stream unavailable' });
    }
});

router.get('/stream/trial/:trialId', async (req, res) => {
    try {
        const axios = require('axios');
        const config = require('../config');
        const response = await axios({
            method: 'GET',
            url: `${config.pythonBackendUrl}/api/stream/trial/${req.params.trialId}`,
            responseType: 'stream',
            headers: { Accept: 'text/event-stream' },
        });
        res.setHeader('Content-Type', 'text/event-stream');
        res.setHeader('Cache-Control', 'no-cache');
        res.setHeader('Connection', 'keep-alive');
        response.data.pipe(res);
    } catch (error) {
        res.status(500).json({ error: 'Stream unavailable' });
    }
});

module.exports = router;
