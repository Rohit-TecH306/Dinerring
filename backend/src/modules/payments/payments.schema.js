import { z } from 'zod';

export const initiatePaymentSchema = z
  .object({
    idempotencyKey: z.string().trim().min(1).max(128).optional(),
  })
  .optional()
  .default({});

export const verifyRazorpayCheckoutSchema = z.object({
  razorpay_order_id: z.string().trim().min(1).max(128),
  razorpay_payment_id: z.string().trim().min(1).max(128),
  razorpay_signature: z.string().trim().min(1).max(256),
});
