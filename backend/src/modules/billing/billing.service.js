import { getPrismaClient } from '../../config/prisma.js';
import { AppError } from '../../utils/app-error.js';

function toPaise(decimalValue) {
  return Math.round(Number(decimalValue) * 100);
}

function toRupeesString(paise) {
  return (paise / 100).toFixed(2);
}

function calculateTotals({ orders, taxRatePercent, serviceChargePercent }) {
  const subtotalPaise = orders.reduce(
    (sum, order) => sum + toPaise(order.totalAmount),
    0
  );
  const taxPaise = Math.round((subtotalPaise * Number(taxRatePercent)) / 100);
  const serviceChargePaise = Math.round(
    (subtotalPaise * Number(serviceChargePercent)) / 100
  );
  const totalPaise = subtotalPaise + taxPaise + serviceChargePaise;

  return {
    subtotalAmount: toRupeesString(subtotalPaise),
    taxRatePercent: Number(taxRatePercent).toFixed(2),
    taxAmount: toRupeesString(taxPaise),
    serviceChargePercent: Number(serviceChargePercent).toFixed(2),
    serviceChargeAmount: toRupeesString(serviceChargePaise),
    totalAmount: toRupeesString(totalPaise),
  };
}

export async function getRunningBill({ guest }) {
  const prisma = getPrismaClient();

  const [branch, orders, existingBill] = await Promise.all([
    prisma.branch.findUnique({
      where: { id: guest.branchId },
      select: {
        id: true,
        name: true,
        taxRatePercent: true,
        serviceChargePercent: true,
      },
    }),
    prisma.order.findMany({
      where: {
        visitId: guest.visitId,
        status: { not: 'CANCELLED' },
      },
      orderBy: { createdAt: 'asc' },
      include: { items: true },
    }),
    prisma.bill.findUnique({
      where: { visitId: guest.visitId },
      include: {
        payments: {
          orderBy: { createdAt: 'desc' },
        },
      },
    }),
  ]);

  if (!branch) {
    throw new AppError(404, 'BRANCH_NOT_FOUND', 'Branch not found.');
  }

  const deliveredOrders = orders.filter((o) => o.status === 'DELIVERED');
  const pendingOrders = orders.filter((o) => o.status !== 'DELIVERED');

  const preview = calculateTotals({
    orders,
    taxRatePercent: branch.taxRatePercent,
    serviceChargePercent: branch.serviceChargePercent,
  });

  return {
    bill: existingBill,
    preview,
    ordersSummary: {
      totalOrders: orders.length,
      deliveredCount: deliveredOrders.length,
      pendingCount: pendingOrders.length,
      canIssueFinalBill: pendingOrders.length === 0 && orders.length > 0,
    },
    deliveredOrders,
    pendingOrders,
  };
}

export async function issueFinalBill({ guest }) {
  const prisma = getPrismaClient();

  try {
    return await prisma.$transaction(async (tx) => {
      const visit = await tx.tableVisit.findUnique({
        where: { id: guest.visitId },
        select: { status: true },
      });

      if (!visit || visit.status !== 'OPEN') {
        throw new AppError(403, 'VISIT_CLOSED', 'This table visit is closed.');
      }

      const existingBill = await tx.bill.findUnique({
        where: { visitId: guest.visitId },
      });

      if (existingBill && existingBill.status !== 'VOID') {
        return existingBill;
      }

      const [branch, orders] = await Promise.all([
        tx.branch.findUnique({
          where: { id: guest.branchId },
          select: { taxRatePercent: true, serviceChargePercent: true },
        }),
        tx.order.findMany({
          where: {
            visitId: guest.visitId,
            status: { not: 'CANCELLED' },
          },
        }),
      ]);

      if (!branch) {
        throw new AppError(404, 'BRANCH_NOT_FOUND', 'Branch not found.');
      }

      if (orders.length === 0) {
        throw new AppError(
          409,
          'NO_BILLABLE_ORDERS',
          'There are no active orders in this visit to bill.'
        );
      }

      const pendingOrders = orders.filter((o) => o.status !== 'DELIVERED');
      if (pendingOrders.length > 0) {
        throw new AppError(
          409,
          'PENDING_ORDERS_EXIST',
          'Cannot issue final bill while some orders are still pending delivery.'
        );
      }

      const totals = calculateTotals({
        orders,
        taxRatePercent: branch.taxRatePercent,
        serviceChargePercent: branch.serviceChargePercent,
      });

      if (existingBill && existingBill.status === 'VOID') {
        const reissued = await tx.bill.updateMany({
          where: { id: existingBill.id, status: 'VOID' },
          data: {
            status: 'ISSUED',
            issuedAt: new Date(),
            paidAt: null,
            ...totals,
          },
        });

        if (reissued.count === 0) {
          return tx.bill.findUnique({ where: { id: existingBill.id } });
        }

        return tx.bill.findUnique({ where: { id: existingBill.id } });
      }

      return tx.bill.create({
        data: {
          restaurantId: guest.restaurantId,
          branchId: guest.branchId,
          tableId: guest.tableId,
          visitId: guest.visitId,
          status: 'ISSUED',
          ...totals,
        },
      });
    });
  } catch (error) {
    if (error && error.code === 'P2002') {
      const concurrentBill = await prisma.bill.findUnique({
        where: { visitId: guest.visitId },
      });
      if (concurrentBill && concurrentBill.status !== 'VOID') {
        return concurrentBill;
      }
    }

    throw error;
  }
}
