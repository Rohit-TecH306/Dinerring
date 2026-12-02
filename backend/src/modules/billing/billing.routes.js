import { Router } from 'express';
import { authenticateGuest } from '../../middleware/authenticate-guest.js';
import {
  getCurrentBillHandler,
  issueBillHandler,
} from './billing.controller.js';

const billingRouter = Router();

billingRouter.use(authenticateGuest);
billingRouter.get('/current', getCurrentBillHandler);
billingRouter.post('/issue', issueBillHandler);

export default billingRouter;
