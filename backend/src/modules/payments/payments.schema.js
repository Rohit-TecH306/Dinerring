import { z } from 'zod';

export const initiatePaymentSchema = z.object({
  provider: z.string().trim().min(2).max(50).default('dinerring_pay'),
  idempotencyKey: z.string().trim().min(1).max(128).optional(),
});

export const paymentWebhookSchema = z.object({
  providerEventId: z.string().trim().min(1).max(128),
  eventType: z.enum(['payment.succeeded', 'payment.failed']),
  provider: z.string().trim().min(2).max(50).optional(),
  providerReference: z.string().trim().min(1).max(128),
  amount: z.number().positive().optional(),
  currency: z.literal('INR').optional(),
});
