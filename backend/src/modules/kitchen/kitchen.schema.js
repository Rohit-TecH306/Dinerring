import { z } from 'zod';

export const branchScopeParamSchema = z.object({
  restaurantId: z.string().uuid('Invalid restaurantId.'),
  branchId: z.string().uuid('Invalid branchId.'),
});

export const kitchenOrderParamSchema = z.object({
  restaurantId: z.string().uuid('Invalid restaurantId.'),
  branchId: z.string().uuid('Invalid branchId.'),
  orderId: z.string().uuid('Invalid orderId.'),
});

export const listKitchenOrdersQuerySchema = z.object({
  status: z
    .enum(['PLACED', 'PREPARING', 'READY', 'DELIVERED', 'CANCELLED'])
    .optional(),
});

export const updateOrderStatusSchema = z.object({
  status: z.enum(['PREPARING', 'READY', 'DELIVERED', 'CANCELLED']),
  note: z.string().trim().max(300).optional(),
});
