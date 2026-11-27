import { createHash } from 'node:crypto';
import { getPrismaClient } from '../config/prisma.js';
import { AppError } from '../utils/app-error.js';

export const GUEST_COOKIE_NAME = 'dinerring_guest_session';

function hashGuestToken(rawToken) {
  return createHash('sha256').update(rawToken).digest('hex');
}

/**
 * Authenticate a guest request via the dinerring_guest_session HttpOnly cookie.
 * Attaches active visit/table/branch/restaurant context to request.guest.
 */
export async function authenticateGuest(request, response, next) {
  const rawToken = request.cookies?.[GUEST_COOKIE_NAME];

  if (!rawToken) {
    return next(
      new AppError(401, 'UNAUTHORIZED', 'Guest session is required.')
    );
  }

  const prisma = getPrismaClient();
  const tokenHash = hashGuestToken(rawToken);

  const session = await prisma.guestSession.findUnique({
    where: { tokenHash },
    include: {
      visit: {
        include: {
          table: {
            select: { id: true, label: true, status: true },
          },
          branch: {
            select: { id: true, name: true, status: true, orderingPaused: true },
          },
          restaurant: {
            select: { id: true, name: true, status: true },
          },
        },
      },
    },
  });

  if (!session) {
    return next(
      new AppError(401, 'INVALID_GUEST_SESSION', 'Guest session is invalid.')
    );
  }

  if (session.revokedAt !== null) {
    return next(
      new AppError(401, 'GUEST_SESSION_REVOKED', 'Guest session has been revoked.')
    );
  }

  if (session.expiresAt <= new Date()) {
    return next(
      new AppError(401, 'GUEST_SESSION_EXPIRED', 'Guest session has expired.')
    );
  }

  const { visit } = session;
  if (visit.status !== 'OPEN') {
    return next(
      new AppError(403, 'VISIT_CLOSED', 'This table visit has already closed.')
    );
  }

  if (
    visit.table.status !== 'ACTIVE' ||
    visit.branch.status !== 'ACTIVE' ||
    visit.restaurant.status !== 'ACTIVE'
  ) {
    return next(
      new AppError(403, 'TABLE_UNAVAILABLE', 'This table is currently unavailable.')
    );
  }

  await prisma.guestSession.update({
    where: { id: session.id },
    data: { lastActivityAt: new Date() },
  });

  request.guest = {
    sessionId: session.id,
    visitId: visit.id,
    restaurantId: visit.restaurantId,
    branchId: visit.branchId,
    tableId: visit.tableId,
    tableLabel: visit.table.label,
    branchName: visit.branch.name,
    restaurantName: visit.restaurant.name,
    orderingPaused: visit.branch.orderingPaused,
  };

  return next();
}
