import {
  createGameRoom,
  createRematchRoom,
  getGameRoomSnapshot,
  getGamesCatalog,
  getVisitLeaderboard,
  joinGameRoom,
  leaveGameRoom,
  startGame,
  submitGameAction,
  toggleReady,
} from './games.service.js';

export async function getGamesCatalogHandler(request, response) {
  const data = await getGamesCatalog({ guest: request.guest });
  return response.status(200).json({ success: true, data });
}

export async function createGameRoomHandler(request, response) {
  const result = await createGameRoom({
    guest: request.guest,
    ...request.body,
  });

  return response.status(result.deduplicated ? 200 : 201).json({
    success: true,
    data: result,
  });
}

export async function getGameRoomHandler(request, response) {
  const data = await getGameRoomSnapshot({
    guest: request.guest,
    roomId: request.params.roomId,
  });

  return response.status(200).json({ success: true, data });
}

export async function joinGameRoomHandler(request, response) {
  const data = await joinGameRoom({
    guest: request.guest,
    roomId: request.params.roomId,
    displayName: request.body.displayName,
  });

  return response.status(200).json({ success: true, data });
}

export async function toggleReadyHandler(request, response) {
  const data = await toggleReady({
    guest: request.guest,
    roomId: request.params.roomId,
    isReady: request.body.isReady,
  });

  return response.status(200).json({ success: true, data });
}

export async function startGameHandler(request, response) {
  const data = await startGame({
    guest: request.guest,
    roomId: request.params.roomId,
  });

  return response.status(200).json({ success: true, data });
}

export async function submitGameActionHandler(request, response) {
  const data = await submitGameAction({
    guest: request.guest,
    roomId: request.params.roomId,
    payload: request.body,
  });

  return response.status(200).json({ success: true, data });
}

export async function rematchGameRoomHandler(request, response) {
  const result = await createRematchRoom({
    guest: request.guest,
    roomId: request.params.roomId,
    idempotencyKey: request.body?.idempotencyKey,
  });

  return response.status(result.deduplicated ? 200 : 201).json({
    success: true,
    data: result,
  });
}

export async function leaveGameRoomHandler(request, response) {
  const data = await leaveGameRoom({
    guest: request.guest,
    roomId: request.params.roomId,
  });

  return response.status(200).json({ success: true, data });
}

export async function getVisitLeaderboardHandler(request, response) {
  const data = await getVisitLeaderboard({ guest: request.guest });
  return response.status(200).json({ success: true, data });
}
