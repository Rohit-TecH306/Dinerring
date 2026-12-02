import { createHmac, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { config } from '../../config/env.js';
import { getPrismaClient } from '../../config/prisma.js';
import { emitBillPaid } from '../../realtime/socket.js';
import { AppError } from '../../utils/app-error.js';

function toPaise(decimalValue) {
  return Math.round(Number(decimalValue) * 100);
}

function verifyHmacSignature(rawBody, signatureHeader) {
  if (!config.paymentWebhookSecret) {
    throw new AppError(
      500,
      'WEBHOOK_SECRET_NOT_CONFIGURED',
      'Payment webhook secret is not configured.'
    );
  }

  if (!signatureHeader || typeof signatureHeader !== 'string' || !rawBody) {
    return false;
  }

  const expectedHex = createHmac('sha256', config.paymentWebhookSecret)
    .update(rawBody)
    .digest('hex');

  const expectedBuf = Buffer.from(expectedHex, 'utf8');
  const providedBuf = Buffer.from(signatureHeader.trim(), 'utf8');

  if (expectedBuf.length !== providedBuf.length) {
    return false;
  }

  return timingSafeEqual(expectedBuf, providedBuf);
}

function assertIdempotencyScope(existing, { guest, provider }) {
  if (
    existing.restaurantId !== guest.restaurantId ||
    existing.branchId !== guest.branchId ||
    existing.bill?.visitId !== guest.visitId ||
    existing.provider !== provider
  ) {
    throw new AppError(
      409,
      'IDEMPOTENCY_CONFLICT',
      'Idempotency key does not match this visit, branch, or payment provider.'
    );
  }
}

export async function initiateGuestPayment({ guest, provider, idempotencyKey }) {
  const prisma = getPrismaClient();
  const resolvedKey = idempotencyKey || randomUUID();

  const existingByKey = await prisma.payment.findUnique({
    where: { idempotencyKey: resolvedKey },
    include: { bill: { select: { visitId: true } } },
  });

  if (existingByKey) {
    assertIdempotencyScope(existingByKey, { guest, provider });
    const { bill: _bill, ...payment } = existingByKey;
    return { payment, deduplicated: true };
  }

  try {
    const payment = await prisma.$transaction(async (tx) => {
      const bill = await tx.bill.findUnique({
        where: { visitId: guest.visitId },
      });

      if (!bill) {
        throw new AppError(
          404,
          'BILL_NOT_FOUND',
          'Please issue the final bill before initiating payment.'
        );
      }

      if (bill.status === 'PAID') {
        throw new AppError(409, 'BILL_ALREADY_PAID', 'This bill is already paid.');
      }

      if (bill.status !== 'ISSUED') {
        throw new AppError(409, 'BILL_NOT_PAYABLE', 'This bill cannot be paid.');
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
          provider,
          providerReference: `pay_${randomBytes(12).toString('hex')}`,
          amount: bill.totalAmount,
          status: 'PENDING',
          idempotencyKey: resolvedKey,
        },
      });
    });

    return { payment, deduplicated: false };
  } catch (error) {
    if (error && error.code === 'P2002') {
      const concurrentByKey = await prisma.payment.findUnique({
        where: { idempotencyKey: resolvedKey },
        include: { bill: { select: { visitId: true } } },
      });

      if (concurrentByKey) {
        assertIdempotencyScope(concurrentByKey, { guest, provider });
        const { bill: _bill, ...payment } = concurrentByKey;
        return { payment, deduplicated: true };
      }
    }

    throw error;
  }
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

export async function processPaymentWebhook({
  rawBody,
  signatureHeader,
  payload,
}) {
  const isSignatureValid = verifyHmacSignature(rawBody, signatureHeader);
  if (!isSignatureValid) {
    throw new AppError(
      401,
      'INVALID_WEBHOOK_SIGNATURE',
      'Invalid webhook signature.'
    );
  }

  const prisma = getPrismaClient();

  const existingEvent = await prisma.paymentEvent.findUnique({
    where: { providerEventId: payload.providerEventId },
  });

  if (existingEvent) {
    return { deduplicated: true, event: existingEvent };
  }

  const payment = await prisma.payment.findUnique({
    where: { providerReference: payload.providerReference },
  });

  if (!payment) {
    throw new AppError(404, 'PAYMENT_NOT_FOUND', 'Payment reference not found.');
  }

  if (payload.provider && payload.provider !== payment.provider) {
    throw new AppError(
      400,
      'WEBHOOK_PROVIDER_MISMATCH',
      'Webhook provider does not match payment provider.'
    );
  }

  if (
    payload.amount !== undefined &&
    toPaise(payload.amount) !== toPaise(payment.amount)
  ) {
    throw new AppError(
      400,
      'WEBHOOK_AMOUNT_MISMATCH',
      'Webhook amount does not match payment amount.'
    );
  }

  const nextStatus =
    payload.eventType === 'payment.succeeded' ? 'SUCCEEDED' : 'FAILED';

  if (payment.status !== 'PENDING' && payment.status !== nextStatus) {
    throw new AppError(
      409,
      'PAYMENT_STATE_CONFLICT',
      `Cannot apply ${payload.eventType} to payment in terminal state ${payment.status}.`
    );
  }

  try {
    const result = await prisma.$transaction(async (tx) => {
      const event = await tx.paymentEvent.create({
        data: {
          paymentId: payment.id,
          providerEventId: payload.providerEventId,
          eventType: payload.eventType,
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
          data: { status: nextStatus },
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
        where: { providerEventId: payload.providerEventId },
      });
      if (concurrentEvent) {
        return { deduplicated: true, event: concurrentEvent };
      }
    }

    throw error;
  }
}
