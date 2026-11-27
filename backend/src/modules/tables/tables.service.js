import { randomBytes } from 'node:crypto';
import { getPrismaClient } from '../../config/prisma.js';
import { AppError } from '../../utils/app-error.js';

function generateQrToken() {
  return randomBytes(24).toString('hex');
}

export async function createTable({ restaurantId, branchId, label, capacity }) {
  const prisma = getPrismaClient();

  const branch = await prisma.branch.findFirst({
    where: {
      id: branchId,
      restaurantId,
    },
  });

  if (!branch) {
    throw new AppError(404, 'BRANCH_NOT_FOUND', 'Branch not found in this restaurant.');
  }

  const existingTable = await prisma.table.findFirst({
    where: {
      branchId,
      label,
    },
  });

  if (existingTable) {
    throw new AppError(409, 'TABLE_LABEL_EXISTS', 'A table with this label already exists in the branch.');
  }

  return prisma.table.create({
    data: {
      restaurantId,
      branchId,
      label,
      capacity,
      qrToken: generateQrToken(),
      qrVersion: 1,
    },
  });
}

export async function listBranchTables({ restaurantId, branchId }) {
  const prisma = getPrismaClient();

  const branch = await prisma.branch.findFirst({
    where: {
      id: branchId,
      restaurantId,
    },
  });

  if (!branch) {
    throw new AppError(404, 'BRANCH_NOT_FOUND', 'Branch not found in this restaurant.');
  }

  const tables = await prisma.table.findMany({
    where: {
      restaurantId,
      branchId,
    },
    orderBy: { label: 'asc' },
    include: {
      visits: {
        where: { status: 'OPEN' },
        select: {
          id: true,
          openedAt: true,
        },
        take: 1,
      },
    },
  });

  return tables.map((table) => ({
    id: table.id,
    restaurantId: table.restaurantId,
    branchId: table.branchId,
    label: table.label,
    capacity: table.capacity,
    status: table.status,
    qrToken: table.qrToken,
    qrVersion: table.qrVersion,
    activeVisit: table.visits[0] || null,
  }));
}

export async function rotateTableQr({ restaurantId, branchId, tableId }) {
  const prisma = getPrismaClient();

  const table = await prisma.table.findFirst({
    where: {
      id: tableId,
      branchId,
      restaurantId,
    },
  });

  if (!table) {
    throw new AppError(404, 'TABLE_NOT_FOUND', 'Table not found in this branch.');
  }

  return prisma.table.update({
    where: { id: table.id },
    data: {
      qrToken: generateQrToken(),
      qrVersion: { increment: 1 },
    },
  });
}

export async function lookupTableByQrToken(qrToken) {
  const prisma = getPrismaClient();

  const table = await prisma.table.findUnique({
    where: { qrToken },
    include: {
      restaurant: {
        select: {
          id: true,
          name: true,
          status: true,
        },
      },
      branch: {
        select: {
          id: true,
          name: true,
          status: true,
          orderingPaused: true,
        },
      },
      visits: {
        where: { status: 'OPEN' },
        select: { id: true },
        take: 1,
      },
    },
  });

  if (!table) {
    throw new AppError(404, 'QR_NOT_FOUND', 'Table QR code not found.');
  }

  if (
    table.status !== 'ACTIVE' ||
    table.branch.status !== 'ACTIVE' ||
    table.restaurant.status !== 'ACTIVE'
  ) {
    throw new AppError(403, 'TABLE_UNAVAILABLE', 'This table is currently unavailable.');
  }

  return {
    restaurant: {
      id: table.restaurant.id,
      name: table.restaurant.name,
    },
    branch: {
      id: table.branch.id,
      name: table.branch.name,
      orderingPaused: table.branch.orderingPaused,
    },
    table: {
      id: table.id,
      label: table.label,
      capacity: table.capacity,
    },
    hasActiveVisit: table.visits.length > 0,
  };
}
