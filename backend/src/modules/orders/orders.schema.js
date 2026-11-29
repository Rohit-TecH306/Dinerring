import { z } from 'zod';

export const orderIdParamSchema = z.object({
  orderId: z.string().uuid('Invalid orderId.'),
});

export const createOrderSchema = z.object({
  idempotencyKey: z.string().trim().min(1).max(128).optional(),
  items: z
    .array(
      z.object({
        menuItemId: z.string().uuid('Invalid menuItemId.'),
        quantity: z.number().int().min(1, 'Quantity must be at least 1.').max(50),
        notes: z.string().trim().max(300).optional(),
      })
    )
    .min(1, 'Order must contain at least one item.')
    .max(50, 'Order cannot exceed 50 line items.'),
});

export const cancelOrderSchema = z.object({
  reason: z.string().trim().max(300).optional(),
});
