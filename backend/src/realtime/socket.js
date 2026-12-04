import { createHash } from 'node:crypto';
import { Server } from 'socket.io';
import { config } from '../config/env.js';
import { getPrismaClient } from '../config/prisma.js';
import { GUEST_COOKIE_NAME } from '../middleware/authenticate-guest.js';
import { verifyAccessToken } from '../utils/jwt.js';

let io;

function parseCookies(cookieHeader) {
  const cookies = {};
  if (!cookieHeader) {
    return cookies;
  }

  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = decodeURIComponent(part.slice(idx + 1).trim());
    cookies[key] = val;
  }

  return cookies;
}

function hashGuestToken(rawToken) {
  return createHash('sha256').update(rawToken).digest('hex');
}

async function resolveStaffRooms(prisma, assignments) {
  const rooms = new Set();

  for (const assignment of assignments) {
    if (assignment.branchId) {
      rooms.add(`branch:${assignment.branchId}:staff`);
      continue;
    }

    if (assignment.restaurantId) {
      const branches = await prisma.branch.findMany({
        where: { restaurantId: assignment.restaurantId, status: 'ACTIVE' },
        select: { id: true },
      });
      for (const b of branches) {
        rooms.add(`branch:${b.id}:staff`);
      }
    }
  }

  return [...rooms];
}

export function initSocketServer(httpServer) {
  io = new Server(httpServer, {
    cors: {
      origin: config.corsOrigin,
      credentials: true,
      methods: ['GET', 'POST'],
    },
  });

  io.use(async (socket, next) => {
    try {
      const prisma = getPrismaClient();

      // 1. Sta
      // ff JWT authentication
      const authHeader = socket.handshake.headers?.authorization;
      const bearerToken =
        authHeader && authHeader.startsWith('Bearer ')
          ? authHeader.slice(7).trim()
          : null;
      const token = socket.handshake.auth?.token || bearerToken;

      if (token) {
        const claims = verifyAccessToken(token);
        if (!claims?.sub) {
          return next(new Error('UNAUTHORIZED'));
        }

        const user = await prisma.user.findUnique({
          where: { id: claims.sub },
          select: {
            id: true,
            status: true,
            assignments: {
              select: {
                role: true,
                restaurantId: true,
                branchId: true,
              },
            },
          },
        });

        if (!user || user.status !== 'ACTIVE') {
          return next(new Error('UNAUTHORIZED'));
        }

        const rooms = await resolveStaffRooms(prisma, user.assignments);
        socket.data.actor = {
          type: 'STAFF',
          userId: user.id,
          rooms,
        };
        return next();
      }

      // 2. Guest session cookie authentication
      const cookies = parseCookies(socket.handshake.headers?.cookie);
      const rawGuestToken = cookies[GUEST_COOKIE_NAME];

      if (rawGuestToken) {
        const tokenHash = hashGuestToken(rawGuestToken);
        const session = await prisma.guestSession.findUnique({
          where: { tokenHash },
          include: {
            visit: {
              select: { id: true, status: true },
            },
          },
        });

        if (
          !session ||
          session.revokedAt !== null ||
          session.expiresAt <= new Date() ||
          session.visit.status !== 'OPEN'
        ) {
          return next(new Error('UNAUTHORIZED'));
        }

        socket.data.actor = {
          type: 'GUEST',
          sessionId: session.id,
          visitId: session.visit.id,
          rooms: [`visit:${session.visit.id}`],
        };
        return next();
      }

      return next(new Error('UNAUTHORIZED'));
    } catch {
      return next(new Error('UNAUTHORIZED'));
    }
  });

  io.on('connection', (socket) => {
    const actor = socket.data.actor;
    if (actor?.rooms?.length) {
      socket.join(actor.rooms);
    }

    socket.on('game:join_room', async (payload, callback) => {
      try {
        if (actor?.type !== 'GUEST' || !actor.visitId) {
          if (typeof callback === 'function') {
            callback({ ok: false, error: { code: 'FORBIDDEN', message: 'Guest session required.' } });
          }
          return;
        }

        const roomId = typeof payload?.roomId === 'string' ? payload.roomId.trim() : '';
        if (!roomId) {
          if (typeof callback === 'function') {
            callback({ ok: false, error: { code: 'VALIDATION_ERROR', message: 'roomId is required.' } });
          }
          return;
        }

        const prisma = getPrismaClient();
        const room = await prisma.gameSession.findFirst({
          where: { id: roomId, visitId: actor.visitId },
          select: { id: true, status: true },
        });

        if (!room) {
          if (typeof callback === 'function') {
            callback({ ok: false, error: { code: 'GAME_ROOM_NOT_FOUND', message: 'Game room not found for this table visit.' } });
          }
          return;
        }

        const roomChannel = `game:${room.id}`;
        await socket.join(roomChannel);

        if (typeof callback === 'function') {
          callback({ ok: true, data: { roomId: room.id, channel: roomChannel } });
        }
      } catch (error) {
        if (typeof callback === 'function') {
          callback({ ok: false, error: { code: 'INTERNAL_ERROR', message: 'Unable to join game room.' } });
        }
      }
    });

    socket.on('game:leave_room', async (payload, callback) => {
      const roomId = typeof payload?.roomId === 'string' ? payload.roomId.trim() : '';
      if (roomId) {
        await socket.leave(`game:${roomId}`);
      }
      if (typeof callback === 'function') {
        callback({ ok: true });
      }
    });

    socket.emit('connected', {
      actorType: actor?.type || null,
      rooms: actor?.rooms || [],
    });
  });

  return io;
}

export function emitOrderCreated(order) {
  if (!io) return;
  io.to(`branch:${order.branchId}:staff`).emit('order:created', { order });
}

export function emitOrderStatusUpdated(order) {
  if (!io) return;
  io.to(`branch:${order.branchId}:staff`)
    .to(`visit:${order.visitId}`)
    .emit('order:status_updated', { order });
}

export function emitOrderCancelled(order) {
  if (!io) return;
  io.to(`branch:${order.branchId}:staff`)
    .to(`visit:${order.visitId}`)
    .emit('order:cancelled', { order });
}

export function emitServiceRequestCreated(serviceRequest) {
  if (!io) return;
  io.to(`branch:${serviceRequest.branchId}:staff`).emit(
    'service_request:created',
    { serviceRequest }
  );
}

export function emitServiceRequestUpdated(serviceRequest) {
  if (!io) return;
  io.to(`branch:${serviceRequest.branchId}:staff`)
    .to(`visit:${serviceRequest.visitId}`)
    .emit('service_request:updated', { serviceRequest });
}

export function emitBillPaid(bill) {
  if (!io) return;
  io.to(`branch:${bill.branchId}:staff`)
    .to(`visit:${bill.visitId}`)
    .emit('bill:paid', { bill });
}

export function emitToGameRoom(roomId, eventName, payload) {
  if (!io) return;
  io.to(`game:${roomId}`).emit(eventName, payload);
}

export function emitToVisit(visitId, eventName, payload) {
  if (!io) return;
  io.to(`visit:${visitId}`).emit(eventName, payload);
}
