import {
  createTable,
  listBranchTables,
  lookupTableByQrToken,
  rotateTableQr,
} from './tables.service.js';

export async function create(request, response) {
  const { restaurantId, branchId } = request.validated.params;
  const table = await createTable({
    restaurantId,
    branchId,
    ...request.body,
  });

  return response.status(201).json({
    success: true,
    data: { table },
  });
}

export async function list(request, response) {
  const { restaurantId, branchId } = request.validated.params;
  const tables = await listBranchTables({ restaurantId, branchId });

  return response.status(200).json({
    success: true,
    data: { tables },
  });
}

export async function rotateQr(request, response) {
  const { restaurantId, branchId, tableId } = request.validated.params;
  const table = await rotateTableQr({ restaurantId, branchId, tableId });

  return response.status(200).json({
    success: true,
    data: { table },
  });
}

export async function lookupByQr(request, response) {
  const { qrToken } = request.validated.params;
  const result = await lookupTableByQrToken(qrToken);

  return response.status(200).json({
    success: true,
    data: result,
  });
}
