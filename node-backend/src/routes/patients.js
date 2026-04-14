const express = require('express');
const { PrismaClient } = require('@prisma/client');
const { authenticateToken } = require('../middleware/auth');

const router = express.Router();
const prisma = new PrismaClient();

router.get('/', authenticateToken, async (req, res) => {
    res.json({ patients: [], message: 'Patient data served via FHIR integration or uploaded CSV' });
});

module.exports = router;
