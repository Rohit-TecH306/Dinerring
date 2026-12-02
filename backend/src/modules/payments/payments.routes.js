import { Router } from 'express';
import { authenticateGuest } from '../../middleware/authenticate-guest.js';
import { validate } from '../../middleware/validate.js';
import {
  initiatePaymentHandler,
  listPaymentsHandler,
  paymentWebhookHandler,
} from './payments.controller.js';
import {
  initiatePaymentSchema,
  paymentWebhookSchema,
} from './payments.schema.js';

export const paymentsRouter = Router();

paymentsRouter.use(authenticateGuest);
paymentsRouter.post(
  '/initiate',
  validate(initiatePaymentSchema),
  initiatePaymentHandler
);
paymentsRouter.get('/', listPaymentsHandler);

export const paymentWebhookRouter = Router();

paymentWebhookRouter.post(
  '/',
  validate(paymentWebhookSchema),
  paymentWebhookHandler
);
