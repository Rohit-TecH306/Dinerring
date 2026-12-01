import {
  claimServiceRequest,
  createGuestServiceRequest,
  listBranchServiceRequests,
  listGuestServiceRequests,
  resolveServiceRequest,
} from './service-requests.service.js';

export async function createGuestRequestHandler(request, response) {
  const serviceRequest = await createGuestServiceRequest({
    guest: request.guest,
    type: request.body.type,
    note: request.body.note,
  });

  return response.status(201).json({
    success: true,
    data: { serviceRequest },
  });
}

export async function listGuestRequestsHandler(request, response) {
  const serviceRequests = await listGuestServiceRequests(request.guest.visitId);

  return response.status(200).json({
    success: true,
    data: { serviceRequests },
  });
}

export async function listBranchRequestsHandler(request, response) {
  const { restaurantId, branchId } = request.validated.params;
  const { status } = request.validated.query;

  const serviceRequests = await listBranchServiceRequests({
    restaurantId,
    branchId,
    status,
  });

  return response.status(200).json({
    success: true,
    data: { serviceRequests },
  });
}

export async function claimRequestHandler(request, response) {
  const { restaurantId, branchId, requestId } = request.validated.params;
  const serviceRequest = await claimServiceRequest({
    restaurantId,
    branchId,
    requestId,
    actorUserId: request.auth.userId,
  });

  return response.status(200).json({
    success: true,
    data: { serviceRequest },
  });
}

export async function resolveRequestHandler(request, response) {
  const { restaurantId, branchId, requestId } = request.validated.params;
  const serviceRequest = await resolveServiceRequest({
    restaurantId,
    branchId,
    requestId,
    actorUserId: request.auth.userId,
    actorAssignments: request.auth.assignments,
  });

  return response.status(200).json({
    success: true,
    data: { serviceRequest },
  });
}
