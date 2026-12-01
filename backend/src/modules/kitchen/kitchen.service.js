import { getPrismaClient } from '../../config/prisma.js';
import {
  emitOrderCancelled,
  emitOrderStatusUpdated,
} from '../../realtime/socket.js';
import { AppError } from '../../utils/app-error.js';

const TRANSITIONS = {
  PREPARING: {
    from: ['PLACED'],
    roles: ['KITCHEN_STAFF', 'RESTAURANT_MANAGER', 'PLATFORM_ADMIN'],
  },
  READY: {
    from: ['PREPARING'],
    roles: ['KITCHEN_STAFF', 'RESTAURANT_MANAGER', 'PLATFORM_ADMIN'],
  },
  DELIVERED: {
    from: ['READY'],
    roles: ['SERVICE_STAFF', 'RESTAURANT_MANAGER', 'PLATFORM_ADMIN'],
  },
  CANCELLED: {
    from: ['PLACED', 'PREPARING'],
    roles: ['RESTAURANT_MANAGER', 'PLATFORM_ADMIN'],
  },
};

function hasTransitionPermission(assignments, allowedRoles, restaurantId, branchId) {
  return assignments.some((assignment) => {
    if (!allowedRoles.includes(assignment.role)) {
      return false;
    }

    if (assignment.role === 'PLATFORM_ADMIN') {
      return true;
    }

    return (
      assignment.restaurantId === restaurantId &&
      (assignment.branchId === null || assignment.branchId === branchId)
    );
  });
}

export async function listKitchenOrders({ restaurantId, branchId, status }) {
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

  return prisma.order.findMany({
    where: {
      restaurantId,
      branchId,
      ...(status ? { status } : {}),
    },
    orderBy: { createdAt: 'asc' },
    include: {
      table: {
        select: { id: true, label: true },
      },
      items: true,
    },
  });
}

export async function transitionOrderStatus({
  restaurantId,
  branchId,
  orderId,
  toStatus,
  note,
  actorUserId,
  actorAssignments,
}) {
  const rule = TRANSITIONS[toStatus];
  if (!rule) {
    throw new AppError(400, 'INVALID_STATUS', 'Unsupported target order status.');
  }

  if (!hasTransitionPermission(actorAssignments, rule.roles, restaurantId, branchId)) {
    throw new AppError(
      403,
      'FORBIDDEN',
      `Your role cannot transition an order to ${toStatus}.`
    );
  }

  const prisma = getPrismaClient();

  const existing = await prisma.order.findFirst({
    where: {
      id: orderId,
      restaurantId,
      branchId,
    },
  });

  if (!existing) {
    throw new AppError(404, 'ORDER_NOT_FOUND', 'Order not found in this branch.');
  }

  if (!rule.from.includes(existing.status)) {
    throw new AppError(
      409,
      'INVALID_ORDER_TRANSITION',
      `Cannot transition order from ${existing.status} to ${toStatus}.`
    );
  }

  const updatedOrder = await prisma.$transaction(async (tx) => {
    const updated = await tx.order.updateMany({
      where: {
        id: existing.id,
        restaurantId,
        branchId,
        status: existing.status,
      },
      data: {
        status: toStatus,
      },
    });

    if (updated.count === 0) {
      throw new AppError(
        409,
        'INVALID_ORDER_TRANSITION',
        'Order status changed concurrently. Please refresh and try again.'
      );
    }

    await tx.orderStatusHistory.create({
      data: {
        orderId: existing.id,
        fromStatus: existing.status,
        toStatus,
        actorType: 'STAFF',
        actorId: actorUserId,
        note: note || null,
      },
    });

    return tx.order.findUnique({
      where: { id: existing.id },
      include: {
        table: {
          select: { id: true, label: true },
        },
        items: true,
        statusHistory: { orderBy: { createdAt: 'asc' } },
      },
    });
  });

  if (toStatus === 'CANCELLED') {
    emitOrderCancelled(updatedOrder);
  } else {
    emitOrderStatusUpdated(updatedOrder);
  }

  return updatedOrder;
}
