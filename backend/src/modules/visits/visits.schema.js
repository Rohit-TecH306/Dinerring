import { z } from 'zod';

export const openVisitParamSchema = z.object({
  restaurantId: z.string().uuid('Invalid restaurantId.'),
  branchId: z.string().uuid('Invalid branchId.'),
  tableId: z.string().uuid('Invalid tableId.'),
});

export const closeVisitParamSchema = z.object({
  restaurantId: z.string().uuid('Invalid restaurantId.'),
  branchId: z.string().uuid('Invalid branchId.'),
  visitId: z.string().uuid('Invalid visitId.'),
});

export const closeVisitBodySchema = z.object({
  reason: z.string().trim().max(500).optional(),
});

export const joinVisitSchema = z.object({
  qrToken: z.string().trim().min(16, 'Invalid QR token.').max(128),
});
