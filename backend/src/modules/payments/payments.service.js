import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import { config } from '../../config/env.js';
import { getPrismaClient } from '../../config/prisma.js';
import { getRazorpayClient } from '../../config/razorpay.js';
import { emitBillPaid } from '../../realtime/socket.js';
import { AppError } from '../../utils/app-error.js';

const RAZORPAY_PROVIDER = 'razorpay';

function toPaise(decimalValue) {
  return Math.round(Number(decimalValue) * 100);
}

function verifyHmacHex(rawPayload, signatureHeader, secret, missingSecretCode) {
  if (!secret) {
    throw new AppError(
      500,
      missingSecretCode,
      'Webhook secret is not configured.'
    );
  }

  if (!signatureHeader || typeof signatureHeader !== 'string' || !rawPayload) {
    return false;
  }

  const expectedHex = createHmac('sha256', secret)
    .update(rawPayload)
    .digest('hex');

  const expectedBuf = Buffer.from(expectedHex, 'utf8');
  const providedBuf = Buffer.from(signatureHeader.trim(), 'utf8');

  if (expectedBuf.length !== providedBuf.length) {
    return false;
  }

  return timingSafeEqual(expectedBuf, providedBuf);
}

function assertIdempotencyScope(existing, { guest }) {
  if (
    existing.restaurantId !== guest.restaurantId ||
    existing.branchId !== guest.branchId ||
    existing.bill?.visitId !== guest.visitId ||
    existing.provider !== RAZORPAY_PROVIDER
  ) {
    throw new AppError(
      409,
      'IDEMPOTENCY_CONFLICT',
      'Idempotency key does not match this visit, branch, or payment provider.'
    );
  }
}

function buildInitiateResponse(payment, deduplicated) {
  return {
    payment,
    checkout: {
      keyId: config.razorpayKeyId,
      orderId: payment.providerReference,
      amountPaise: toPaise(payment.amount),
      currency: payment.currency,
    },
    deduplicated,
  };
}

export async function initiateGuestPayment({ guest, idempotencyKey }) {
  const prisma = getPrismaClient();
  const resolvedKey = idempotencyKey || randomUUID();

  const existingByKey = await prisma.payment.findUnique({
    where: { idempotencyKey: resolvedKey },
    include: { bill: { select: { visitId: true } } },
  });

  if (existingByKey) {
    assertIdempotencyScope(existingByKey, { guest });
    const { bill: _bill, ...payment } = existingByKey;
    return buildInitiateResponse(payment, true);
  }

  // Pre-validate bill and pending payments before calling Razorpay
  const precheckBill = await prisma.bill.findUnique({
    where: { visitId: guest.visitId },
  });

  if (!precheckBill) {
    throw new AppError(
      404,
      'BILL_NOT_FOUND',
      'Please issue the final bill before initiating payment.'
    );
  }

  if (precheckBill.status === 'PAID') {
    throw new AppError(409, 'BILL_ALREADY_PAID', 'This bill is already paid.');
  }

  if (precheckBill.status !== 'ISSUED') {
    throw new AppError(409, 'BILL_NOT_PAYABLE', 'This bill cannot be paid.');
  }

  const precheckPending = await prisma.payment.findFirst({
    where: {
      billId: precheckBill.id,
      status: 'PENDING',
    },
  });

  if (precheckPending) {
    throw new AppError(
      409,
      'PAYMENT_ALREADY_PENDING',
      'A payment attempt is already pending for this bill.'
    );
  }

  const razorpay = getRazorpayClient();
  let providerReference;
  try {
    const rpOrder = await razorpay.orders.create({
      amount: toPaise(precheckBill.totalAmount),
      currency: 'INR',
      receipt: precheckBill.id,
      notes: {
        restaurantId: guest.restaurantId,
        branchId: guest.branchId,
        visitId: guest.visitId,
        billId: precheckBill.id,
      },
    });
    providerReference = rpOrder.id;
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw new AppError(
      502,
      'RAZORPAY_ORDER_FAILED',
      'Failed to create payment order with Razorpay.'
    );
  }

  try {
    const payment = await prisma.$transaction(async (tx) => {
      const bill = await tx.bill.findUnique({
        where: { visitId: guest.visitId },
      });

      if (!bill || bill.status !== 'ISSUED') {
        throw new AppError(
          409,
          bill?.status === 'PAID' ? 'BILL_ALREADY_PAID' : 'BILL_NOT_PAYABLE',
          'Bill is no longer payable.'
        );
      }

      const pendingPayment = await tx.payment.findFirst({
        where: {
          billId: bill.id,
          status: 'PENDING',
        },
      });

      if (pendingPayment) {
        throw new AppError(
          409,
          'PAYMENT_ALREADY_PENDING',
          'A payment attempt is already pending for this bill.'
        );
      }

      return tx.payment.create({
        data: {
          billId: bill.id,
          restaurantId: guest.restaurantId,
          branchId: guest.branchId,
          provider: RAZORPAY_PROVIDER,
          providerReference,
          currency: 'INR',
          amount: bill.totalAmount,
          status: 'PENDING',
          idempotencyKey: resolvedKey,
        },
      });
    });

    return buildInitiateResponse(payment, false);
  } catch (error) {
    if (error && error.code === 'P2002') {
      const concurrentByKey = await prisma.payment.findUnique({
        where: { idempotencyKey: resolvedKey },
        include: { bill: { select: { visitId: true } } },
      });

      if (concurrentByKey) {
        assertIdempotencyScope(concurrentByKey, { guest });
        const { bill: _bill, ...payment } = concurrentByKey;
        return buildInitiateResponse(payment, true);
      }
    }

    throw error;
  }
}

export async function verifyRazorpayCheckout({
  guest,
  razorpayOrderId,
  razorpayPaymentId,
  razorpaySignature,
}) {
  if (!config.razorpayKeySecret) {
    throw new AppError(
      500,
      'RAZORPAY_NOT_CONFIGURED',
      'Razorpay API credentials are not configured.'
    );
  }

  const signaturePayload = `${razorpayOrderId}|${razorpayPaymentId}`;
  const isSignatureValid = verifyHmacHex(
    signaturePayload,
    razorpaySignature,
    config.razorpayKeySecret,
    'RAZORPAY_NOT_CONFIGURED'
  );

  if (!isSignatureValid) {
    throw new AppError(
      400,
      'INVALID_RAZORPAY_SIGNATURE',
      'Razorpay checkout signature verification failed.'
    );
  }

  const prisma = getPrismaClient();
  const payment = await prisma.payment.findFirst({
    where: {
      providerReference: razorpayOrderId,
      provider: RAZORPAY_PROVIDER,
      restaurantId: guest.restaurantId,
      branchId: guest.branchId,
    },
    include: {
      bill: true,
    },
  });

  if (!payment || payment.bill.visitId !== guest.visitId) {
    throw new AppError(404, 'PAYMENT_NOT_FOUND', 'Payment order not found for this visit.');
  }

  if (payment.status === 'SUCCEEDED') {
    if (payment.providerPaymentId === razorpayPaymentId) {
      return {
        deduplicated: true,
        payment,
        bill: payment.bill,
      };
    }

    throw new AppError(
      409,
      'PAYMENT_STATE_CONFLICT',
      'This order is already settled with a different payment ID.'
    );
  }

  if (payment.status !== 'PENDING') {
    throw new AppError(
      409,
      'PAYMENT_STATE_CONFLICT',
      `Cannot verify payment in terminal state ${payment.status}.`
    );
  }

  // Server-to-server confirmation with Razorpay API
  const razorpay = getRazorpayClient();
  let rpPayment;
  try {
    rpPayment = await razorpay.payments.fetch(razorpayPaymentId);
  } catch {
    throw new AppError(
      502,
      'RAZORPAY_FETCH_FAILED',
      'Unable to verify payment status with Razorpay.'
    );
  }

  if (
    rpPayment.order_id !== razorpayOrderId ||
    rpPayment.currency !== payment.currency ||
    Number(rpPayment.amount) !== toPaise(payment.amount)
  ) {
    throw new AppError(
      400,
      'PAYMENT_VERIFICATION_MISMATCH',
      'Razorpay payment details do not match this bill.'
    );
  }

  if (rpPayment.status !== 'captured') {
    throw new AppError(
      409,
      'PAYMENT_NOT_CAPTURED',
      `Razorpay payment status is ${rpPayment.status}, expected captured.`
    );
  }

  const eventId = `checkout:${razorpayPaymentId}`;

  const result = await prisma.$transaction(async (tx) => {
    try {
      await tx.paymentEvent.create({
        data: {
          paymentId: payment.id,
          providerEventId: eventId,
          eventType: 'checkout.verified',
          payload: { razorpayOrderId, razorpayPaymentId },
        },
      });
    } catch (error) {
      if (!(error && error.code === 'P2002')) {
        throw error;
      }
    }

    const paymentUpdate = await tx.payment.updateMany({
      where: {
        id: payment.id,
        status: 'PENDING',
      },
      data: {
        status: 'SUCCEEDED',
        providerPaymentId: razorpayPaymentId,
      },
    });

    if (paymentUpdate.count === 0) {
      const latest = await tx.payment.findUnique({
        where: { id: payment.id },
        include: { bill: true },
      });

      if (latest?.status === 'SUCCEEDED') {
        return { deduplicated: true, payment: latest, bill: latest.bill, newlyPaid: false };
      }

      throw new AppError(
        409,
        'PAYMENT_STATE_CONFLICT',
        'Payment state changed concurrently.'
      );
    }

    const billUpdate = await tx.bill.updateMany({
      where: {
        id: payment.billId,
        status: 'ISSUED',
      },
      data: {
        status: 'PAID',
        paidAt: new Date(),
      },
    });

    const [updatedPayment, updatedBill] = await Promise.all([
      tx.payment.findUnique({ where: { id: payment.id } }),
      tx.bill.findUnique({ where: { id: payment.billId } }),
    ]);

    return {
      deduplicated: false,
      payment: updatedPayment,
      bill: updatedBill,
      newlyPaid: billUpdate.count > 0,
    };
  });

  if (result.newlyPaid && result.bill) {
    emitBillPaid(result.bill);
  }

  return {
    deduplicated: result.deduplicated,
    payment: result.payment,
    bill: result.bill,
  };
}

export async function listGuestPayments({ visitId }) {
  const prisma = getPrismaClient();

  const bill = await prisma.bill.findUnique({
    where: { visitId },
    include: {
      payments: {
        orderBy: { createdAt: 'desc' },
      },
    },
  });

  return {
    billStatus: bill?.status || null,
    payments: bill?.payments || [],
  };
}

async function applyVerifiedWebhookOutcome({
  payment,
  providerEventId,
  eventType,
  payload,
  nextStatus,
  providerPaymentId,
}) {
  const prisma = getPrismaClient();

  try {
    const result = await prisma.$transaction(async (tx) => {
      const event = await tx.paymentEvent.create({
        data: {
          paymentId: payment.id,
          providerEventId,
          eventType,
          payload,
        },
      });

      let updatedBill = null;

      if (payment.status === 'PENDING') {
        const paymentUpdate = await tx.payment.updateMany({
          where: {
            id: payment.id,
            status: 'PENDING',
          },
          data: {
            status: nextStatus,
            ...(providerPaymentId ? { providerPaymentId } : {}),
          },
        });

        if (paymentUpdate.count === 0) {
          throw new AppError(
            409,
            'PAYMENT_STATE_CONFLICT',
            'Payment state changed concurrently.'
          );
        }

        if (nextStatus === 'SUCCEEDED') {
          const billUpdate = await tx.bill.updateMany({
            where: {
              id: payment.billId,
              status: 'ISSUED',
            },
            data: {
              status: 'PAID',
              paidAt: new Date(),
            },
          });

          if (billUpdate.count > 0) {
            updatedBill = await tx.bill.findUnique({
              where: { id: payment.billId },
            });
          }
        }
      }

      return { deduplicated: false, event, updatedBill };
    });

    if (result.updatedBill) {
      emitBillPaid(result.updatedBill);
    }

    return { deduplicated: result.deduplicated, event: result.event };
  } catch (error) {
    if (error && error.code === 'P2002') {
      const concurrentEvent = await prisma.paymentEvent.findUnique({
        where: { providerEventId },
      });
      if (concurrentEvent) {
        return { deduplicated: true, event: concurrentEvent };
      }
    }

    throw error;
  }
}

export async function processRazorpayWebhook({
  rawBody,
  signatureHeader,
  eventIdHeader,
  payload,
}) {
  const isSignatureValid = verifyHmacHex(
    rawBody,
    signatureHeader,
    config.razorpayWebhookSecret,
    'RAZORPAY_WEBHOOK_SECRET_NOT_CONFIGURED'
  );

  if (!isSignatureValid) {
    throw new AppError(
      401,
      'INVALID_WEBHOOK_SIGNATURE',
      'Invalid Razorpay webhook signature.'
    );
  }

  const eventType = payload?.event;
  if (!eventType || typeof eventType !== 'string') {
    throw new AppError(400, 'INVALID_WEBHOOK_PAYLOAD', 'Missing Razorpay event.');
  }

  if (
    eventType !== 'payment.captured' &&
    eventType !== 'order.paid' &&
    eventType !== 'payment.failed'
  ) {
    return { ignored: true, eventType };
  }

  const paymentEntity = payload?.payload?.payment?.entity || null;
  const orderEntity = payload?.payload?.order?.entity || null;

  const razorpayOrderId = paymentEntity?.order_id || orderEntity?.id;
  const razorpayPaymentId = paymentEntity?.id || null;
  const amountPaise = paymentEntity?.amount ?? orderEntity?.amount;
  const currency = paymentEntity?.currency ?? orderEntity?.currency;

  if (!razorpayOrderId) {
    throw new AppError(
      400,
      'INVALID_WEBHOOK_PAYLOAD',
      'Razorpay webhook payload is missing order reference.'
    );
  }

  const providerEventId =
    (typeof eventIdHeader === 'string' && eventIdHeader.trim()) ||
    `rzp:${eventType}:${razorpayPaymentId || razorpayOrderId}`;

  const prisma = getPrismaClient();

  const existingEvent = await prisma.paymentEvent.findUnique({
    where: { providerEventId },
  });

  if (existingEvent) {
    return { deduplicated: true, event: existingEvent };
  }

  const payment = await prisma.payment.findFirst({
    where: {
      providerReference: razorpayOrderId,
      provider: RAZORPAY_PROVIDER,
    },
  });

  if (!payment) {
    throw new AppError(404, 'PAYMENT_NOT_FOUND', 'Razorpay payment order not found.');
  }

  if (currency && currency !== payment.currency) {
    throw new AppError(
      400,
      'WEBHOOK_CURRENCY_MISMATCH',
      'Razorpay webhook currency does not match payment currency.'
    );
  }

  if (
    amountPaise !== undefined &&
    Number(amountPaise) !== toPaise(payment.amount)
  ) {
    throw new AppError(
      400,
      'WEBHOOK_AMOUNT_MISMATCH',
      'Razorpay webhook amount does not match payment amount.'
    );
  }

  const nextStatus =
    eventType === 'payment.failed' ? 'FAILED' : 'SUCCEEDED';

  if (payment.status !== 'PENDING' && payment.status !== nextStatus) {
    throw new AppError(
      409,
      'PAYMENT_STATE_CONFLICT',
      `Cannot apply ${eventType} to payment in terminal state ${payment.status}.`
    );
  }

  return applyVerifiedWebhookOutcome({
    payment,
    providerEventId,
    eventType,
    payload,
    nextStatus,
    providerPaymentId: nextStatus === 'SUCCEEDED' ? razorpayPaymentId : null,
  });
}
