const { PrismaClient } = require('@prisma/client');
const crypto = require('crypto');

const prisma = new PrismaClient();

async function logAudit(agent, action, targetType, targetId, status, details) {
    try {
        const entryHash = crypto
            .createHash('sha256')
            .update(JSON.stringify({ agent, action, targetType, targetId, timestamp: new Date().toISOString() }))
            .digest('hex');

        await prisma.auditEntry.create({
            data: {
                agent,
                action,
                targetType,
                targetId: String(targetId || ''),
                status,
                details: details || {},
                entryHash,
            },
        });
    } catch (error) {
        console.error('[AUDIT] Error logging:', error.message);
    }
}

module.exports = { logAudit };
