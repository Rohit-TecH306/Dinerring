import { Router } from 'express';
import { authenticateStaff } from '../../middleware/authenticate.js';
import { authenticateGuest } from '../../middleware/authenticate-guest.js';
import { requireRole, requireTenantScope } from '../../middleware/authorize.js';
import { validate } from '../../middleware/validate.js';
import {
  closeVisit,
  currentVisit,
  joinVisit,
  openVisit,
} from './visits.controller.js';
import {
  closeVisitBodySchema,
  closeVisitParamSchema,
  joinVisitSchema,
  openVisitParamSchema,
} from './visits.schema.js';

export const staffVisitsRouter = Router({ mergeParams: true });

staffVisitsRouter.post(
  '/tables/:tableId/visits',
  authenticateStaff,
  requireRole('PLATFORM_ADMIN', 'RESTAURANT_MANAGER', 'SERVICE_STAFF'),
  requireTenantScope(),
  validate(openVisitParamSchema, 'params'),
  openVisit
);

staffVisitsRouter.post(
  '/visits/:visitId/close',
  authenticateStaff,
  requireRole('PLATFORM_ADMIN', 'RESTAURANT_MANAGER', 'SERVICE_STAFF'),
  requireTenantScope(),
  validate(closeVisitParamSchema, 'params'),
  validate(closeVisitBodySchema),
  closeVisit
);

export const guestVisitsRouter = Router();

guestVisitsRouter.post('/join', validate(joinVisitSchema), joinVisit);
guestVisitsRouter.get('/current', authenticateGuest, currentVisit);
