const express = require('express');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const { PrismaClient } = require('@prisma/client');
const config = require('../config');

const router = express.Router();
const prisma = new PrismaClient();

router.post('/login', async (req, res) => {
    try {
        const { username, password } = req.body;
        if (!username || !password) {
            return res.status(400).json({ error: 'Username and password required' });
        }

        const user = await prisma.user.findUnique({ where: { username } });
        if (!user) {
            return res.status(401).json({ error: 'Invalid credentials' });
        }

        const valid = await bcrypt.compare(password, user.passwordHash);
        if (!valid) {
            return res.status(401).json({ error: 'Invalid credentials' });
        }

        await prisma.user.update({
            where: { id: user.id },
            data: { lastLogin: new Date() },
        });

        const token = jwt.sign(
            { id: user.id, username: user.username, role: user.role, fullName: user.fullName },
            config.jwtSecret,
            { expiresIn: '24h' }
        );

        res.json({
            token,
            user: {
                id: user.id,
                username: user.username,
                email: user.email,
                fullName: user.fullName,
                role: user.role,
            },
        });
    } catch (error) {
        console.error('[AUTH] Login error:', error.message);
        res.status(500).json({ error: 'Authentication failed' });
    }
});

router.post('/register', async (req, res) => {
    try {
        const { username, password, email, fullName, role } = req.body;
        if (!username || !password) {
            return res.status(400).json({ error: 'Username and password required' });
        }

        const existing = await prisma.user.findUnique({ where: { username } });
        if (existing) {
            return res.status(409).json({ error: 'Username already exists' });
        }

        const passwordHash = await bcrypt.hash(password, 12);
        const user = await prisma.user.create({
            data: {
                username,
                passwordHash,
                email: email || null,
                fullName: fullName || null,
                role: role || 'CRA',
            },
        });

        res.status(201).json({
            id: user.id,
            username: user.username,
            role: user.role,
        });
    } catch (error) {
        console.error('[AUTH] Register error:', error.message);
        res.status(500).json({ error: 'Registration failed' });
    }
});

module.exports = router;
