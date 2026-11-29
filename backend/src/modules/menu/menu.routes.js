import { Router } from 'express';
import { authenticateStaff } from '../../middleware/authenticate.js';
import { authenticateGuest } from '../../middleware/authenticate-guest.js';
import { requireRole, requireTenantScope } from '../../middleware/authorize.js';
import { validate } from '../../middleware/validate.js';
import {
  createCategoryHandler,
  createItemHandler,
  getGuestMenuHandler,
  listStaffMenuHandler,
  updateAvailabilityHandler,
  updateItemHandler,
} from './menu.controller.js';
import {
  branchScopeParamSchema,
  createCategorySchema,
  createItemSchema,
  itemScopeParamSchema,
  updateAvailabilitySchema,
  updateItemSchema,
} from './menu.schema.js';

export const staffMenuRouter = Router({ mergeParams: true });

staffMenuRouter.post(
  '/categories',
  authenticateStaff,
  requireRole('PLATFORM_ADMIN', 'RESTAURANT_MANAGER'),
  requireTenantScope(),
  validate(branchScopeParamSchema, 'params'),
  validate(createCategorySchema),
  createCategoryHandler
);

staffMenuRouter.get(
  '/categories',
  authenticateStaff,
  requireRole('PLATFORM_ADMIN', 'RESTAURANT_MANAGER', 'KITCHEN_STAFF', 'SERVICE_STAFF'),
  requireTenantScope(),
  validate(branchScopeParamSchema, 'params'),
  listStaffMenuHandler
);

staffMenuRouter.post(
  '/items',
  authenticateStaff,
  requireRole('PLATFORM_ADMIN', 'RESTAURANT_MANAGER'),
  requireTenantScope(),
  validate(branchScopeParamSchema, 'params'),
  validate(createItemSchema),
  createItemHandler
);

staffMenuRouter.patch(
  '/items/:itemId',
  authenticateStaff,
  requireRole('PLATFORM_ADMIN', 'RESTAURANT_MANAGER'),
  requireTenantScope(),
  validate(itemScopeParamSchema, 'params'),
  validate(updateItemSchema),
  updateItemHandler
);

staffMenuRouter.patch(
  '/items/:itemId/availability',
  authenticateStaff,
  requireRole('PLATFORM_ADMIN', 'RESTAURANT_MANAGER', 'KITCHEN_STAFF'),
  requireTenantScope(),
  validate(itemScopeParamSchema, 'params'),
  validate(updateAvailabilitySchema),
  updateAvailabilityHandler
);

export const guestMenuRouter = Router();

guestMenuRouter.get('/', authenticateGuest, getGuestMenuHandler);
