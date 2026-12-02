import { randomUUID } from 'node:crypto';
import { getPrismaClient } from '../../config/prisma.js';
import {
  emitOrderCancelled,
  emitOrderCreated,
} from '../../realtime/socket.js';
import { AppError } from '../../utils/app-error.js';

function toPaise(decimalValue) {
  return Math.round(Number(decimalValue) * 100);
}

function toRupeesString(paise) {
  return (paise / 100).toFixed(2);
}

export async function createGuestOrder({ guest, items, idempotencyKey }) {
  const prisma = getPrismaClient();
  const resolvedKey = idempotencyKey || randomUUID();

  // Fast-path idempotency check before opening a transaction
  const existingOrder = await prisma.order.findUnique({
    where: {
      visitId_idempotencyKey: {
        visitId: guest.visitId,
        idempotencyKey: resolvedKey,
      },
    },
    include: {
      items: true,
      statusHistory: { orderBy: { createdAt: 'asc' } },
    },
  });

  if (existingOrder) {
    return { order: existingOrder, deduplicated: true };
  }

  const uniqueMenuItemIds = [...new Set(items.map((item) => item.menuItemId))];

  try {
    const order = await prisma.$transaction(async (tx) => {
      const [branch, visit, existingBill] = await Promise.all([
        tx.branch.findUnique({
          where: { id: guest.branchId },
          select: { status: true, orderingPaused: true },
        }),
        tx.tableVisit.findUnique({
          where: { id: guest.visitId },
          select: { status: true },
        }),
        tx.bill.findUnique({
          where: { visitId: guest.visitId },
          select: { status: true },
        }),
      ]);

      if (!visit || visit.status !== 'OPEN') {
        throw new AppError(403, 'VISIT_CLOSED', 'This table visit is closed.');
      }

      if (
        existingBill &&
        (existingBill.status === 'ISSUED' || existingBill.status === 'PAID')
      ) {
        throw new AppError(
          409,
          'BILL_ALREADY_ISSUED',
          'Cannot place new orders after the final bill has been issued.'
        );
      }

      if (!branch || branch.status !== 'ACTIVE') {
        throw new AppError(403, 'BRANCH_UNAVAILABLE', 'This branch is currently unavailable.');
      }

      if (branch.orderingPaused) {
        throw new AppError(
          409,
          'ORDERING_PAUSED',
          'Ordering is temporarily paused for this branch.'
        );
      }

      const menuItems = await tx.menuItem.findMany({
        where: {
          id: { in: uniqueMenuItemIds },
          restaurantId: guest.restaurantId,
          branchId: guest.branchId,
        },
        include: {
          category: { select: { isActive: true } },
        },
      });

      const menuItemMap = new Map(menuItems.map((m) => [m.id, m]));

      let totalPaise = 0;
      const orderItemsData = items.map((requested) => {
        const menuItem = menuItemMap.get(requested.menuItemId);

        if (!menuItem || !menuItem.isActive || !menuItem.category.isActive) {
          throw new AppError(
            404,
            'MENU_ITEM_NOT_FOUND',
            `Menu item ${requested.menuItemId} was not found.`
          );
        }

        if (!menuItem.isAvailable) {
          throw new AppError(
            409,
            'ITEM_UNAVAILABLE',
            `"${menuItem.name}" is currently unavailable.`
          );
        }

        const unitPricePaise = toPaise(menuItem.price);
        const lineTotalPaise = unitPricePaise * requested.quantity;
        totalPaise += lineTotalPaise;

        return {
          menuItemId: menuItem.id,
          itemName: menuItem.name,
          unitPrice: toRupeesString(unitPricePaise),
          quantity: requested.quantity,
          lineTotal: toRupeesString(lineTotalPaise),
          notes: requested.notes || null,
        };
      });

      return tx.order.create({
        data: {
          restaurantId: guest.restaurantId,
          branchId: guest.branchId,
          tableId: guest.tableId,
          visitId: guest.visitId,
          status: 'PLACED',
          totalAmount: toRupeesString(totalPaise),
          idempotencyKey: resolvedKey,
          items: {
            create: orderItemsData,
          },
          statusHistory: {
            create: [
              {
                fromStatus: null,
                toStatus: 'PLACED',
                actorType: 'GUEST',
                actorId: guest.sessionId,
                note: 'Order placed by guest.',
              },
            ],
          },
        },
        include: {
          items: true,
          statusHistory: { orderBy: { createdAt: 'asc' } },
        },
      });
    });

    emitOrderCreated(order);

    return { order, deduplicated: false };
  } catch (error) {
    // Handle concurrent duplicate retry race condition on (visitId, idempotencyKey)
    if (error && error.code === 'P2002') {
      const concurrentOrder = await prisma.order.findUnique({
        where: {
          visitId_idempotencyKey: {
            visitId: guest.visitId,
            idempotencyKey: resolvedKey,
          },
        },
        include: {
          items: true,
          statusHistory: { orderBy: { createdAt: 'asc' } },
        },
      });

      if (concurrentOrder) {
        return { order: concurrentOrder, deduplicated: true };
      }
    }

    throw error;
  }
}

export async function listGuestVisitOrders(visitId) {
  const prisma = getPrismaClient();

  return prisma.order.findMany({
    where: { visitId },
    orderBy: { createdAt: 'desc' },
    include: {
      items: true,
    },
  });
}

export async function getGuestOrderById({ visitId, orderId }) {
  const prisma = getPrismaClient();

  const order = await prisma.order.findFirst({
    where: {
      id: orderId,
      visitId,
    },
    include: {
      items: true,
      statusHistory: { orderBy: { createdAt: 'asc' } },
    },
  });

  if (!order) {
    throw new AppError(404, 'ORDER_NOT_FOUND', 'Order not found in this visit.');
  }

  return order;
}

export async function cancelGuestOrder({ guest, orderId, reason }) {
  const prisma = getPrismaClient();

  const existing = await prisma.order.findFirst({
    where: {
      id: orderId,
      visitId: guest.visitId,
    },
  });

  if (!existing) {
    throw new AppError(404, 'ORDER_NOT_FOUND', 'Order not found in this visit.');
  }

  if (existing.status !== 'PLACED') {
    throw new AppError(
      409,
      'ORDER_CANNOT_BE_CANCELLED',
      'Only orders awaiting kitchen preparation can be cancelled.'
    );
  }

  const cancelledOrder = await prisma.$transaction(async (tx) => {
    const updated = await tx.order.updateMany({
      where: {
        id: existing.id,
        status: 'PLACED',
      },
      data: {
        status: 'CANCELLED',
      },
    });

    if (updated.count === 0) {
      throw new AppError(
        409,
        'ORDER_CANNOT_BE_CANCELLED',
        'Order status changed and can no longer be cancelled.'
      );
    }

    await tx.orderStatusHistory.create({
      data: {
        orderId: existing.id,
        fromStatus: 'PLACED',
        toStatus: 'CANCELLED',
        actorType: 'GUEST',
        actorId: guest.sessionId,
        note: reason || 'Cancelled by guest.',
      },
    });

    return tx.order.findUnique({
      where: { id: existing.id },
      include: {
        items: true,
        statusHistory: { orderBy: { createdAt: 'asc' } },
      },
    });
  });

  emitOrderCancelled(cancelledOrder);

  return cancelledOrder;
}
