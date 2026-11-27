import {
  createRestaurantWithManager,
  listBranches,
  listRestaurants,
  setBranchOrderingPaused,
  updateRestaurantStatus,
} from './restaurants.service.js';

export async function create(request, response) {
  const result = await createRestaurantWithManager(request.body);

  return response.status(201).json({
    success: true,
    data: result,
  });
}

export async function list(request, response) {
  const restaurants = await listRestaurants();

  return response.status(200).json({
    success: true,
    data: { restaurants },
  });
}

export async function updateStatus(request, response) {
  const { restaurantId } = request.validated.params;
  const { status } = request.body;

  const restaurant = await updateRestaurantStatus(restaurantId, status);

  return response.status(200).json({
    success: true,
    data: { restaurant },
  });
}

export async function listRestaurantBranches(request, response) {
  const { restaurantId } = request.validated.params;
  const branches = await listBranches(restaurantId);

  return response.status(200).json({
    success: true,
    data: { branches },
  });
}

export async function toggleOrderingPause(request, response) {
  const { restaurantId, branchId } = request.validated.params;
  const { orderingPaused } = request.body;

  const branch = await setBranchOrderingPaused({
    restaurantId,
    branchId,
    orderingPaused,
  });

  return response.status(200).json({
    success: true,
    data: { branch },
  });
}
