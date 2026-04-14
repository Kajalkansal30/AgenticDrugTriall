const express = require('express');
const multer = require('multer');
const axios = require('axios');
const FormData = require('form-data');
const fs = require('fs');
const path = require('path');
const { authenticateToken } = require('../middleware/auth');
const { proxyToPython } = require('../utils/pythonClient');
const config = require('../config');

const router = express.Router();
const upload = multer({ dest: '/tmp/fda_uploads/', limits: { fileSize: 50 * 1024 * 1024 } });

router.post('/upload', authenticateToken, upload.single('file'), async (req, res) => {
    try {
        const file = req.file;
        if (!file) return res.status(400).json({ error: 'No file uploaded' });

        const form = new FormData();
        form.append('file', fs.createReadStream(file.path), file.originalname);
        if (req.body.trial_id) form.append('trial_id', req.body.trial_id);
        if (req.body.phase) form.append('phase', req.body.phase);
        if (req.user && req.user.username) form.append('created_by', req.user.username);

        const response = await axios.post(
            `${config.pythonBackendUrl}/api/fda/upload`,
            form,
            { headers: { ...form.getHeaders() }, timeout: 300000 }
        );

        fs.unlink(file.path, () => {});
        res.json(response.data);
    } catch (error) {
        res.status(error.response?.status || 500).json({
            error: error.response?.data?.detail || error.message
        });
    }
});

router.get('/status/:docId', authenticateToken, async (req, res) => {
    try {
        const data = await proxyToPython(`/api/fda/status/${req.params.docId}`);
        res.json(data);
    } catch (error) {
        res.status(error.status || 500).json({ error: error.message });
    }
});

router.get('/documents', authenticateToken, async (req, res) => {
    try {
        const data = await proxyToPython('/api/fda/documents');
        res.json(data);
    } catch (error) {
        res.status(error.status || 500).json({ error: error.message });
    }
});

router.get('/filled', authenticateToken, async (req, res) => {
    try {
        const trialId = req.query.trial_id;
        const url = trialId ? `/api/fda/filled?trial_id=${encodeURIComponent(trialId)}` : '/api/fda/filled';
        const data = await proxyToPython(url);
        res.json(data);
    } catch (error) {
        res.status(error.status || 500).json({ error: error.message });
    }
});

router.get('/preview/:filename', async (req, res) => {
    try {
        const response = await axios({
            method: 'GET',
            url: `${config.pythonBackendUrl}/api/fda/preview/${req.params.filename}`,
            responseType: 'stream',
        });
        res.removeHeader('Cross-Origin-Opener-Policy');
        res.removeHeader('Cross-Origin-Embedder-Policy');
        res.removeHeader('Cross-Origin-Resource-Policy');
        res.removeHeader('X-Content-Type-Options');
        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader('Content-Disposition', `inline; filename="${req.params.filename}"`);
        res.setHeader('X-Frame-Options', 'SAMEORIGIN');
        res.setHeader('Content-Security-Policy', "frame-ancestors 'self' https://ai.veersalabs.com");
        res.setHeader('Cache-Control', 'public, max-age=3600');
        if (response.headers['content-length']) {
            res.setHeader('Content-Length', response.headers['content-length']);
        }
        response.data.pipe(res);
    } catch (error) {
        res.status(error.response?.status || 500).json({ error: 'PDF not found' });
    }
});

router.get('/download/:filename', async (req, res) => {
    try {
        const response = await axios({
            method: 'GET',
            url: `${config.pythonBackendUrl}/api/fda/download/${req.params.filename}`,
            responseType: 'stream',
        });
        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader('Content-Disposition', `attachment; filename="${req.params.filename}"`);
        response.data.pipe(res);
    } catch (error) {
        res.status(error.response?.status || 500).json({ error: 'PDF not found' });
    }
});

router.get('/trial-state/:trialId', authenticateToken, async (req, res) => {
    try {
        const data = await proxyToPython(`/api/fda/trial-state/${req.params.trialId}`);
        res.json(data);
    } catch (error) {
        res.status(error.status || 500).json({ error: error.message });
    }
});

router.get('/trial-states', authenticateToken, async (req, res) => {
    try {
        const data = await proxyToPython('/api/fda/trial-states');
        res.json(data);
    } catch (error) {
        res.status(error.status || 500).json({ error: error.message });
    }
});

router.post('/sign/:trialId', authenticateToken, async (req, res) => {
    try {
        const response = await axios.post(
            `${config.pythonBackendUrl}/api/fda/sign/${req.params.trialId}`,
            req.body,
            { headers: { 'Content-Type': 'application/json' }, timeout: 30000 }
        );
        res.json(response.data);
    } catch (error) {
        res.status(error.response?.status || 500).json({
            error: error.response?.data?.detail || error.message
        });
    }
});

router.get('/signature/:trialId', authenticateToken, async (req, res) => {
    try {
        const data = await proxyToPython(`/api/fda/signature/${req.params.trialId}`);
        res.json(data);
    } catch (error) {
        res.status(error.status || 500).json({ error: error.message });
    }
});

router.get('/fields/:trialId', authenticateToken, async (req, res) => {
    try {
        const data = await proxyToPython(`/api/fda/fields/${req.params.trialId}`);
        res.json(data);
    } catch (error) {
        res.status(error.status || 500).json({ error: error.message });
    }
});

router.put('/fields/:trialId', authenticateToken, async (req, res) => {
    try {
        const response = await axios.put(
            `${config.pythonBackendUrl}/api/fda/fields/${req.params.trialId}`,
            req.body,
            { headers: { 'Content-Type': 'application/json' }, timeout: 30000 }
        );
        res.json(response.data);
    } catch (error) {
        res.status(error.response?.status || 500).json({
            error: error.response?.data?.detail || error.message
        });
    }
});

module.exports = router;
