import { Router } from 'express';
import { authenticateGuest } from '../../middleware/authenticate-guest.js';
import { validate } from '../../middleware/validate.js';
import {
  cancelOrderHandler,
  createOrderHandler,
  getOrderHandler,
  listOrdersHandler,
} from './orders.controller.js';
import {
  cancelOrderSchema,
  createOrderSchema,
  orderIdParamSchema,
} from './orders.schema.js';

const ordersRouter = Router();

ordersRouter.use(authenticateGuest);

ordersRouter.post('/', validate(createOrderSchema), createOrderHandler);
ordersRouter.get('/', listOrdersHandler);
ordersRouter.get('/:orderId', validate(orderIdParamSchema, 'params'), getOrderHandler);
ordersRouter.post(
  '/:orderId/cancel',
  validate(orderIdParamSchema, 'params'),
  validate(cancelOrderSchema),
  cancelOrderHandler
);

export default ordersRouter;
