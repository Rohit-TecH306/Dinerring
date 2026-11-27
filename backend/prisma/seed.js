import { getPrismaClient, disconnectDatabase } from '../src/config/prisma.js';
import { hashPassword } from '../src/utils/password.js';

const ADMIN_EMAIL = process.env.SEED_ADMIN_EMAIL || 'admin@dinerring.local';
const ADMIN_PASSWORD = process.env.SEED_ADMIN_PASSWORD || 'Admin1234!';
const ADMIN_NAME = process.env.SEED_ADMIN_NAME || 'Platform Admin';

async function main() {
  const prisma = getPrismaClient();

  const existingUser = await prisma.user.findUnique({
    where: { email: ADMIN_EMAIL },
    include: { assignments: true },
  });

  if (existingUser) {
    console.log(`Platform admin already exists: ${existingUser.email}`);
    return;
  }

  const passwordHash = await hashPassword(ADMIN_PASSWORD);

  const admin = await prisma.user.create({
    data: {
      name: ADMIN_NAME,
      email: ADMIN_EMAIL,
      passwordHash,
      status: 'ACTIVE',
      assignments: {
        create: [{ role: 'PLATFORM_ADMIN' }],
      },
    },
  });

  console.log(`Created platform admin: ${admin.email}`);
}

main()
  .catch((error) => {
    console.error('Seed failed:', error.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    await disconnectDatabase();
  });
