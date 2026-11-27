import { createHash, randomBytes } from 'node:crypto';
import { getPrismaClient } from '../../config/prisma.js';
import { AppError } from '../../utils/app-error.js';

export const GUEST_SESSION_TTL_MS = 4 * 60 * 60 * 1000;

function generateGuestToken() {
  return randomBytes(24).toString('hex');
}

function hashGuestToken(rawToken) {
  return createHash('sha256').update(rawToken).digest('hex');
}

export async function openTableVisit({
  restaurantId,
  branchId,
  tableId,
  openedById,
}) {
  const prisma = getPrismaClient();

  const table = await prisma.table.findFirst({
    where: {
      id: tableId,
      branchId,
      restaurantId,
    },
    include: {
      branch: { select: { status: true } },
      restaurant: { select: { status: true } },
    },
  });

  if (!table) {
    throw new AppError(404, 'TABLE_NOT_FOUND', 'Table not found in this branch.');
  }

  if (
    table.status !== 'ACTIVE' ||
    table.branch.status !== 'ACTIVE' ||
    table.restaurant.status !== 'ACTIVE'
  ) {
    throw new AppError(403, 'TABLE_UNAVAILABLE', 'This table is currently unavailable.');
  }

  const existingOpenVisit = await prisma.tableVisit.findFirst({
    where: {
      tableId,
      status: 'OPEN',
    },
  });

  if (existingOpenVisit) {
    throw new AppError(409, 'VISIT_ALREADY_OPEN', 'An active visit is already open for this table.');
  }

  return prisma.tableVisit.create({
    data: {
      restaurantId,
      branchId,
      tableId,
      openedById,
      status: 'OPEN',
    },
  });
}

export async function closeTableVisit({
  restaurantId,
  branchId,
  visitId,
  closedById,
  reason,
}) {
  const prisma = getPrismaClient();

  const visit = await prisma.tableVisit.findFirst({
    where: {
      id: visitId,
      branchId,
      restaurantId,
    },
  });

  if (!visit) {
    throw new AppError(404, 'VISIT_NOT_FOUND', 'Table visit not found.');
  }

  if (visit.status !== 'OPEN') {
    throw new AppError(409, 'VISIT_ALREADY_CLOSED', 'Table visit is already closed.');
  }

  const now = new Date();

  return prisma.$transaction(async (tx) => {
    const closedVisit = await tx.tableVisit.update({
      where: { id: visit.id },
      data: {
        status: 'CLOSED',
        closedById,
        closedAt: now,
        closureReason: reason || null,
      },
    });

    await tx.guestSession.updateMany({
      where: {
        visitId: visit.id,
        revokedAt: null,
      },
      data: {
        revokedAt: now,
      },
    });

    return closedVisit;
  });
}

export async function joinTableVisit(qrToken) {
  const prisma = getPrismaClient();

  const table = await prisma.table.findUnique({
    where: { qrToken },
    include: {
      restaurant: { select: { id: true, name: true, status: true } },
      branch: { select: { id: true, name: true, status: true, orderingPaused: true } },
      visits: {
        where: { status: 'OPEN' },
        orderBy: { openedAt: 'desc' },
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

  const activeVisit = table.visits[0];
  if (!activeVisit) {
    throw new AppError(
      409,
      'NO_ACTIVE_VISIT',
      'No active visit is open for this table. Please ask staff to open the table.'
    );
  }

  const rawGuestToken = generateGuestToken();
  const tokenHash = hashGuestToken(rawGuestToken);
  const expiresAt = new Date(Date.now() + GUEST_SESSION_TTL_MS);

  await prisma.guestSession.create({
    data: {
      visitId: activeVisit.id,
      tokenHash,
      expiresAt,
    },
  });

  return {
    guestToken: rawGuestToken,
    visit: {
      id: activeVisit.id,
      status: activeVisit.status,
      openedAt: activeVisit.openedAt,
    },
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
    },
  };
}
