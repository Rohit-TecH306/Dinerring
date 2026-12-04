import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { authenticateGuest } from '../../middleware/authenticate-guest.js';
import { validate } from '../../middleware/validate.js';
import {
  createGameRoomHandler,
  getGameRoomHandler,
  getGamesCatalogHandler,
  getVisitLeaderboardHandler,
  joinGameRoomHandler,
  leaveGameRoomHandler,
  rematchGameRoomHandler,
  startGameHandler,
  submitGameActionHandler,
  toggleReadyHandler,
} from './games.controller.js';
import {
  createGameRoomSchema,
  joinGameRoomSchema,
  readyGameRoomSchema,
  rematchGameRoomSchema,
  roomIdParamSchema,
  submitGameActionSchema,
} from './games.schema.js';

const gamesLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 120,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: {
    success: false,
    error: {
      code: 'RATE_LIMITED',
      message: 'Too many game actions. Please slow down.',
    },
  },
});

const gamesRouter = Router();

gamesRouter.use(authenticateGuest);
gamesRouter.use(gamesLimiter);

gamesRouter.get('/catalog', getGamesCatalogHandler);
gamesRouter.get('/leaderboard', getVisitLeaderboardHandler);
gamesRouter.post('/rooms', validate(createGameRoomSchema), createGameRoomHandler);

gamesRouter.get(
  '/rooms/:roomId',
  validate(roomIdParamSchema, 'params'),
  getGameRoomHandler
);
gamesRouter.post(
  '/rooms/:roomId/join',
  validate(roomIdParamSchema, 'params'),
  validate(joinGameRoomSchema),
  joinGameRoomHandler
);
gamesRouter.post(
  '/rooms/:roomId/ready',
  validate(roomIdParamSchema, 'params'),
  validate(readyGameRoomSchema),
  toggleReadyHandler
);
gamesRouter.post(
  '/rooms/:roomId/start',
  validate(roomIdParamSchema, 'params'),
  startGameHandler
);
gamesRouter.post(
  '/rooms/:roomId/action',
  validate(roomIdParamSchema, 'params'),
  validate(submitGameActionSchema),
  submitGameActionHandler
);
gamesRouter.post(
  '/rooms/:roomId/rematch',
  validate(roomIdParamSchema, 'params'),
  validate(rematchGameRoomSchema),
  rematchGameRoomHandler
);
gamesRouter.post(
  '/rooms/:roomId/leave',
  validate(roomIdParamSchema, 'params'),
  leaveGameRoomHandler
);

export default gamesRouter;
