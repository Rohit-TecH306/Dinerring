import { config } from '../../config/env.js';
import { GUEST_COOKIE_NAME } from '../../middleware/authenticate-guest.js';
import {
  closeTableVisit,
  GUEST_SESSION_TTL_MS,
  joinTableVisit,
  openTableVisit,
} from './visits.service.js';

function getGuestCookieOptions() {
  return {
    httpOnly: true,
    sameSite: 'lax',
    secure: config.isProduction,
    path: '/api/v1',
    maxAge: GUEST_SESSION_TTL_MS,
  };
}

export async function openVisit(request, response) {
  const { restaurantId, branchId, tableId } = request.validated.params;
  const visit = await openTableVisit({
    restaurantId,
    branchId,
    tableId,
    openedById: request.auth.userId,
  });

  return response.status(201).json({
    success: true,
    data: { visit },
  });
}

export async function closeVisit(request, response) {
  const { restaurantId, branchId, visitId } = request.validated.params;
  const { reason } = request.body;

  const visit = await closeTableVisit({
    restaurantId,
    branchId,
    visitId,
    closedById: request.auth.userId,
    actorAssignments: request.auth.assignments,
    reason,
  });

  return response.status(200).json({
    success: true,
    data: { visit },
  });
}

export async function joinVisit(request, response) {
  const { qrToken } = request.body;
  const { guestToken, ...sessionInfo } = await joinTableVisit(qrToken);

  response.cookie(GUEST_COOKIE_NAME, guestToken, getGuestCookieOptions());

  return response.status(200).json({
    success: true,
    data: sessionInfo,
  });
}

export function currentVisit(request, response) {
  return response.status(200).json({
    success: true,
    data: {
      guest: request.guest,
    },
  });
}
