import { Router } from 'express';
import { authenticateGuest } from '../../middleware/authenticate-guest.js';
import { validate } from '../../middleware/validate.js';
import {
  initiatePaymentHandler,
  listPaymentsHandler,
  razorpayWebhookHandler,
  verifyRazorpayCheckoutHandler,
} from './payments.controller.js';
import {
  initiatePaymentSchema,
  verifyRazorpayCheckoutSchema,
} from './payments.schema.js';

export const paymentsRouter = Router();

paymentsRouter.use(authenticateGuest);
paymentsRouter.post(
  '/initiate',
  validate(initiatePaymentSchema),
  initiatePaymentHandler
);
paymentsRouter.post(
  '/razorpay/verify',
  validate(verifyRazorpayCheckoutSchema),
  verifyRazorpayCheckoutHandler
);
paymentsRouter.get('/', listPaymentsHandler);

export const razorpayWebhookRouter = Router();

razorpayWebhookRouter.post('/', razorpayWebhookHandler);
