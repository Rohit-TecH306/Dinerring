import { AppError } from '../../../../utils/app-error.js';

const ROWS = 6;
const COLS = 7;

const DEFAULT_CONFIG = {
  turnTimeoutSec: 30,
};

function createEmptyBoard() {
  return Array.from({ length: ROWS }, () => Array(COLS).fill(null));
}

function findLowestEmptyRow(board, col) {
  for (let r = ROWS - 1; r >= 0; r -= 1) {
    if (board[r][col] === null) {
      return r;
    }
  }
  return -1;
}

function checkWinFromCell(board, row, col, color) {
  const directions = [
    [0, 1],  // Horizontal
    [1, 0],  // Vertical
    [1, 1],  // Diagonal down-right
    [1, -1], // Diagonal down-left
  ];

  for (const [dr, dc] of directions) {
    const cells = [[row, col]];

    for (const step of [1, -1]) {
      let r = row + dr * step;
      let c = col + dc * step;
      while (r >= 0 && r < ROWS && c >= 0 && c < COLS && board[r][c] === color) {
        cells.push([r, c]);
        r += dr * step;
        c += dc * step;
      }
    }

    if (cells.length >= 4) {
      return cells;
    }
  }

  return null;
}

export const connectFourHandler = {
  gameType: 'CONNECT_FOUR',
  minPlayers: 2,
  maxPlayers: 2,

  normalizeConfig(raw = {}) {
    const turnTimeoutSec = [15, 30, 45, 60].includes(Number(raw.turnTimeoutSec))
      ? Number(raw.turnTimeoutSec)
      : DEFAULT_CONFIG.turnTimeoutSec;
    return { turnTimeoutSec };
  },

  validateStart(activePlayers) {
    if (activePlayers.length !== 2) {
      throw new AppError(
        400,
        'PLAYER_COUNT_INVALID',
        'Connect Four requires exactly 2 active players (additional guests can spectate).'
      );
    }
  },

  async startMatch({ room, activePlayers, now }) {
    const config = this.normalizeConfig(room.config);
    const ordered = [...activePlayers].sort((a, b) => a.seatOrder - b.seatOrder);
    const playerOne = ordered[0];
    const playerTwo = ordered[1];
    const endsAt = new Date(now.getTime() + config.turnTimeoutSec * 1000);

    const currentState = {
      phase: 'PLAYING',
      rows: ROWS,
      cols: COLS,
      board: createEmptyBoard(),
      players: {
        RED: playerOne.id,
        YELLOW: playerTwo.id,
      },
      currentTurnColor: 'RED',
      currentTurnParticipantId: playerOne.id,
      turnNumber: 1,
      moveCount: 0,
      lastMove: null,
      winningCells: null,
      isDraw: false,
      endsAt: endsAt.toISOString(),
    };

    return {
      currentState,
      round: null,
      timerDelayMs: config.turnTimeoutSec * 1000,
    };
  },

  async handleAction({ tx, room, participant, activePlayers, payload, now }) {
    const state = room.currentState;
    if (state.phase !== 'PLAYING') {
      throw new AppError(409, 'MATCH_NOT_PLAYING', 'Connect Four match is not currently active.');
    }

    if (participant.role !== 'PLAYER') {
      throw new AppError(403, 'SPECTATOR_CANNOT_PLAY', 'Spectators cannot make moves.');
    }

    if (state.currentTurnParticipantId !== participant.id) {
      throw new AppError(409, 'NOT_YOUR_TURN', 'Wait for your turn before dropping a disc.');
    }

    if (
      payload?.expectedTurnNumber !== undefined &&
      Number(payload.expectedTurnNumber) !== state.turnNumber
    ) {
      throw new AppError(409, 'STALE_TURN', 'Board state has changed. Please refresh and try again.');
    }

    const col = Number(payload?.column);
    if (!Number.isInteger(col) || col < 0 || col >= COLS) {
      throw new AppError(400, 'INVALID_COLUMN', 'Column must be an integer between 0 and 6.');
    }

    const board = state.board.map((row) => [...row]);
    const row = findLowestEmptyRow(board, col);
    if (row === -1) {
      throw new AppError(409, 'COLUMN_FULL', 'That column is already full.');
    }

    const color = state.players.RED === participant.id ? 'RED' : 'YELLOW';
    board[row][col] = color;
    const moveCount = state.moveCount + 1;

    const winningCells = checkWinFromCell(board, row, col, color);
    const isDraw = !winningCells && moveCount >= ROWS * COLS;
    const isFinished = Boolean(winningCells || isDraw);

    const actionRecord = await tx.gameAction.create({
      data: {
        gameSessionId: room.id,
        roundId: null,
        participantId: participant.id,
        actionType: 'DROP_DISC',
        payload: { column: col, row, color, turnNumber: state.turnNumber },
        pointsAwarded: winningCells ? 1 : 0,
        clientActionId: payload?.clientActionId || null,
      },
    });

    if (winningCells) {
      await tx.gameParticipant.update({
        where: { id: participant.id },
        data: { score: { increment: 1 } },
      });
    }

    const config = this.normalizeConfig(room.config);
    const nextColor = color === 'RED' ? 'YELLOW' : 'RED';
    const nextParticipantId = state.players[nextColor];
    const nextEndsAt = isFinished
      ? null
      : new Date(now.getTime() + config.turnTimeoutSec * 1000).toISOString();

    const nextState = {
      ...state,
      phase: isFinished ? 'COMPLETED' : 'PLAYING',
      board,
      currentTurnColor: isFinished ? null : nextColor,
      currentTurnParticipantId: isFinished ? null : nextParticipantId,
      turnNumber: state.turnNumber + 1,
      moveCount,
      lastMove: { row, column: col, color, participantId: participant.id },
      winningCells,
      isDraw,
      endsAt: nextEndsAt,
    };

    const updatedRoom = await tx.gameSession.update({
      where: { id: room.id },
      data: {
        currentState: nextState,
        ...(isFinished
          ? {
              status: 'COMPLETED',
              winnerParticipantId: winningCells ? participant.id : null,
              endedAt: now,
            }
          : {}),
      },
    });

    return {
      actionRecord,
      updatedRoom,
      nextState,
      isFinished,
      timerDelayMs: isFinished ? null : config.turnTimeoutSec * 1000,
    };
  },

  async handleTurnTimeout({ tx, room, now }) {
    const state = room.currentState;
    if (state.phase !== 'PLAYING') {
      return null;
    }

    const timedOutId = state.currentTurnParticipantId;
    const winnerId =
      state.players.RED === timedOutId ? state.players.YELLOW : state.players.RED;

    if (winnerId) {
      await tx.gameParticipant.update({
        where: { id: winnerId },
        data: { score: { increment: 1 } },
      });
    }

    const nextState = {
      ...state,
      phase: 'COMPLETED',
      currentTurnColor: null,
      currentTurnParticipantId: null,
      endsAt: null,
      forfeitedByParticipantId: timedOutId,
    };

    const updatedRoom = await tx.gameSession.update({
      where: { id: room.id },
      data: {
        status: 'COMPLETED',
        currentState: nextState,
        winnerParticipantId: winnerId || null,
        endedAt: now,
      },
    });

    return { updatedRoom, nextState };
  },
};
