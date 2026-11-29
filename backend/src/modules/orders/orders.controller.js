import {
  cancelGuestOrder,
  createGuestOrder,
  getGuestOrderById,
  listGuestVisitOrders,
} from './orders.service.js';

export async function createOrderHandler(request, response) {
  const { order, deduplicated } = await createGuestOrder({
    guest: request.guest,
    items: request.body.items,
    idempotencyKey: request.body.idempotencyKey,
  });

  return response.status(deduplicated ? 200 : 201).json({
    success: true,
    data: {
      order,
      deduplicated,
    },
  });
}

export async function listOrdersHandler(request, response) {
  const orders = await listGuestVisitOrders(request.guest.visitId);

  return response.status(200).json({
    success: true,
    data: { orders },
  });
}

export async function getOrderHandler(request, response) {
  const { orderId } = request.validated.params;
  const order = await getGuestOrderById({
    visitId: request.guest.visitId,
    orderId,
  });

  return response.status(200).json({
    success: true,
    data: { order },
  });
}

export async function cancelOrderHandler(request, response) {
  const { orderId } = request.validated.params;
  const order = await cancelGuestOrder({
    guest: request.guest,
    orderId,
    reason: request.body?.reason,
  });

  return response.status(200).json({
    success: true,
    data: { order },
  });
}
