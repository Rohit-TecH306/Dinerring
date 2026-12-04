import { getPrismaClient } from '../../config/prisma.js';
import { AppError } from '../../utils/app-error.js';
import { emitToGameRoom, emitToVisit } from '../../realtime/socket.js';
import { getGameHandler } from './engine/handler-registry.js';
import {
  clearRoomTimer,
  clearTimersForVisit,
  registerVisitRoom,
  scheduleRoomTimer,
  unregisterVisitRoom,
  withRoomLock,
} from './engine/room-manager.js';

function isUniqueViolation(error) {
  return error?.code === 'P2002';
}

function buildSanitizedSnapshot(room, participants, currentRound, viewerSessionId) {
  const handler = getGameHandler(room.gameType);
  const state = room.currentState || {};
  const myParticipant =
    participants.find((p) => p.guestSessionId === viewerSessionId) || null;

  return {
    serverTime: new Date().toISOString(),
    room: {
      id: room.id,
      restaurantId: room.restaurantId,
      branchId: room.branchId,
      tableId: room.tableId,
      visitId: room.visitId,
      gameType: room.gameType,
      status: room.status,
      hostSessionId: room.hostSessionId,
      config: room.config,
      currentState: state,
      winnerParticipantId: room.winnerParticipantId,
      rematchFromId: room.rematchFromId,
      startedAt: room.startedAt,
      endedAt: room.endedAt,
      createdAt: room.createdAt,
    },
    participants,
    currentRound:
      typeof handler.sanitizeRoundForClient === 'function'
        ? handler.sanitizeRoundForClient(currentRound, state.phase)
        : null,
    myParticipant,
  };
}

export async function getGamesCatalog({ guest }) {
  const prisma = getPrismaClient();

  const activeRooms = await prisma.gameSession.findMany({
    where: {
      visitId: guest.visitId,
      status: { in: ['LOBBY', 'IN_PROGRESS'] },
    },
    include: {
      participants: {
        where: { status: 'JOINED' },
        orderBy: { seatOrder: 'asc' },
        select: {
          id: true,
          displayName: true,
          role: true,
          seatOrder: true,
          score: true,
          isReady: true,
        },
      },
    },
    orderBy: { createdAt: 'desc' },
  });

  return {
    games: [
      {
        gameType: 'TABLE_BATTLE',
        title: 'Table Battle',
        description: 'Fast-paced multiplayer quiz with synchronized rounds and live leaderboard.',
        minPlayers: 1,
        maxPlayers: 8,
        categories: ['FOODIE_CHALLENGE', 'GENERAL_KNOWLEDGE', 'POP_CULTURE', 'MIXED'],
      },
      {
        gameType: 'TABLE_VIBES',
        title: 'Table Vibes',
        description: 'Social voting & confessions — private votes with synchronized table reveals.',
        minPlayers: 2,
        maxPlayers: 8,
        categories: ['ALL', 'MOST_LIKELY_TO', 'DINING_CONFESSIONS'],
      },
      {
        gameType: 'CONNECT_FOUR',
        title: 'Connect Four',
        description: 'Classic 2-player strategy battle at the table with live spectators.',
        minPlayers: 2,
        maxPlayers: 2,
        categories: [],
      },
    ],
    activeRooms,
  };
}

export async function createGameRoom({
  guest,
  gameType,
  displayName,
  config,
  idempotencyKey,
}) {
  const prisma = getPrismaClient();
  const handler = getGameHandler(gameType);

  if (idempotencyKey) {
    const existing = await prisma.gameSession.findUnique({
      where: {
        visitId_idempotencyKey: {
          visitId: guest.visitId,
          idempotencyKey,
        },
      },
      include: {
        participants: { orderBy: { seatOrder: 'asc' } },
      },
    });

    if (existing) {
      return {
        snapshot: buildSanitizedSnapshot(
          existing,
          existing.participants,
          null,
          guest.sessionId
        ),
        deduplicated: true,
      };
    }
  }

  const normalizedConfig = handler.normalizeConfig(config);

  const created = await prisma.$transaction(async (tx) => {
    const room = await tx.gameSession.create({
      data: {
        restaurantId: guest.restaurantId,
        branchId: guest.branchId,
        tableId: guest.tableId,
        visitId: guest.visitId,
        gameType,
        status: 'LOBBY',
        hostSessionId: guest.sessionId,
        config: normalizedConfig,
        currentState: { phase: 'LOBBY' },
        idempotencyKey: idempotencyKey || null,
      },
    });

    const hostParticipant = await tx.gameParticipant.create({
      data: {
        gameSessionId: room.id,
        guestSessionId: guest.sessionId,
        displayName,
        role: 'PLAYER',
        seatOrder: 1,
        isReady: true,
        status: 'JOINED',
      },
    });

    return { room, participants: [hostParticipant] };
  });

  registerVisitRoom(guest.visitId, created.room.id);

  const snapshot = buildSanitizedSnapshot(
    created.room,
    created.participants,
    null,
    guest.sessionId
  );

  emitToVisit(guest.visitId, 'game:room_created', {
    roomId: created.room.id,
    gameType: created.room.gameType,
    hostDisplayName: displayName,
  });

  return { snapshot, deduplicated: false };
}

export async function joinGameRoom({ guest, roomId, displayName }) {
  return withRoomLock(roomId, async () => {
    const prisma = getPrismaClient();

    const room = await prisma.gameSession.findFirst({
      where: { id: roomId, visitId: guest.visitId },
      include: {
        participants: { orderBy: { seatOrder: 'asc' } },
      },
    });

    if (!room) {
      throw new AppError(404, 'GAME_ROOM_NOT_FOUND', 'Game room not found for this table visit.');
    }

    if (room.status === 'COMPLETED' || room.status === 'CANCELLED') {
      throw new AppError(409, 'GAME_ALREADY_ENDED', 'This game room has already ended.');
    }

    const existing = room.participants.find(
      (p) => p.guestSessionId === guest.sessionId
    );

    if (existing) {
      const updated = await prisma.gameParticipant.update({
        where: { id: existing.id },
        data: { status: 'JOINED', displayName },
      });

      const participants = await prisma.gameParticipant.findMany({
        where: { gameSessionId: room.id, status: 'JOINED' },
        orderBy: { seatOrder: 'asc' },
      });

      emitToGameRoom(room.id, 'game:player_joined', {
        participant: updated,
        participants,
      });

      return buildSanitizedSnapshot(room, participants, null, guest.sessionId);
    }

    const handler = getGameHandler(room.gameType);
    const activePlayers = room.participants.filter(
      (p) => p.status === 'JOINED' && p.role === 'PLAYER'
    );

    let role = 'PLAYER';
    if (room.status === 'IN_PROGRESS' || activePlayers.length >= handler.maxPlayers) {
      role = 'SPECTATOR';
    }

    const nextSeatOrder =
      room.participants.reduce((max, p) => Math.max(max, p.seatOrder), 0) + 1;

    const participant = await prisma.gameParticipant.create({
      data: {
        gameSessionId: room.id,
        guestSessionId: guest.sessionId,
        displayName,
        role,
        seatOrder: nextSeatOrder,
        isReady: role === 'SPECTATOR',
        status: 'JOINED',
      },
    });

    const participants = await prisma.gameParticipant.findMany({
      where: { gameSessionId: room.id, status: 'JOINED' },
      orderBy: { seatOrder: 'asc' },
    });

    emitToGameRoom(room.id, 'game:player_joined', {
      participant,
      participants,
    });

    return buildSanitizedSnapshot(room, participants, null, guest.sessionId);
  });
}

export async function toggleReady({ guest, roomId, isReady }) {
  return withRoomLock(roomId, async () => {
    const prisma = getPrismaClient();

    const room = await prisma.gameSession.findFirst({
      where: { id: roomId, visitId: guest.visitId },
      include: {
        participants: {
          where: { status: 'JOINED' },
          orderBy: { seatOrder: 'asc' },
        },
      },
    });

    if (!room) {
      throw new AppError(404, 'GAME_ROOM_NOT_FOUND', 'Game room not found.');
    }

    if (room.status !== 'LOBBY') {
      throw new AppError(409, 'GAME_ALREADY_STARTED', 'Cannot change ready state after start.');
    }

    const participant = room.participants.find(
      (p) => p.guestSessionId === guest.sessionId
    );
    if (!participant) {
      throw new AppError(403, 'NOT_IN_ROOM', 'Join the game room first.');
    }

    const nextReady = typeof isReady === 'boolean' ? isReady : !participant.isReady;

    await prisma.gameParticipant.update({
      where: { id: participant.id },
      data: { isReady: nextReady },
    });

    const participants = await prisma.gameParticipant.findMany({
      where: { gameSessionId: room.id, status: 'JOINED' },
      orderBy: { seatOrder: 'asc' },
    });

    const snapshot = buildSanitizedSnapshot(room, participants, null, guest.sessionId);
    emitToGameRoom(room.id, 'game:state_sync', snapshot);
    return snapshot;
  });
}

export async function startGame({ guest, roomId }) {
  return withRoomLock(roomId, async () => {
    const prisma = getPrismaClient();
    const now = new Date();

    const room = await prisma.gameSession.findFirst({
      where: { id: roomId, visitId: guest.visitId },
      include: {
        participants: {
          where: { status: 'JOINED' },
          orderBy: { seatOrder: 'asc' },
        },
      },
    });

    if (!room) {
      throw new AppError(404, 'GAME_ROOM_NOT_FOUND', 'Game room not found.');
    }

    if (room.hostSessionId !== guest.sessionId) {
      throw new AppError(403, 'HOST_ONLY', 'Only the room host can start the game.');
    }

    if (room.status !== 'LOBBY') {
      throw new AppError(409, 'GAME_ALREADY_STARTED', 'Game has already started.');
    }

    const handler = getGameHandler(room.gameType);
    const activePlayers = room.participants.filter((p) => p.role === 'PLAYER');
    handler.validateStart(activePlayers);

    const startResult = await prisma.$transaction(async (tx) => {
      const result = await handler.startMatch({
        tx,
        room,
        activePlayers,
        now,
      });

      const updatedRoom = await tx.gameSession.update({
        where: { id: room.id },
        data: {
          status: 'IN_PROGRESS',
          currentState: result.currentState,
          startedAt: now,
        },
      });

      return { ...result, updatedRoom };
    });

    registerVisitRoom(room.visitId, room.id);

    if (startResult.timerDelayMs) {
      scheduleRoomTimer(room.id, startResult.timerDelayMs, () =>
        onRoomTimerExpired(room.id)
      );
    }

    const snapshot = buildSanitizedSnapshot(
      startResult.updatedRoom,
      room.participants,
      startResult.round || null,
      guest.sessionId
    );

    if (room.gameType === 'CONNECT_FOUR') {
      emitToGameRoom(room.id, 'game:state_sync', snapshot);
    } else {
      emitToGameRoom(room.id, 'game:round_started', {
        serverTime: snapshot.serverTime,
        currentState: snapshot.room.currentState,
        round: snapshot.currentRound,
      });
    }

    return snapshot;
  });
}

export async function submitGameAction({ guest, roomId, payload }) {
  return withRoomLock(roomId, async () => {
    const prisma = getPrismaClient();
    const now = new Date();

    const room = await prisma.gameSession.findFirst({
      where: { id: roomId, visitId: guest.visitId },
      include: {
        participants: {
          where: { status: 'JOINED' },
          orderBy: { seatOrder: 'asc' },
        },
      },
    });

    if (!room) {
      throw new AppError(404, 'GAME_ROOM_NOT_FOUND', 'Game room not found.');
    }

    if (room.status !== 'IN_PROGRESS') {
      throw new AppError(409, 'GAME_NOT_IN_PROGRESS', 'Game is not currently in progress.');
    }

    const participant = room.participants.find(
      (p) => p.guestSessionId === guest.sessionId
    );
    if (!participant) {
      throw new AppError(403, 'NOT_IN_ROOM', 'You are not a participant in this room.');
    }

    if (payload?.clientActionId) {
      const existingAction = await prisma.gameAction.findUnique({
        where: {
          gameSessionId_clientActionId: {
            gameSessionId: room.id,
            clientActionId: payload.clientActionId,
          },
        },
      });

      if (existingAction) {
        return { action: existingAction, deduplicated: true };
      }
    }

    const handler = getGameHandler(room.gameType);
    const activePlayers = room.participants.filter((p) => p.role === 'PLAYER');
    const activeRoundId = room.currentState?.activeRoundId || null;
    const currentRound = activeRoundId
      ? await prisma.gameRound.findUnique({ where: { id: activeRoundId } })
      : null;

    let result;
    try {
      result = await prisma.$transaction(async (tx) =>
        handler.handleAction({
          tx,
          room,
          participant,
          activePlayers,
          currentRound,
          payload,
          now,
        })
      );
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new AppError(
          409,
          'ALREADY_SUBMITTED',
          'You have already submitted an action for this round.'
        );
      }
      throw error;
    }

    if (room.gameType === 'CONNECT_FOUR') {
      if (result.isFinished) {
        clearRoomTimer(room.id);
        unregisterVisitRoom(room.visitId, room.id);
      } else if (result.timerDelayMs) {
        scheduleRoomTimer(room.id, result.timerDelayMs, () =>
          onRoomTimerExpired(room.id)
        );
      }

      const updatedParticipants = await prisma.gameParticipant.findMany({
        where: { gameSessionId: room.id, status: 'JOINED' },
        orderBy: { seatOrder: 'asc' },
      });

      emitToGameRoom(room.id, 'game:move_applied', {
        serverTime: now.toISOString(),
        lastMove: result.nextState.lastMove,
        currentState: result.nextState,
        participants: updatedParticipants,
      });

      if (result.isFinished) {
        emitToGameRoom(room.id, 'game:completed', {
          roomId: room.id,
          winnerParticipantId: result.updatedRoom.winnerParticipantId,
          isDraw: result.nextState.isDraw,
          participants: updatedParticipants,
        });
      }

      return {
        action: result.actionRecord,
        currentState: result.nextState,
        deduplicated: false,
      };
    }

    // TABLE_BATTLE and TABLE_VIBES
    if (room.gameType === 'TABLE_VIBES' && !result.revealResult) {
      emitToGameRoom(room.id, 'game:vote_progress', {
        roundId: currentRound.id,
        votedCount: result.votedCount,
        totalPlayers: result.totalPlayers,
      });
    }

    if (result.revealResult) {
      clearRoomTimer(room.id);
      scheduleRoomTimer(room.id, result.revealResult.timerDelayMs, () =>
        onRoomTimerExpired(room.id)
      );

      const updatedParticipants = await prisma.gameParticipant.findMany({
        where: { gameSessionId: room.id, status: 'JOINED' },
        orderBy: [{ score: 'desc' }, { seatOrder: 'asc' }],
      });

      emitToGameRoom(room.id, 'game:round_revealed', {
        serverTime: now.toISOString(),
        roundId: currentRound.id,
        roundNumber: currentRound.roundNumber,
        currentState: result.revealResult.nextState,
        summary: result.revealResult.summary,
        leaderboard: updatedParticipants,
      });
    }

    return {
      action: result.actionRecord,
      deduplicated: false,
    };
  });
}

export async function onRoomTimerExpired(roomId) {
  return withRoomLock(roomId, async () => {
    const prisma = getPrismaClient();
    const now = new Date();

    const room = await prisma.gameSession.findUnique({
      where: { id: roomId },
      include: {
        participants: {
          where: { status: 'JOINED' },
          orderBy: { seatOrder: 'asc' },
        },
      },
    });

    if (!room || room.status !== 'IN_PROGRESS') {
      clearRoomTimer(roomId);
      return null;
    }

    const handler = getGameHandler(room.gameType);
    const activePlayers = room.participants.filter((p) => p.role === 'PLAYER');

    if (room.gameType === 'CONNECT_FOUR') {
      const outcome = await prisma.$transaction(async (tx) =>
        handler.handleTurnTimeout({ tx, room, now })
      );

      if (outcome) {
        unregisterVisitRoom(room.visitId, room.id);
        const participants = await prisma.gameParticipant.findMany({
          where: { gameSessionId: room.id, status: 'JOINED' },
          orderBy: [{ score: 'desc' }, { seatOrder: 'asc' }],
        });
        emitToGameRoom(room.id, 'game:completed', {
          roomId: room.id,
          winnerParticipantId: outcome.updatedRoom.winnerParticipantId,
          forfeitedByParticipantId: outcome.nextState.forfeitedByParticipantId,
          participants,
        });
      }
      return outcome;
    }

    const state = room.currentState || {};
    const currentRound = state.activeRoundId
      ? await prisma.gameRound.findUnique({ where: { id: state.activeRoundId } })
      : null;

    if (state.phase === 'QUESTION' || state.phase === 'VOTING') {
      const revealResult = await prisma.$transaction(async (tx) =>
        handler.revealCurrentRound({ tx, room, currentRound, now })
      );

      if (revealResult) {
        scheduleRoomTimer(room.id, revealResult.timerDelayMs, () =>
          onRoomTimerExpired(room.id)
        );
        const leaderboard = await prisma.gameParticipant.findMany({
          where: { gameSessionId: room.id, status: 'JOINED' },
          orderBy: [{ score: 'desc' }, { seatOrder: 'asc' }],
        });
        emitToGameRoom(room.id, 'game:round_revealed', {
          serverTime: now.toISOString(),
          roundId: currentRound.id,
          roundNumber: currentRound.roundNumber,
          currentState: revealResult.nextState,
          summary: revealResult.summary,
          leaderboard,
        });
      }
      return revealResult;
    }

    if (state.phase === 'REVEAL') {
      const advanceResult = await prisma.$transaction(async (tx) =>
        handler.advanceAfterReveal({ tx, room, activePlayers, now })
      );

      if (advanceResult.completed) {
        unregisterVisitRoom(room.visitId, room.id);
        const leaderboard = await prisma.gameParticipant.findMany({
          where: { gameSessionId: room.id, status: 'JOINED' },
          orderBy: [{ score: 'desc' }, { seatOrder: 'asc' }],
        });
        emitToGameRoom(room.id, 'game:completed', {
          roomId: room.id,
          winnerParticipantId: advanceResult.updatedRoom.winnerParticipantId,
          leaderboard,
        });
      } else {
        scheduleRoomTimer(room.id, advanceResult.timerDelayMs, () =>
          onRoomTimerExpired(room.id)
        );
        const sanitizedRound = handler.sanitizeRoundForClient(
          advanceResult.round,
          advanceResult.nextState.phase
        );
        emitToGameRoom(room.id, 'game:round_started', {
          serverTime: now.toISOString(),
          currentState: advanceResult.nextState,
          round: sanitizedRound,
        });
      }
      return advanceResult;
    }

    return null;
  });
}

export async function getGameRoomSnapshot({ guest, roomId }) {
  const prisma = getPrismaClient();

  let room = await prisma.gameSession.findFirst({
    where: { id: roomId, visitId: guest.visitId },
    include: {
      participants: {
        where: { status: 'JOINED' },
        orderBy: [{ score: 'desc' }, { seatOrder: 'asc' }],
      },
    },
  });

  if (!room) {
    throw new AppError(404, 'GAME_ROOM_NOT_FOUND', 'Game room not found for this table visit.');
  }

  // Reconcile if timer expired while process restarted
  if (
    room.status === 'IN_PROGRESS' &&
    room.currentState?.endsAt &&
    Date.now() > new Date(room.currentState.endsAt).getTime() + 1500
  ) {
    await onRoomTimerExpired(room.id);
    room = await prisma.gameSession.findUnique({
      where: { id: room.id },
      include: {
        participants: {
          where: { status: 'JOINED' },
          orderBy: [{ score: 'desc' }, { seatOrder: 'asc' }],
        },
      },
    });
  }

  const activeRoundId = room.currentState?.activeRoundId || null;
  const currentRound = activeRoundId
    ? await prisma.gameRound.findUnique({ where: { id: activeRoundId } })
    : null;

  return buildSanitizedSnapshot(
    room,
    room.participants,
    currentRound,
    guest.sessionId
  );
}

export async function createRematchRoom({ guest, roomId, idempotencyKey }) {
  const prisma = getPrismaClient();

  const previous = await prisma.gameSession.findFirst({
    where: { id: roomId, visitId: guest.visitId },
    include: {
      participants: {
        where: { status: 'JOINED' },
        orderBy: { seatOrder: 'asc' },
      },
    },
  });

  if (!previous) {
    throw new AppError(404, 'GAME_ROOM_NOT_FOUND', 'Original game room not found.');
  }

  if (previous.status !== 'COMPLETED' && previous.status !== 'CANCELLED') {
    throw new AppError(409, 'GAME_NOT_FINISHED', 'Finish the current game before starting a rematch.');
  }

  if (idempotencyKey) {
    const existing = await prisma.gameSession.findUnique({
      where: {
        visitId_idempotencyKey: {
          visitId: guest.visitId,
          idempotencyKey,
        },
      },
      include: { participants: { orderBy: { seatOrder: 'asc' } } },
    });
    if (existing) {
      return {
        snapshot: buildSanitizedSnapshot(existing, existing.participants, null, guest.sessionId),
        deduplicated: true,
      };
    }
  }

  const created = await prisma.$transaction(async (tx) => {
    const newRoom = await tx.gameSession.create({
      data: {
        restaurantId: guest.restaurantId,
        branchId: guest.branchId,
        tableId: guest.tableId,
        visitId: guest.visitId,
        gameType: previous.gameType,
        status: 'LOBBY',
        hostSessionId: guest.sessionId,
        config: previous.config,
        currentState: { phase: 'LOBBY' },
        rematchFromId: previous.id,
        idempotencyKey: idempotencyKey || null,
      },
    });

    const newParticipants = [];
    for (let i = 0; i < previous.participants.length; i += 1) {
      const prevP = previous.participants[i];
      const createdP = await tx.gameParticipant.create({
        data: {
          gameSessionId: newRoom.id,
          guestSessionId: prevP.guestSessionId,
          displayName: prevP.displayName,
          role: prevP.role,
          seatOrder: i + 1,
          isReady: prevP.guestSessionId === guest.sessionId,
          status: 'JOINED',
        },
      });
      newParticipants.push(createdP);
    }

    return { newRoom, newParticipants };
  });

  registerVisitRoom(guest.visitId, created.newRoom.id);

  const snapshot = buildSanitizedSnapshot(
    created.newRoom,
    created.newParticipants,
    null,
    guest.sessionId
  );

  emitToGameRoom(previous.id, 'game:rematch_ready', {
    newRoomId: created.newRoom.id,
    gameType: created.newRoom.gameType,
  });

  return { snapshot, deduplicated: false };
}

export async function leaveGameRoom({ guest, roomId }) {
  return withRoomLock(roomId, async () => {
    const prisma = getPrismaClient();
    const now = new Date();

    const room = await prisma.gameSession.findFirst({
      where: { id: roomId, visitId: guest.visitId },
      include: {
        participants: {
          where: { status: 'JOINED' },
          orderBy: { seatOrder: 'asc' },
        },
      },
    });

    if (!room) {
      throw new AppError(404, 'GAME_ROOM_NOT_FOUND', 'Game room not found.');
    }

    const participant = room.participants.find(
      (p) => p.guestSessionId === guest.sessionId
    );
    if (!participant) {
      throw new AppError(404, 'NOT_IN_ROOM', 'You are not in this room.');
    }

    await prisma.gameParticipant.update({
      where: { id: participant.id },
      data: { status: 'LEFT' },
    });

    const remaining = room.participants.filter((p) => p.id !== participant.id);

    if (remaining.length === 0 && (room.status === 'LOBBY' || room.status === 'IN_PROGRESS')) {
      clearRoomTimer(room.id);
      unregisterVisitRoom(room.visitId, room.id);
      await prisma.gameSession.update({
        where: { id: room.id },
        data: { status: 'CANCELLED', endedAt: now },
      });
      emitToGameRoom(room.id, 'game:cancelled', {
        roomId: room.id,
        reason: 'All players left the room.',
      });
      return { roomId: room.id, status: 'CANCELLED' };
    }

    // Auto-promote new host if host left
    if (room.hostSessionId === guest.sessionId && remaining.length > 0) {
      await prisma.gameSession.update({
        where: { id: room.id },
        data: { hostSessionId: remaining[0].guestSessionId },
      });
    }

    emitToGameRoom(room.id, 'game:player_left', {
      participantId: participant.id,
      participants: remaining,
    });

    return { roomId: room.id, status: room.status };
  });
}

export async function getVisitLeaderboard({ guest }) {
  const prisma = getPrismaClient();

  const participants = await prisma.gameParticipant.findMany({
    where: {
      gameSession: {
        visitId: guest.visitId,
        status: 'COMPLETED',
      },
      role: 'PLAYER',
    },
    select: {
      guestSessionId: true,
      displayName: true,
      score: true,
      gameSession: {
        select: {
          id: true,
          gameType: true,
          winnerParticipantId: true,
        },
      },
      id: true,
    },
  });

  const totals = new Map();
  for (const row of participants) {
    const entry = totals.get(row.guestSessionId) || {
      guestSessionId: row.guestSessionId,
      displayName: row.displayName,
      totalScore: 0,
      gamesPlayed: 0,
      wins: 0,
    };
    entry.displayName = row.displayName;
    entry.totalScore += row.score;
    entry.gamesPlayed += 1;
    if (row.gameSession.winnerParticipantId === row.id) {
      entry.wins += 1;
    }
    totals.set(row.guestSessionId, entry);
  }

  const leaderboard = [...totals.values()].sort(
    (a, b) => b.wins - a.wins || b.totalScore - a.totalScore
  );

  return { visitId: guest.visitId, leaderboard };
}

/**
 * Non-blocking cleanup called when staff closes a TableVisit.
 * Never throws so visit closure / billing is never impacted.
 */
export async function abortVisitGames(visitId) {
  try {
    const prisma = getPrismaClient();
    clearTimersForVisit(visitId);

    const active = await prisma.gameSession.findMany({
      where: { visitId, status: { in: ['LOBBY', 'IN_PROGRESS'] } },
      select: { id: true },
    });

    if (active.length === 0) return;

    const now = new Date();
    await prisma.gameSession.updateMany({
      where: { visitId, status: { in: ['LOBBY', 'IN_PROGRESS'] } },
      data: { status: 'CANCELLED', endedAt: now },
    });

    for (const room of active) {
      clearRoomTimer(room.id);
      emitToGameRoom(room.id, 'game:cancelled', {
        roomId: room.id,
        reason: 'Table visit closed.',
      });
    }
  } catch (error) {
    console.error(`[DinerringPlay] Non-blocking visit cleanup warning for ${visitId}:`, error.message);
  }
}
