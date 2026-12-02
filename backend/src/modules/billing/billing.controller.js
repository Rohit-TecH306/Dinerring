import { getRunningBill, issueFinalBill } from './billing.service.js';

export async function getCurrentBillHandler(request, response) {
  const data = await getRunningBill({ guest: request.guest });

  return response.status(200).json({
    success: true,
    data,
  });
}

export async function issueBillHandler(request, response) {
  const bill = await issueFinalBill({ guest: request.guest });

  return response.status(201).json({
    success: true,
    data: { bill },
  });
}
