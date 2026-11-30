import { listKitchenOrders, transitionOrderStatus } from './kitchen.service.js';

export async function listOrdersHandler(request, response) {
  const { restaurantId, branchId } = request.validated.params;
  const { status } = request.validated.query;

  const orders = await listKitchenOrders({ restaurantId, branchId, status });

  return response.status(200).json({
    success: true,
    data: { orders },
  });
}

export async function updateOrderStatusHandler(request, response) {
  const { restaurantId, branchId, orderId } = request.validated.params;
  const { status, note } = request.body;

  const order = await transitionOrderStatus({
    restaurantId,
    branchId,
    orderId,
    toStatus: status,
    note,
    actorUserId: request.auth.userId,
    actorAssignments: request.auth.assignments,
  });

  return response.status(200).json({
    success: true,
    data: { order },
  });
}
