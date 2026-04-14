const express = require('express');
const { proxyToPython } = require('../utils/pythonClient');
const { authenticateToken } = require('../middleware/auth');

const router = express.Router();

router.post('/', authenticateToken, async (req, res) => {
    try {
        const data = await proxyToPython('/api/chat', 'POST', req.body);
        res.json(data);
    } catch (error) {
        res.status(error.status || 500).json({ error: error.message });
    }
});

module.exports = router;
