import { getPrismaClient } from '../../config/prisma.js';
import {
  emitServiceRequestCreated,
  emitServiceRequestUpdated,
} from '../../realtime/socket.js';
import { AppError } from '../../utils/app-error.js';

export async function createGuestServiceRequest({ guest, type, note }) {
  const prisma = getPrismaClient();

  const visit = await prisma.tableVisit.findUnique({
    where: { id: guest.visitId },
    select: { status: true },
  });

  if (!visit || visit.status !== 'OPEN') {
    throw new AppError(403, 'VISIT_CLOSED', 'This table visit is closed.');
  }

  const existingActive = await prisma.serviceRequest.findFirst({
    where: {
      visitId: guest.visitId,
      type,
      status: { in: ['OPEN', 'IN_PROGRESS'] },
    },
  });

  if (existingActive) {
    throw new AppError(
      409,
      'REQUEST_ALREADY_ACTIVE',
      `An active ${type} request already exists for this table.`
    );
  }

  const created = await prisma.serviceRequest.create({
    data: {
      restaurantId: guest.restaurantId,
      branchId: guest.branchId,
      tableId: guest.tableId,
      visitId: guest.visitId,
      type,
      status: 'OPEN',
      note: note || null,
    },
    include: {
      table: { select: { id: true, label: true } },
      assignedTo: { select: { id: true, name: true } },
    },
  });

  emitServiceRequestCreated(created);

  return created;
}

export async function listGuestServiceRequests(visitId) {
  const prisma = getPrismaClient();

  return prisma.serviceRequest.findMany({
    where: { visitId },
    orderBy: { createdAt: 'desc' },
    include: {
      assignedTo: { select: { id: true, name: true } },
    },
  });
}

export async function listBranchServiceRequests({
  restaurantId,
  branchId,
  status,
}) {
  const prisma = getPrismaClient();

  const branch = await prisma.branch.findFirst({
    where: { id: branchId, restaurantId },
  });

  if (!branch) {
    throw new AppError(404, 'BRANCH_NOT_FOUND', 'Branch not found in this restaurant.');
  }

  return prisma.serviceRequest.findMany({
    where: {
      restaurantId,
      branchId,
      ...(status ? { status } : {}),
    },
    orderBy: { createdAt: 'asc' },
    include: {
      table: { select: { id: true, label: true } },
      assignedTo: { select: { id: true, name: true } },
    },
  });
}

export async function claimServiceRequest({
  restaurantId,
  branchId,
  requestId,
  actorUserId,
}) {
  const prisma = getPrismaClient();

  const existing = await prisma.serviceRequest.findFirst({
    where: {
      id: requestId,
      restaurantId,
      branchId,
    },
  });

  if (!existing) {
    throw new AppError(404, 'SERVICE_REQUEST_NOT_FOUND', 'Service request not found.');
  }

  const updated = await prisma.serviceRequest.updateMany({
    where: {
      id: existing.id,
      restaurantId,
      branchId,
      status: 'OPEN',
      assignedToId: null,
    },
    data: {
      status: 'IN_PROGRESS',
      assignedToId: actorUserId,
      claimedAt: new Date(),
    },
  });

  if (updated.count === 0) {
    throw new AppError(
      409,
      'TASK_ALREADY_CLAIMED',
      'This service request has already been claimed or closed.'
    );
  }

  const claimed = await prisma.serviceRequest.findUnique({
    where: { id: existing.id },
    include: {
      table: { select: { id: true, label: true } },
      assignedTo: { select: { id: true, name: true } },
    },
  });

  emitServiceRequestUpdated(claimed);

  return claimed;
}

export async function resolveServiceRequest({
  restaurantId,
  branchId,
  requestId,
  actorUserId,
  actorAssignments,
}) {
  const prisma = getPrismaClient();

  const existing = await prisma.serviceRequest.findFirst({
    where: {
      id: requestId,
      restaurantId,
      branchId,
    },
  });

  if (!existing) {
    throw new AppError(404, 'SERVICE_REQUEST_NOT_FOUND', 'Service request not found.');
  }

  if (existing.status === 'RESOLVED' || existing.status === 'CANCELLED') {
    throw new AppError(409, 'TASK_ALREADY_CLOSED', 'Service request is already closed.');
  }

  const isManagerOrAdmin = actorAssignments.some(
    (a) => a.role === 'PLATFORM_ADMIN' || a.role === 'RESTAURANT_MANAGER'
  );

  if (
    existing.status === 'IN_PROGRESS' &&
    existing.assignedToId !== actorUserId &&
    !isManagerOrAdmin
  ) {
    throw new AppError(
      403,
      'FORBIDDEN',
      'Only the assigned staff member or a manager can resolve this request.'
    );
  }

  const now = new Date();
  const updated = await prisma.serviceRequest.updateMany({
    where: {
      id: existing.id,
      restaurantId,
      branchId,
      status: existing.status,
    },
    data: {
      status: 'RESOLVED',
      assignedToId: existing.assignedToId || actorUserId,
      claimedAt: existing.claimedAt || now,
      resolvedAt: now,
    },
  });

  if (updated.count === 0) {
    throw new AppError(
      409,
      'TASK_STATE_CONFLICT',
      'Service request changed concurrently. Please refresh and try again.'
    );
  }

  const resolved = await prisma.serviceRequest.findUnique({
    where: { id: existing.id },
    include: {
      table: { select: { id: true, label: true } },
      assignedTo: { select: { id: true, name: true } },
    },
  });

  emitServiceRequestUpdated(resolved);

  return resolved;
}
