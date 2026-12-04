import { AppError } from '../../../utils/app-error.js';
import { tableBattleHandler } from './handlers/table-battle.handler.js';
import { tableVibesHandler } from './handlers/table-vibes.handler.js';
import { connectFourHandler } from './handlers/connect-four.handler.js';

const GAME_HANDLERS = {
  TABLE_BATTLE: tableBattleHandler,
  TABLE_VIBES: tableVibesHandler,
  CONNECT_FOUR: connectFourHandler,
};

export function getGameHandler(gameType) {
  const handler = GAME_HANDLERS[gameType];
  if (!handler) {
    throw new AppError(400, 'UNSUPPORTED_GAME_TYPE', `Unsupported game type: ${gameType}`);
  }
  return handler;
}
