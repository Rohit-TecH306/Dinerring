import { getPrismaClient } from '../../config/prisma.js';
import { AppError } from '../../utils/app-error.js';
import { hashPassword } from '../../utils/password.js';

export async function createRestaurantStaff({
  restaurantId,
  name,
  email,
  password,
  role,
  branchId,
}) {
  const prisma = getPrismaClient();

  const branch = await prisma.branch.findFirst({
    where: {
      id: branchId,
      restaurantId,
    },
  });

  if (!branch) {
    throw new AppError(404, 'BRANCH_NOT_FOUND', 'Branch not found in this restaurant.');
  }

  const existingUser = await prisma.user.findUnique({
    where: { email },
  });

  if (existingUser) {
    throw new AppError(409, 'EMAIL_IN_USE', 'Email is already registered.');
  }

  const passwordHash = await hashPassword(password);

  return prisma.user.create({
    data: {
      name,
      email,
      passwordHash,
      status: 'ACTIVE',
      assignments: {
        create: [
          {
            role,
            restaurantId,
            branchId: branch.id,
          },
        ],
      },
    },
    select: {
      id: true,
      name: true,
      email: true,
      status: true,
      createdAt: true,
      assignments: {
        select: {
          id: true,
          role: true,
          restaurantId: true,
          branchId: true,
        },
      },
    },
  });
}

export async function listRestaurantStaff(restaurantId) {
  const prisma = getPrismaClient();

  const restaurant = await prisma.restaurant.findUnique({
    where: { id: restaurantId },
  });

  if (!restaurant) {
    throw new AppError(404, 'RESTAURANT_NOT_FOUND', 'Restaurant not found.');
  }

  return prisma.user.findMany({
    where: {
      assignments: {
        some: { restaurantId },
      },
    },
    orderBy: { createdAt: 'desc' },
    select: {
      id: true,
      name: true,
      email: true,
      status: true,
      createdAt: true,
      assignments: {
        where: { restaurantId },
        select: {
          id: true,
          role: true,
          restaurantId: true,
          branchId: true,
        },
      },
    },
  });
}

export async function updateRestaurantStaffStatus({
  restaurantId,
  userId,
  status,
  actorUserId,
}) {
  if (userId === actorUserId && status === 'DISABLED') {
    throw new AppError(
      400,
      'CANNOT_DISABLE_SELF',
      'You cannot disable your own account.'
    );
  }

  const prisma = getPrismaClient();

  const assignment = await prisma.staffAssignment.findFirst({
    where: {
      userId,
      restaurantId,
    },
  });

  if (!assignment) {
    throw new AppError(404, 'STAFF_NOT_FOUND', 'Staff member not found in this restaurant.');
  }

  return prisma.$transaction(async (tx) => {
    const updatedUser = await tx.user.update({
      where: { id: userId },
      data: { status },
      select: {
        id: true,
        name: true,
        email: true,
        status: true,
      },
    });

    if (status === 'DISABLED') {
      await tx.staffRefreshToken.updateMany({
        where: {
          userId,
          revokedAt: null,
        },
        data: {
          revokedAt: new Date(),
        },
      });
    }

    return updatedUser;
  });
}
