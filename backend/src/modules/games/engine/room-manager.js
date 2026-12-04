/**
 * In-memory Room Coordinator for Dinerring Play.
 * Manages per-room async locks (preventing concurrent move/answer races)
 * and authoritative server-side timers per room and visit.
 */

const roomLocks = new Map();
const roomTimers = new Map();
const visitRoomMap = new Map();

/**
 * Serialize all state-mutating operations for a single game room.
 */
export async function withRoomLock(roomId, task) {
  const previous = roomLocks.get(roomId) || Promise.resolve();
  let release;
  const current = new Promise((resolve) => {
    release = resolve;
  });

  roomLocks.set(roomId, current);

  try {
    await previous;
    return await task();
  } finally {
    release();
    if (roomLocks.get(roomId) === current) {
      roomLocks.delete(roomId);
    }
  }
}

export function registerVisitRoom(visitId, roomId) {
  if (!visitRoomMap.has(visitId)) {
    visitRoomMap.set(visitId, new Set());
  }
  visitRoomMap.get(visitId).add(roomId);
}

export function unregisterVisitRoom(visitId, roomId) {
  const rooms = visitRoomMap.get(visitId);
  if (!rooms) return;
  rooms.delete(roomId);
  if (rooms.size === 0) {
    visitRoomMap.delete(visitId);
  }
}

export function clearRoomTimer(roomId) {
  const existing = roomTimers.get(roomId);
  if (existing) {
    clearTimeout(existing);
    roomTimers.delete(roomId);
  }
}

export function scheduleRoomTimer(roomId, delayMs, callback) {
  clearRoomTimer(roomId);
  const safeDelay = Math.max(50, delayMs);
  const handle = setTimeout(async () => {
    roomTimers.delete(roomId);
    try {
      await callback();
    } catch (error) {
      console.error(`[DinerringPlay] Timer error for room ${roomId}:`, error.message);
    }
  }, safeDelay);

  if (typeof handle.unref === 'function') {
    handle.unref();
  }

  roomTimers.set(roomId, handle);
}

export function clearTimersForVisit(visitId) {
  const rooms = visitRoomMap.get(visitId);
  if (!rooms) return [];

  const roomIds = [...rooms];
  for (const roomId of roomIds) {
    clearRoomTimer(roomId);
  }
  visitRoomMap.delete(visitId);
  return roomIds;
}
