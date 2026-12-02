import {
  initiateGuestPayment,
  listGuestPayments,
  processRazorpayWebhook,
  verifyRazorpayCheckout,
} from './payments.service.js';

export async function initiatePaymentHandler(request, response) {
  const result = await initiateGuestPayment({
    guest: request.guest,
    idempotencyKey: request.body?.idempotencyKey,
  });

  return response.status(result.deduplicated ? 200 : 201).json({
    success: true,
    data: result,
  });
}

export async function verifyRazorpayCheckoutHandler(request, response) {
  const result = await verifyRazorpayCheckout({
    guest: request.guest,
    razorpayOrderId: request.body.razorpay_order_id,
    razorpayPaymentId: request.body.razorpay_payment_id,
    razorpaySignature: request.body.razorpay_signature,
  });

  return response.status(200).json({
    success: true,
    data: result,
  });
}

export async function listPaymentsHandler(request, response) {
  const data = await listGuestPayments({ visitId: request.guest.visitId });

  return response.status(200).json({
    success: true,
    data,
  });
}

export async function razorpayWebhookHandler(request, response) {
  const signatureHeader = request.headers['x-razorpay-signature'];
  const eventIdHeader = request.headers['x-razorpay-event-id'];

  const result = await processRazorpayWebhook({
    rawBody: request.rawBody,
    signatureHeader,
    eventIdHeader,
    payload: request.body,
  });

  return response.status(200).json({
    success: true,
    data: result,
  });
}
