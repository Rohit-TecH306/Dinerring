import {
  createRestaurantStaff,
  listRestaurantStaff,
  updateRestaurantStaffStatus,
} from './staff.service.js';

export async function create(request, response) {
  const { restaurantId } = request.validated.params;
  const staff = await createRestaurantStaff({
    restaurantId,
    ...request.body,
  });

  return response.status(201).json({
    success: true,
    data: { staff },
  });
}

export async function list(request, response) {
  const { restaurantId } = request.validated.params;
  const staff = await listRestaurantStaff(restaurantId);

  return response.status(200).json({
    success: true,
    data: { staff },
  });
}

export async function updateStatus(request, response) {
  const { restaurantId, userId } = request.validated.params;
  const { status } = request.body;

  const staff = await updateRestaurantStaffStatus({
    restaurantId,
    userId,
    status,
    actorUserId: request.auth.userId,
  });

  return response.status(200).json({
    success: true,
    data: { staff },
  });
}
