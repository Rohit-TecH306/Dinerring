import { getPrismaClient } from '../../config/prisma.js';
import { AppError } from '../../utils/app-error.js';

async function verifyBranch(prisma, restaurantId, branchId) {
  const branch = await prisma.branch.findFirst({
    where: {
      id: branchId,
      restaurantId,
    },
  });

  if (!branch) {
    throw new AppError(404, 'BRANCH_NOT_FOUND', 'Branch not found in this restaurant.');
  }

  return branch;
}

export async function createCategory({
  restaurantId,
  branchId,
  name,
  sortOrder = 0,
}) {
  const prisma = getPrismaClient();
  await verifyBranch(prisma, restaurantId, branchId);

  const existing = await prisma.menuCategory.findFirst({
    where: {
      branchId,
      name,
    },
  });

  if (existing) {
    throw new AppError(409, 'CATEGORY_EXISTS', 'A category with this name already exists in the branch.');
  }

  return prisma.menuCategory.create({
    data: {
      restaurantId,
      branchId,
      name,
      sortOrder,
    },
  });
}

export async function listStaffMenu({ restaurantId, branchId }) {
  const prisma = getPrismaClient();
  await verifyBranch(prisma, restaurantId, branchId);

  return prisma.menuCategory.findMany({
    where: {
      restaurantId,
      branchId,
    },
    orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    include: {
      items: {
        orderBy: { name: 'asc' },
      },
    },
  });
}

export async function createMenuItem({
  restaurantId,
  branchId,
  categoryId,
  name,
  description,
  price,
  imageUrl,
  isAvailable = true,
}) {
  const prisma = getPrismaClient();

  const category = await prisma.menuCategory.findFirst({
    where: {
      id: categoryId,
      branchId,
      restaurantId,
    },
  });

  if (!category) {
    throw new AppError(404, 'CATEGORY_NOT_FOUND', 'Menu category not found in this branch.');
  }

  return prisma.menuItem.create({
    data: {
      restaurantId,
      branchId,
      categoryId,
      name,
      description: description || null,
      price: Number(price.toFixed(2)),
      imageUrl: imageUrl || null,
      isAvailable,
    },
  });
}

export async function updateMenuItem({
  restaurantId,
  branchId,
  itemId,
  updates,
}) {
  const prisma = getPrismaClient();

  const existing = await prisma.menuItem.findFirst({
    where: {
      id: itemId,
      branchId,
      restaurantId,
    },
  });

  if (!existing) {
    throw new AppError(404, 'MENU_ITEM_NOT_FOUND', 'Menu item not found in this branch.');
  }

  if (updates.categoryId) {
    const category = await prisma.menuCategory.findFirst({
      where: {
        id: updates.categoryId,
        branchId,
        restaurantId,
      },
    });

    if (!category) {
      throw new AppError(404, 'CATEGORY_NOT_FOUND', 'Target menu category not found in this branch.');
    }
  }

  const data = { ...updates };
  if (data.price !== undefined) {
    data.price = Number(data.price.toFixed(2));
  }

  return prisma.menuItem.update({
    where: { id: existing.id },
    data,
  });
}

export async function setMenuItemAvailability({
  restaurantId,
  branchId,
  itemId,
  isAvailable,
}) {
  const prisma = getPrismaClient();

  const existing = await prisma.menuItem.findFirst({
    where: {
      id: itemId,
      branchId,
      restaurantId,
    },
  });

  if (!existing) {
    throw new AppError(404, 'MENU_ITEM_NOT_FOUND', 'Menu item not found in this branch.');
  }

  return prisma.menuItem.update({
    where: { id: existing.id },
    data: { isAvailable },
  });
}

export async function getPublishedGuestMenu({ restaurantId, branchId }) {
  const prisma = getPrismaClient();
  const branch = await verifyBranch(prisma, restaurantId, branchId);

  const categories = await prisma.menuCategory.findMany({
    where: {
      restaurantId,
      branchId,
      isActive: true,
    },
    orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    select: {
      id: true,
      name: true,
      sortOrder: true,
      items: {
        where: { isActive: true },
        orderBy: { name: 'asc' },
        select: {
          id: true,
          name: true,
          description: true,
          price: true,
          imageUrl: true,
          isAvailable: true,
        },
      },
    },
  });

  return {
    branch: {
      id: branch.id,
      name: branch.name,
      orderingPaused: branch.orderingPaused,
    },
    categories,
  };
}
