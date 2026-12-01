import { Router } from 'express';
import { authenticateStaff } from '../../middleware/authenticate.js';
import { authenticateGuest } from '../../middleware/authenticate-guest.js';
import { requireRole, requireTenantScope } from '../../middleware/authorize.js';
import { validate } from '../../middleware/validate.js';
import {
  claimRequestHandler,
  createGuestRequestHandler,
  listBranchRequestsHandler,
  listGuestRequestsHandler,
  resolveRequestHandler,
} from './service-requests.controller.js';
import {
  branchScopeParamSchema,
  createServiceRequestSchema,
  listServiceRequestsQuerySchema,
  serviceRequestParamSchema,
} from './service-requests.schema.js';

export const guestServiceRequestsRouter = Router();

guestServiceRequestsRouter.use(authenticateGuest);
guestServiceRequestsRouter.post(
  '/',
  validate(createServiceRequestSchema),
  createGuestRequestHandler
);
guestServiceRequestsRouter.get('/', listGuestRequestsHandler);

export const staffServiceRequestsRouter = Router({ mergeParams: true });

staffServiceRequestsRouter.get(
  '/',
  authenticateStaff,
  requireRole('PLATFORM_ADMIN', 'RESTAURANT_MANAGER', 'SERVICE_STAFF'),
  requireTenantScope(),
  validate(branchScopeParamSchema, 'params'),
  validate(listServiceRequestsQuerySchema, 'query'),
  listBranchRequestsHandler
);

staffServiceRequestsRouter.post(
  '/:requestId/claim',
  authenticateStaff,
  requireRole('PLATFORM_ADMIN', 'RESTAURANT_MANAGER', 'SERVICE_STAFF'),
  requireTenantScope(),
  validate(serviceRequestParamSchema, 'params'),
  claimRequestHandler
);

staffServiceRequestsRouter.post(
  '/:requestId/resolve',
  authenticateStaff,
  requireRole('PLATFORM_ADMIN', 'RESTAURANT_MANAGER', 'SERVICE_STAFF'),
  requireTenantScope(),
  validate(serviceRequestParamSchema, 'params'),
  resolveRequestHandler
);
