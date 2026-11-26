import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../generated/prisma/client.ts';
import { config } from './env.js';

let prisma;

export function getPrismaClient() {
  if (!prisma) {
    if (!config.databaseUrl) {
      throw new Error('DATABASE_URL is not configured.');
    }

    const adapter = new PrismaPg({
      connectionString: config.databaseUrl,
    });

    prisma = new PrismaClient({ adapter });
  }

  return prisma;
}

export async function connectDatabase() {
  const client = getPrismaClient();
  await client.$connect();
}

export async function checkDatabase() {
  const client = getPrismaClient();
  await client.$queryRaw`SELECT 1`;
}

export async function disconnectDatabase() {
  if (prisma) {
    await prisma.$disconnect();
    prisma = undefined;
  }
}
