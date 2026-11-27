import { getPrismaClient } from '../../config/prisma.js';
import { AppError } from '../../utils/app-error.js';
import { hashPassword } from '../../utils/password.js';

export async function createRestaurantWithManager({ name, branch, manager }) {
  const prisma = getPrismaClient();

  const existingUser = await prisma.user.findUnique({
    where: { email: manager.email },
  });

  if (existingUser) {
    throw new AppError(409, 'EMAIL_IN_USE', 'Manager email is already registered.');
  }

  const passwordHash = await hashPassword(manager.password);

  return prisma.$transaction(async (tx) => {
    const restaurant = await tx.restaurant.create({
      data: {
        name,
        status: 'ACTIVE',
      },
    });

    const createdBranch = await tx.branch.create({
      data: {
        restaurantId: restaurant.id,
        name: branch.name,
        timezone: branch.timezone,
        address: branch.address || null,
      },
    });

    const createdManager = await tx.user.create({
      data: {
        name: manager.name,
        email: manager.email,
        passwordHash,
        status: 'ACTIVE',
        assignments: {
          create: [
            {
              role: 'RESTAURANT_MANAGER',
              restaurantId: restaurant.id,
              branchId: createdBranch.id,
            },
          ],
        },
      },
      select: {
        id: true,
        name: true,
        email: true,
        status: true,
      },
    });

    return {
      restaurant,
      branch: createdBranch,
      manager: createdManager,
    };
  });
}

export async function listRestaurants() {
  const prisma = getPrismaClient();

  return prisma.restaurant.findMany({
    orderBy: { createdAt: 'desc' },
    include: {
      branches: {
        select: {
          id: true,
          name: true,
          timezone: true,
          status: true,
          orderingPaused: true,
        },
      },
    },
  });
}

export async function updateRestaurantStatus(restaurantId, status) {
  const prisma = getPrismaClient();

  const existing = await prisma.restaurant.findUnique({
    where: { id: restaurantId },
  });

  if (!existing) {
    throw new AppError(404, 'RESTAURANT_NOT_FOUND', 'Restaurant not found.');
  }

  return prisma.restaurant.update({
    where: { id: restaurantId },
    data: { status },
  });
}

export async function listBranches(restaurantId) {
  const prisma = getPrismaClient();

  const existing = await prisma.restaurant.findUnique({
    where: { id: restaurantId },
  });

  if (!existing) {
    throw new AppError(404, 'RESTAURANT_NOT_FOUND', 'Restaurant not found.');
  }

  return prisma.branch.findMany({
    where: { restaurantId },
    orderBy: { createdAt: 'asc' },
  });
}

export async function setBranchOrderingPaused({
  restaurantId,
  branchId,
  orderingPaused,
}) {
  const prisma = getPrismaClient();

  const branch = await prisma.branch.findFirst({
    where: {
      id: branchId,
      restaurantId,
    },
  });

  if (!branch) {
    throw new AppError(404, 'BRANCH_NOT_FOUND', 'Branch not found.');
  }

  return prisma.branch.update({
    where: { id: branch.id },
    data: { orderingPaused },
  });
}
