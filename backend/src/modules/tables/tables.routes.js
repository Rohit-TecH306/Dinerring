import { Router } from 'express';
import { authenticateStaff } from '../../middleware/authenticate.js';
import { requireRole, requireTenantScope } from '../../middleware/authorize.js';
import { validate } from '../../middleware/validate.js';
import {
  create,
  list,
  lookupByQr,
  rotateQr,
} from './tables.controller.js';
import {
  branchScopeParamSchema,
  createTableSchema,
  qrTokenParamSchema,
  tableScopeParamSchema,
} from './tables.schema.js';

export const tablesRouter = Router({ mergeParams: true });

tablesRouter.post(
  '/',
  authenticateStaff,
  requireRole('PLATFORM_ADMIN', 'RESTAURANT_MANAGER'),
  requireTenantScope(),
  validate(branchScopeParamSchema, 'params'),
  validate(createTableSchema),
  create
);

tablesRouter.get(
  '/',
  authenticateStaff,
  requireRole('PLATFORM_ADMIN', 'RESTAURANT_MANAGER', 'SERVICE_STAFF'),
  requireTenantScope(),
  validate(branchScopeParamSchema, 'params'),
  list
);

tablesRouter.post(
  '/:tableId/rotate-qr',
  authenticateStaff,
  requireRole('PLATFORM_ADMIN', 'RESTAURANT_MANAGER'),
  requireTenantScope(),
  validate(tableScopeParamSchema, 'params'),
  rotateQr
);

export const qrRouter = Router();

qrRouter.get(
  '/:qrToken',
  validate(qrTokenParamSchema, 'params'),
  lookupByQr
);
