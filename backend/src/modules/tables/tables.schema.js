import { z } from 'zod';

export const branchScopeParamSchema = z.object({
  restaurantId: z.string().uuid('Invalid restaurantId.'),
  branchId: z.string().uuid('Invalid branchId.'),
});

export const tableScopeParamSchema = z.object({
  restaurantId: z.string().uuid('Invalid restaurantId.'),
  branchId: z.string().uuid('Invalid branchId.'),
  tableId: z.string().uuid('Invalid tableId.'),
});

export const qrTokenParamSchema = z.object({
  qrToken: z.string().trim().min(16, 'Invalid QR token.').max(128),
});

export const createTableSchema = z.object({
  label: z.string().trim().min(1, 'Table label is required.').max(50),
  capacity: z.number().int().min(1, 'Capacity must be at least 1.').max(50),
});
