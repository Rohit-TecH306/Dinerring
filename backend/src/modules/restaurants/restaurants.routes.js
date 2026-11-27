import { Router } from 'express';
import { authenticateStaff } from '../../middleware/authenticate.js';
import { requireRole, requireTenantScope } from '../../middleware/authorize.js';
import { validate } from '../../middleware/validate.js';
import {
  create,
  list,
  listRestaurantBranches,
  toggleOrderingPause,
  updateStatus,
} from './restaurants.controller.js';
import {
  branchScopeParamSchema,
  createRestaurantSchema,
  restaurantIdParamSchema,
  updateOrderingPauseSchema,
  updateRestaurantStatusSchema,
} from './restaurants.schema.js';

const restaurantsRouter = Router();

restaurantsRouter.post(
  '/',
  authenticateStaff,
  requireRole('PLATFORM_ADMIN'),
  validate(createRestaurantSchema),
  create
);

restaurantsRouter.get(
  '/',
  authenticateStaff,
  requireRole('PLATFORM_ADMIN'),
  list
);

restaurantsRouter.patch(
  '/:restaurantId/status',
  authenticateStaff,
  requireRole('PLATFORM_ADMIN'),
  validate(restaurantIdParamSchema, 'params'),
  validate(updateRestaurantStatusSchema),
  updateStatus
);

restaurantsRouter.get(
  '/:restaurantId/branches',
  authenticateStaff,
  requireRole('PLATFORM_ADMIN', 'RESTAURANT_MANAGER'),
  requireTenantScope(),
  validate(restaurantIdParamSchema, 'params'),
  listRestaurantBranches
);

restaurantsRouter.patch(
  '/:restaurantId/branches/:branchId/ordering-pause',
  authenticateStaff,
  requireRole('PLATFORM_ADMIN', 'RESTAURANT_MANAGER'),
  requireTenantScope(),
  validate(branchScopeParamSchema, 'params'),
  validate(updateOrderingPauseSchema),
  toggleOrderingPause
);

export default restaurantsRouter;
