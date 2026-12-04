import { AppError } from '../../../../utils/app-error.js';

const DEFAULT_CONFIG = {
  category: 'ALL',
  roundCount: 5,
  timePerRoundSec: 20,
};

const REVEAL_DURATION_MS = 5000;
const GRACE_PERIOD_MS = 300;

function shuffleArray(items) {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function buildVoteOptions(question, activePlayers) {
  if (Array.isArray(question.options) && question.options.length > 0) {
    return question.options.map((label, idx) => ({
      id: `opt_${idx}`,
      label,
      type: 'OPTION',
    }));
  }

  return activePlayers.map((p) => ({
    id: p.id,
    label: p.displayName,
    type: 'PLAYER',
  }));
}

export const tableVibesHandler = {
  gameType: 'TABLE_VIBES',
  minPlayers: 2,
  maxPlayers: 8,

  normalizeConfig(raw = {}) {
    const allowedCategories = ['ALL', 'MOST_LIKELY_TO', 'DINING_CONFESSIONS'];
    const category = allowedCategories.includes(raw.category)
      ? raw.category
      : DEFAULT_CONFIG.category;
    const roundCount = [3, 5, 8].includes(Number(raw.roundCount))
      ? Number(raw.roundCount)
      : DEFAULT_CONFIG.roundCount;
    const timePerRoundSec = [15, 20, 30].includes(Number(raw.timePerRoundSec))
      ? Number(raw.timePerRoundSec)
      : DEFAULT_CONFIG.timePerRoundSec;

    return { category, roundCount, timePerRoundSec };
  },

  validateStart(activePlayers) {
    if (activePlayers.length < this.minPlayers) {
      throw new AppError(
        400,
        'NOT_ENOUGH_PLAYERS',
        'At least 2 players are required to start Table Vibes.'
      );
    }
  },

  async startMatch({ tx, room, activePlayers, now }) {
    const config = this.normalizeConfig(room.config);
    const where = {
      gameType: 'TABLE_VIBES',
      isActive: true,
      ...(config.category !== 'ALL' ? { category: config.category } : {}),
    };

    const pool = await tx.gameQuestion.findMany({ where });
    if (pool.length === 0) {
      throw new AppError(
        409,
        'NO_PROMPTS_AVAILABLE',
        `No active Table Vibes prompts found for category ${config.category}.`
      );
    }

    const selected = shuffleArray(pool).slice(
      0,
      Math.min(config.roundCount, pool.length)
    );
    const firstQ = selected[0];
    const endsAt = new Date(now.getTime() + config.timePerRoundSec * 1000);
    const voteOptions = buildVoteOptions(firstQ, activePlayers);

    const round = await tx.gameRound.create({
      data: {
        gameSessionId: room.id,
        roundNumber: 1,
        questionId: firstQ.id,
        promptSnapshot: {
          category: firstQ.category,
          prompt: firstQ.prompt,
          voteOptions,
        },
        startedAt: now,
        endsAt,
      },
    });

    const currentState = {
      phase: 'VOTING',
      currentRoundNumber: 1,
      totalRounds: selected.length,
      questionIds: selected.map((q) => q.id),
      activeRoundId: round.id,
      endsAt: endsAt.toISOString(),
      votedCount: 0,
      totalPlayers: activePlayers.length,
    };

    return {
      currentState,
      round,
      timerDelayMs: config.timePerRoundSec * 1000,
    };
  },

  async handleAction({ tx, room, participant, activePlayers, currentRound, payload, now }) {
    const state = room.currentState;
    if (state.phase !== 'VOTING' || !currentRound) {
      throw new AppError(409, 'ROUND_NOT_ACCEPTING_VOTES', 'No active voting round right now.');
    }

    if (now.getTime() > new Date(currentRound.endsAt).getTime() + GRACE_PERIOD_MS) {
      throw new AppError(409, 'TIME_EXPIRED', 'Voting time has expired for this round.');
    }

    const targetId = String(payload?.targetId || '').trim();
    const voteOptions = currentRound.promptSnapshot?.voteOptions || [];
    const matched = voteOptions.find((opt) => opt.id === targetId);
    if (!matched) {
      throw new AppError(400, 'INVALID_VOTE_TARGET', 'Invalid vote option selected.');
    }

    const actionRecord = await tx.gameAction.create({
      data: {
        gameSessionId: room.id,
        roundId: currentRound.id,
        participantId: participant.id,
        actionType: 'VOTE',
        payload: { targetId: matched.id, targetLabel: matched.label },
        pointsAwarded: 0,
        clientActionId: payload?.clientActionId || null,
      },
    });

    const voteCount = await tx.gameAction.count({
      where: { gameSessionId: room.id, roundId: currentRound.id },
    });

    const nextVotingState = {
      ...state,
      votedCount: voteCount,
      totalPlayers: activePlayers.length,
    };

    await tx.gameSession.update({
      where: { id: room.id },
      data: { currentState: nextVotingState },
    });

    const allVoted = voteCount >= activePlayers.length;
    let revealResult = null;
    if (allVoted) {
      revealResult = await this.revealCurrentRound({
        tx,
        room: { ...room, currentState: nextVotingState },
        currentRound,
        now,
      });
    }

    return {
      actionRecord,
      allAnswered: allVoted,
      votedCount: voteCount,
      totalPlayers: activePlayers.length,
      revealResult,
    };
  },

  async revealCurrentRound({ tx, room, currentRound, now }) {
    if (currentRound.revealedAt) {
      return null;
    }

    const actions = await tx.gameAction.findMany({
      where: { gameSessionId: room.id, roundId: currentRound.id },
      select: { payload: true },
    });

    const voteOptions = currentRound.promptSnapshot?.voteOptions || [];
    const tallyMap = new Map(
      voteOptions.map((opt) => [opt.id, { id: opt.id, label: opt.label, type: opt.type, votes: 0 }])
    );

    for (const act of actions) {
      const targetId = act.payload?.targetId;
      if (tallyMap.has(targetId)) {
        tallyMap.get(targetId).votes += 1;
      }
    }

    const tally = [...tallyMap.values()].sort((a, b) => b.votes - a.votes);
    const maxVotes = tally[0]?.votes || 0;
    const winners = maxVotes > 0 ? tally.filter((t) => t.votes === maxVotes) : [];

    // Award 1 fun social point to player(s) picked by the table
    for (const w of winners) {
      if (w.type === 'PLAYER') {
        await tx.gameParticipant.update({
          where: { id: w.id },
          data: { score: { increment: 1 } },
        });
      }
    }

    const summary = {
      totalVotes: actions.length,
      tally,
      winners,
      isTie: winners.length > 1,
    };

    await tx.gameRound.update({
      where: { id: currentRound.id },
      data: { revealedAt: now, summary },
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

  async advanceAfterReveal({ tx, room, activePlayers, now }) {
    const state = room.currentState;
    const nextRoundNumber = state.currentRoundNumber + 1;

    if (nextRoundNumber > state.totalRounds) {
      const participants = await tx.gameParticipant.findMany({
        where: { gameSessionId: room.id, role: 'PLAYER', status: 'JOINED' },
        orderBy: [{ score: 'desc' }, { seatOrder: 'asc' }],
      });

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
          winnerParticipantId: participants[0]?.id || null,
          endedAt: now,
        },
      });

      return { completed: true, updatedRoom, timerDelayMs: null };
    }

    const nextQuestionId = state.questionIds[nextRoundNumber - 1];
    const question = await tx.gameQuestion.findUnique({ where: { id: nextQuestionId } });
    const config = this.normalizeConfig(room.config);
    const endsAt = new Date(now.getTime() + config.timePerRoundSec * 1000);
    const voteOptions = buildVoteOptions(question, activePlayers);

    const round = await tx.gameRound.create({
      data: {
        gameSessionId: room.id,
        roundNumber: nextRoundNumber,
        questionId: question.id,
        promptSnapshot: {
          category: question.category,
          prompt: question.prompt,
          voteOptions,
        },
        startedAt: now,
        endsAt,
      },
    });

    const nextState = {
      ...state,
      phase: 'VOTING',
      currentRoundNumber: nextRoundNumber,
      activeRoundId: round.id,
      endsAt: endsAt.toISOString(),
      votedCount: 0,
      totalPlayers: activePlayers.length,
    };

    await tx.gameSession.update({
      where: { id: room.id },
      data: { currentState: nextState },
    });

    return {
      completed: false,
      round,
      nextState,
      timerDelayMs: config.timePerRoundSec * 1000,
    };
  },

  sanitizeRoundForClient(round, phase) {
    if (!round) return null;
    const snapshot = round.promptSnapshot || {};
    return {
      id: round.id,
      roundNumber: round.roundNumber,
      category: snapshot.category,
      prompt: snapshot.prompt,
      voteOptions: snapshot.voteOptions || [],
      startedAt: round.startedAt,
      endsAt: round.endsAt,
      revealedAt: round.revealedAt,
      summary: phase === 'REVEAL' || round.revealedAt ? round.summary : null,
    };
  },
};
