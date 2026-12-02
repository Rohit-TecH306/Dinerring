import {
  initiateGuestPayment,
  listGuestPayments,
  processPaymentWebhook,
} from './payments.service.js';

export async function initiatePaymentHandler(request, response) {
  const { payment, deduplicated } = await initiateGuestPayment({
    guest: request.guest,
    provider: request.body.provider,
    idempotencyKey: request.body.idempotencyKey,
  });

  return response.status(deduplicated ? 200 : 201).json({
    success: true,
    data: {
      payment,
      deduplicated,
    },
  });
}

export async function listPaymentsHandler(request, response) {
  const data = await listGuestPayments({ visitId: request.guest.visitId });

  return response.status(200).json({
    success: true,
    data,
  });
}

export async function paymentWebhookHandler(request, response) {
  const signatureHeader = request.headers['x-webhook-signature'];
  const result = await processPaymentWebhook({
    rawBody: request.rawBody,
    signatureHeader,
    payload: request.body,
  });

  return response.status(200).json({
    success: true,
    data: result,
  });
}
