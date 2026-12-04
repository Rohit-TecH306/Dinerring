import { z } from 'zod';

export const roomIdParamSchema = z.object({
  roomId: z.string().uuid('Invalid roomId.'),
});

export const createGameRoomSchema = z.object({
  gameType: z.enum(['TABLE_BATTLE', 'TABLE_VIBES', 'CONNECT_FOUR']),
  displayName: z.string().trim().min(1, 'Display name is required.').max(40),
  idempotencyKey: z.string().trim().min(1).max(128).optional(),
  config: z.record(z.string(), z.unknown()).optional().default({}),
});

export const joinGameRoomSchema = z.object({
  displayName: z.string().trim().min(1, 'Display name is required.').max(40),
});

export const readyGameRoomSchema = z.object({
  isReady: z.boolean().optional(),
});

export const submitGameActionSchema = z.object({
  clientActionId: z.string().trim().min(1).max(128).optional(),
  selectedIndex: z.number().int().min(0).max(20).optional(),
  targetId: z.string().trim().min(1).max(128).optional(),
  column: z.number().int().min(0).max(6).optional(),
  expectedTurnNumber: z.number().int().min(1).optional(),
});

export const rematchGameRoomSchema = z
  .object({
    idempotencyKey: z.string().trim().min(1).max(128).optional(),
  })
  .optional()
  .default({});
