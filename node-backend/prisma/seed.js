const { PrismaClient } = require('@prisma/client');
const bcrypt = require('bcrypt');

const prisma = new PrismaClient();

async function main() {
    console.log('[SEED] Starting database seed...');

    // DEV ONLY: These are demo credentials for local development. Do NOT use in production.
    const passwordHash = await bcrypt.hash('admin123', 12);
    const userPasswordHash = await bcrypt.hash('user123', 12);

    const users = [
        { username: 'admin', passwordHash, email: 'admin@agentictrial.com', fullName: 'System Admin', role: 'ADMIN' },
        { username: 'user', passwordHash: userPasswordHash, email: 'user@agentictrial.com', fullName: 'Trial User', role: 'CRA' },
        { username: 'cra_monitor', passwordHash, email: 'cra@agentictrial.com', fullName: 'Sarah Chen', role: 'CRA' },
        { username: 'dr_investigator', passwordHash, email: 'pi@agentictrial.com', fullName: 'Dr. James Wilson', role: 'PRINCIPAL_INVESTIGATOR' },
        { username: 'med_monitor', passwordHash, email: 'monitor@agentictrial.com', fullName: 'Dr. Emily Davis', role: 'MEDICAL_MONITOR' },
        { username: 'data_mgr', passwordHash, email: 'data@agentictrial.com', fullName: 'Michael Park', role: 'DATA_MANAGER' },
        { username: 'reg_affairs', passwordHash, email: 'reg@agentictrial.com', fullName: 'Lisa Thompson', role: 'REGULATORY_AFFAIRS' },
    ];

    for (const user of users) {
        await prisma.user.upsert({
            where: { username: user.username },
            update: {},
            create: user,
        });
    }
    console.log(`[SEED] ${users.length} users created`);

    console.log('[SEED] Database seeded successfully');
    console.log('[SEED] Login credentials: username=admin, password=admin123');
}

main()
    .catch((e) => { console.error(e); process.exit(1); })
    .finally(() => prisma.$disconnect());
