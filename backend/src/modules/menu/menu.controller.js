import {
  createCategory,
  createMenuItem,
  getPublishedGuestMenu,
  listStaffMenu,
  setMenuItemAvailability,
  updateMenuItem,
} from './menu.service.js';

export async function createCategoryHandler(request, response) {
  const { restaurantId, branchId } = request.validated.params;
  const category = await createCategory({
    restaurantId,
    branchId,
    ...request.body,
  });

  return response.status(201).json({
    success: true,
    data: { category },
  });
}

export async function listStaffMenuHandler(request, response) {
  const { restaurantId, branchId } = request.validated.params;
  const categories = await listStaffMenu({ restaurantId, branchId });

  return response.status(200).json({
    success: true,
    data: { categories },
  });
}

export async function createItemHandler(request, response) {
  const { restaurantId, branchId } = request.validated.params;
  const item = await createMenuItem({
    restaurantId,
    branchId,
    ...request.body,
  });

  return response.status(201).json({
    success: true,
    data: { item },
  });
}

export async function updateItemHandler(request, response) {
  const { restaurantId, branchId, itemId } = request.validated.params;
  const item = await updateMenuItem({
    restaurantId,
    branchId,
    itemId,
    updates: request.body,
  });

  return response.status(200).json({
    success: true,
    data: { item },
  });
}

export async function updateAvailabilityHandler(request, response) {
  const { restaurantId, branchId, itemId } = request.validated.params;
  const { isAvailable } = request.body;

  const item = await setMenuItemAvailability({
    restaurantId,
    branchId,
    itemId,
    isAvailable,
  });

  return response.status(200).json({
    success: true,
    data: { item },
  });
}

export async function getGuestMenuHandler(request, response) {
  const { restaurantId, branchId } = request.guest;
  const menu = await getPublishedGuestMenu({ restaurantId, branchId });

  return response.status(200).json({
    success: true,
    data: menu,
  });
}
