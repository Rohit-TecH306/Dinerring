import { AppError } from '../../../../utils/app-error.js';

const DEFAULT_CONFIG = {
  category: 'FOODIE_CHALLENGE',
  questionCount: 5,
  timePerQuestionSec: 15,
};

const REVEAL_DURATION_MS = 4000;
const GRACE_PERIOD_MS = 300;
const BASE_POINTS = 100;
const MAX_SPEED_BONUS = 50;

function shuffleArray(items) {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export const tableBattleHandler = {
  gameType: 'TABLE_BATTLE',
  minPlayers: 1,
  maxPlayers: 8,

  normalizeConfig(raw = {}) {
    const allowedCategories = [
      'FOODIE_CHALLENGE',
      'GENERAL_KNOWLEDGE',
      'POP_CULTURE',
      'MIXED',
    ];
    const category = allowedCategories.includes(raw.category)
      ? raw.category
      : DEFAULT_CONFIG.category;
    const questionCount = [3, 5, 10].includes(Number(raw.questionCount))
      ? Number(raw.questionCount)
      : DEFAULT_CONFIG.questionCount;
    const timePerQuestionSec = [10, 15, 20, 30].includes(Number(raw.timePerQuestionSec))
      ? Number(raw.timePerQuestionSec)
      : DEFAULT_CONFIG.timePerQuestionSec;

    return { category, questionCount, timePerQuestionSec };
  },

  validateStart(activePlayers) {
    if (activePlayers.length < this.minPlayers) {
      throw new AppError(
        400,
        'NOT_ENOUGH_PLAYERS',
        'At least 1 player is required to start Table Battle.'
      );
    }
  },

  async startMatch({ tx, room, now }) {
    const config = this.normalizeConfig(room.config);
    const where = {
      gameType: 'TABLE_BATTLE',
      isActive: true,
      ...(config.category !== 'MIXED' ? { category: config.category } : {}),
    };

    const pool = await tx.gameQuestion.findMany({ where });
    if (pool.length === 0) {
      throw new AppError(
        409,
        'NO_QUESTIONS_AVAILABLE',
        `No active Table Battle questions found for category ${config.category}.`
      );
    }

    const selected = shuffleArray(pool).slice(
      0,
      Math.min(config.questionCount, pool.length)
    );
    const firstQ = selected[0];
    const endsAt = new Date(now.getTime() + config.timePerQuestionSec * 1000);

    const round = await tx.gameRound.create({
      data: {
        gameSessionId: room.id,
        roundNumber: 1,
        questionId: firstQ.id,
        promptSnapshot: {
          category: firstQ.category,
          difficulty: firstQ.difficulty,
          prompt: firstQ.prompt,
          options: firstQ.options,
          correctIndex: firstQ.correctIndex,
        },
        startedAt: now,
        endsAt,
      },
    });

    const currentState = {
      phase: 'QUESTION',
      currentRoundNumber: 1,
      totalRounds: selected.length,
      questionIds: selected.map((q) => q.id),
      activeRoundId: round.id,
      endsAt: endsAt.toISOString(),
    };

    return {
      currentState,
      round,
      timerDelayMs: config.timePerQuestionSec * 1000,
    };
  },

  async handleAction({ tx, room, participant, activePlayers, currentRound, payload, now }) {
    const state = room.currentState;
    if (state.phase !== 'QUESTION' || !currentRound) {
      throw new AppError(409, 'ROUND_NOT_ACCEPTING_ANSWERS', 'No active question right now.');
    }

    if (now.getTime() > new Date(currentRound.endsAt).getTime() + GRACE_PERIOD_MS) {
      throw new AppError(409, 'TIME_EXPIRED', 'Time is up for this question.');
    }

    const selectedIndex = Number(payload?.selectedIndex);
    const options = currentRound.promptSnapshot?.options || [];
    if (!Number.isInteger(selectedIndex) || selectedIndex < 0 || selectedIndex >= options.length) {
      throw new AppError(400, 'INVALID_ANSWER_OPTION', 'Selected option index is out of range.');
    }

    const correctIndex = currentRound.promptSnapshot.correctIndex;
    const isCorrect = selectedIndex === correctIndex;

    let pointsAwarded = 0;
    if (isCorrect) {
      const totalMs =
        new Date(currentRound.endsAt).getTime() - new Date(currentRound.startedAt).getTime();
      const remainingMs = Math.max(0, new Date(currentRound.endsAt).getTime() - now.getTime());
      const speedRatio = totalMs > 0 ? Math.min(1, remainingMs / totalMs) : 0;
      pointsAwarded = BASE_POINTS + Math.round(MAX_SPEED_BONUS * speedRatio);
    }

    const actionRecord = await tx.gameAction.create({
      data: {
        gameSessionId: room.id,
        roundId: currentRound.id,
        participantId: participant.id,
        actionType: 'ANSWER',
        payload: { selectedIndex },
        isCorrect,
        pointsAwarded,
        clientActionId: payload?.clientActionId || null,
      },
    });

    if (pointsAwarded > 0) {
      await tx.gameParticipant.update({
        where: { id: participant.id },
        data: { score: { increment: pointsAwarded } },
      });
    }

    const answerCount = await tx.gameAction.count({
      where: { gameSessionId: room.id, roundId: currentRound.id },
    });

    const allAnswered = answerCount >= activePlayers.length;
    let revealResult = null;
    if (allAnswered) {
      revealResult = await this.revealCurrentRound({ tx, room, currentRound, now });
    }

    return {
      actionRecord,
      allAnswered,
      revealResult,
    };
  },

  async revealCurrentRound({ tx, room, currentRound, now }) {
    if (currentRound.revealedAt) {
      return null;
    }

    const actions = await tx.gameAction.findMany({
      where: { gameSessionId: room.id, roundId: currentRound.id },
      select: {
        participantId: true,
        payload: true,
        isCorrect: true,
        pointsAwarded: true,
      },
    });

    const summary = {
      correctIndex: currentRound.promptSnapshot.correctIndex,
      answers: actions,
    };

    await tx.gameRound.update({
      where: { id: currentRound.id },
      data: {
        revealedAt: now,
        summary,
      },
    });

    const revealEndsAt = new Date(now.getTime() + REVEAL_DURATION_MS);
    const nextState = {
      ...room.currentState,
      phase: 'REVEAL',
      endsAt: revealEndsAt.toISOString(),
    };

    await tx.gameSession.update({
      where: { id: room.id },
      data: { currentState: nextState },
    });

    return {
      nextState,
      summary,
      timerDelayMs: REVEAL_DURATION_MS,
    };
  },

  async advanceAfterReveal({ tx, room, now }) {
    const state = room.currentState;
    const nextRoundNumber = state.currentRoundNumber + 1;

    if (nextRoundNumber > state.totalRounds) {
      const participants = await tx.gameParticipant.findMany({
        where: { gameSessionId: room.id, role: 'PLAYER', status: 'JOINED' },
        orderBy: [{ score: 'desc' }, { seatOrder: 'asc' }],
      });

      const topParticipant = participants[0] || null;
      const completedState = {
        ...state,
        phase: 'COMPLETED',
        endsAt: null,
      };

      const updatedRoom = await tx.gameSession.update({
        where: { id: room.id },
        data: {
          status: 'COMPLETED',
          currentState: completedState,
          winnerParticipantId: topParticipant?.id || null,
          endedAt: now,
        },
      });

      return { completed: true, updatedRoom, timerDelayMs: null };
    }

    const nextQuestionId = state.questionIds[nextRoundNumber - 1];
    const question = await tx.gameQuestion.findUnique({ where: { id: nextQuestionId } });
    const config = this.normalizeConfig(room.config);
    const endsAt = new Date(now.getTime() + config.timePerQuestionSec * 1000);

    const round = await tx.gameRound.create({
      data: {
        gameSessionId: room.id,
        roundNumber: nextRoundNumber,
        questionId: question.id,
        promptSnapshot: {
          category: question.category,
          difficulty: question.difficulty,
          prompt: question.prompt,
          options: question.options,
          correctIndex: question.correctIndex,
        },
        startedAt: now,
        endsAt,
      },
    });

    const nextState = {
      ...state,
      phase: 'QUESTION',
      currentRoundNumber: nextRoundNumber,
      activeRoundId: round.id,
      endsAt: endsAt.toISOString(),
    };

    await tx.gameSession.update({
      where: { id: room.id },
      data: { currentState: nextState },
    });

    return {
      completed: false,
      round,
      nextState,
      timerDelayMs: config.timePerQuestionSec * 1000,
    };
  },

  sanitizeRoundForClient(round, phase) {
    if (!round) return null;
    const snapshot = round.promptSnapshot || {};
    return {
      id: round.id,
      roundNumber: round.roundNumber,
      category: snapshot.category,
      difficulty: snapshot.difficulty,
      prompt: snapshot.prompt,
      options: snapshot.options,
      correctIndex: phase === 'REVEAL' || round.revealedAt ? snapshot.correctIndex : null,
      startedAt: round.startedAt,
      endsAt: round.endsAt,
      revealedAt: round.revealedAt,
      summary: phase === 'REVEAL' || round.revealedAt ? round.summary : null,
    };
  },
};
