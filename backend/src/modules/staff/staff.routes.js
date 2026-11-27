import { Router } from 'express';
import { authenticateStaff } from '../../middleware/authenticate.js';
import { requireRole, requireTenantScope } from '../../middleware/authorize.js';
import { validate } from '../../middleware/validate.js';
import { create, list, updateStatus } from './staff.controller.js';
import {
  createStaffSchema,
  restaurantParamSchema,
  staffUserParamSchema,
  updateStaffStatusSchema,
} from './staff.schema.js';

const staffRouter = Router({ mergeParams: true });

staffRouter.post(
  '/',
  authenticateStaff,
  requireRole('PLATFORM_ADMIN', 'RESTAURANT_MANAGER'),
  requireTenantScope(),
  validate(restaurantParamSchema, 'params'),
  validate(createStaffSchema),
  create
);

staffRouter.get(
  '/',
  authenticateStaff,
  requireRole('PLATFORM_ADMIN', 'RESTAURANT_MANAGER'),
  requireTenantScope(),
  validate(restaurantParamSchema, 'params'),
  list
);

staffRouter.patch(
  '/:userId/status',
  authenticateStaff,
  requireRole('PLATFORM_ADMIN', 'RESTAURANT_MANAGER'),
  requireTenantScope(),
  validate(staffUserParamSchema, 'params'),
  validate(updateStaffStatusSchema),
  updateStatus
);

export default staffRouter;
