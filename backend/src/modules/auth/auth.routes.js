import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { authenticateStaff } from '../../middleware/authenticate.js';
import { validate } from '../../middleware/validate.js';
import { login, logout, me, refresh } from './auth.controller.js';
import { loginSchema } from './auth.schema.js';

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: {
    success: false,
    error: {
      code: 'RATE_LIMITED',
      message: 'Too many authentication attempts. Please try again later.',
    },
  },
});

const authRouter = Router();

authRouter.post('/login', authLimiter, validate(loginSchema), login);
authRouter.post('/refresh', authLimiter, refresh);
authRouter.post('/logout', logout);
authRouter.get('/me', authenticateStaff, me);

export default authRouter;
