import { Router } from 'express';
import { authenticateStaff } from '../../middleware/authenticate.js';
import { requireRole, requireTenantScope } from '../../middleware/authorize.js';
import { validate } from '../../middleware/validate.js';
import {
  listOrdersHandler,
  updateOrderStatusHandler,
} from './kitchen.controller.js';
import {
  branchScopeParamSchema,
  kitchenOrderParamSchema,
  listKitchenOrdersQuerySchema,
  updateOrderStatusSchema,
} from './kitchen.schema.js';

const kitchenRouter = Router({ mergeParams: true });

kitchenRouter.get(
  '/orders',
  authenticateStaff,
  requireRole('PLATFORM_ADMIN', 'RESTAURANT_MANAGER', 'KITCHEN_STAFF', 'SERVICE_STAFF'),
  requireTenantScope(),
  validate(branchScopeParamSchema, 'params'),
  validate(listKitchenOrdersQuerySchema, 'query'),
  listOrdersHandler
);

kitchenRouter.patch(
  '/orders/:orderId/status',
  authenticateStaff,
  requireRole('PLATFORM_ADMIN', 'RESTAURANT_MANAGER', 'KITCHEN_STAFF', 'SERVICE_STAFF'),
  requireTenantScope(),
  validate(kitchenOrderParamSchema, 'params'),
  validate(updateOrderStatusSchema),
  updateOrderStatusHandler
);

export default kitchenRouter;
