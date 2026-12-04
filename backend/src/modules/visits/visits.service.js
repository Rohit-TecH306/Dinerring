import { createHash, randomBytes } from 'node:crypto';
import { getPrismaClient } from '../../config/prisma.js';
import { AppError } from '../../utils/app-error.js';
import { abortVisitGames } from '../games/games.service.js';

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
  actorAssignments = [],
  reason,
}) {
  const prisma = getPrismaClient();

  const isManagerOrAdmin = actorAssignments.some(
    (a) =>
      a.role === 'PLATFORM_ADMIN' ||
      (a.role === 'RESTAURANT_MANAGER' &&
        a.restaurantId === restaurantId &&
        (a.branchId === null || a.branchId === branchId))
  );
  const hasOverrideReason = Boolean(reason && reason.trim().length > 0);
  const now = new Date();

  const closedVisit = await prisma.$transaction(async (tx) => {
      const visit = await tx.tableVisit.findFirst({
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

      const [orders, bill] = await Promise.all([
        tx.order.findMany({
          where: { visitId: visit.id, status: { not: 'CANCELLED' } },
          select: { id: true, status: true },
        }),
        tx.bill.findUnique({
          where: { visitId: visit.id },
          select: { status: true },
        }),
      ]);

      const hasPendingOrders = orders.some((o) => o.status !== 'DELIVERED');
      const hasUnpaidOrders = orders.length > 0 && bill?.status !== 'PAID';

      if (hasPendingOrders || hasUnpaidOrders) {
        if (!isManagerOrAdmin || !hasOverrideReason) {
          throw new AppError(
            409,
            hasPendingOrders ? 'PENDING_ORDERS_EXIST' : 'BILL_UNPAID',
            hasPendingOrders
              ? 'Cannot close visit while orders are still pending delivery.'
              : 'Cannot close visit until the combined bill is paid (manager override requires a reason).'
          );
        }
      }

      const updated = await tx.tableVisit.updateMany({
        where: {
          id: visit.id,
          restaurantId,
          branchId,
          status: 'OPEN',
        },
        data: {
          status: 'CLOSED',
          closedById,
          closedAt: now,
          closureReason: reason ? reason.trim() : null,
        },
      });

      if (updated.count === 0) {
        throw new AppError(409, 'VISIT_ALREADY_CLOSED', 'Table visit is already closed.');
      }

      await tx.guestSession.updateMany({
        where: {
          visitId: visit.id,
          revokedAt: null,
        },
        data: {
          revokedAt: now,
        },
      });

      return tx.tableVisit.findUnique({ where: { id: visit.id } });
    });

    await abortVisitGames(closedVisit.id);
    return closedVisit;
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
