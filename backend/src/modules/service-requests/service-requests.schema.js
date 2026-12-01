import { z } from 'zod';

export const branchScopeParamSchema = z.object({
  restaurantId: z.string().uuid('Invalid restaurantId.'),
  branchId: z.string().uuid('Invalid branchId.'),
});

export const serviceRequestParamSchema = z.object({
  restaurantId: z.string().uuid('Invalid restaurantId.'),
  branchId: z.string().uuid('Invalid branchId.'),
  requestId: z.string().uuid('Invalid requestId.'),
});

export const createServiceRequestSchema = z.object({
  type: z.enum([
    'WATER',
    'CUTLERY',
    'WAITER_ASSISTANCE',
    'MANAGER_ASSISTANCE',
    'BILL_REQUEST',
  ]),
  note: z.string().trim().max(300).optional(),
});

export const listServiceRequestsQuerySchema = z.object({
  status: z.enum(['OPEN', 'IN_PROGRESS', 'RESOLVED', 'CANCELLED']).optional(),
});
