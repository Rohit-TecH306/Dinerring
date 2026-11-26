import { getPrismaClient } from '../../config/prisma.js';
import { AppError } from '../../utils/app-error.js';
import { signAccessToken } from '../../utils/jwt.js';
import { verifyPassword } from '../../utils/password.js';
import {
  generateRefreshToken,
  generateTokenFamilyId,
  getRefreshTokenExpiry,
  hashRefreshToken,
} from '../../utils/refresh-token.js';

function formatUserProfile(user) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    status: user.status,
    assignments: user.assignments,
  };
}

/**
 * Authenticate staff credentials and issue an access JWT + rotatable refresh token.
 * @param {{ email: string, password: string }} credentials
 */
export async function loginStaff({ email, password }) {
  const prisma = getPrismaClient();

  const user = await prisma.user.findUnique({
    where: { email },
    include: {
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

  if (!user) {
    throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password.');
  }

  const isPasswordValid = await verifyPassword(password, user.passwordHash);
  if (!isPasswordValid) {
    throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password.');
  }

  if (user.status !== 'ACTIVE') {
    throw new AppError(403, 'ACCOUNT_DISABLED', 'Staff account is disabled.');
  }

  const rawRefreshToken = generateRefreshToken();
  const tokenHash = hashRefreshToken(rawRefreshToken);
  const familyId = generateTokenFamilyId();
  const expiresAt = getRefreshTokenExpiry();

  await prisma.staffRefreshToken.create({
    data: {
      userId: user.id,
      tokenHash,
      familyId,
      expiresAt,
    },
  });

  const accessToken = signAccessToken({ userId: user.id, email: user.email });

  return {
    accessToken,
    refreshToken: rawRefreshToken,
    user: formatUserProfile(user),
  };
}

/**
 * Rotate a valid refresh token. Revokes the entire token family if reuse is detected.
 * @param {string | undefined} rawRefreshToken
 */
export async function rotateRefreshToken(rawRefreshToken) {
  if (!rawRefreshToken) {
    throw new AppError(401, 'MISSING_REFRESH_TOKEN', 'Refresh token is required.');
  }

  const prisma = getPrismaClient();
  const tokenHash = hashRefreshToken(rawRefreshToken);

  const existing = await prisma.staffRefreshToken.findUnique({
    where: { tokenHash },
    include: {
      user: {
        include: {
          assignments: {
            select: {
              id: true,
              role: true,
              restaurantId: true,
              branchId: true,
            },
          },
        },
      },
    },
  });

  if (!existing) {
    throw new AppError(401, 'INVALID_REFRESH_TOKEN', 'Refresh token is invalid.');
  }

  // Reuse detection: if already used or revoked, invalidate the whole family.
  if (existing.usedAt !== null || existing.revokedAt !== null) {
    await prisma.staffRefreshToken.updateMany({
      where: {
        familyId: existing.familyId,
        revokedAt: null,
      },
      data: {
        revokedAt: new Date(),
      },
    });

    throw new AppError(
      401,
      'REFRESH_TOKEN_REUSED',
      'Refresh token reuse detected. Please log in again.'
    );
  }

  if (existing.expiresAt <= new Date()) {
    throw new AppError(401, 'REFRESH_TOKEN_EXPIRED', 'Refresh token has expired.');
  }

  if (existing.user.status !== 'ACTIVE') {
    throw new AppError(403, 'ACCOUNT_DISABLED', 'Staff account is disabled.');
  }

  const newRawRefreshToken = generateRefreshToken();
  const newTokenHash = hashRefreshToken(newRawRefreshToken);
  const newExpiresAt = getRefreshTokenExpiry();
  const now = new Date();

  await prisma.$transaction(async (tx) => {
    await tx.staffRefreshToken.update({
      where: { id: existing.id },
      data: { usedAt: now },
    });

    await tx.staffRefreshToken.create({
      data: {
        userId: existing.user.id,
        tokenHash: newTokenHash,
        familyId: existing.familyId,
        expiresAt: newExpiresAt,
      },
    });
  });

  const accessToken = signAccessToken({
    userId: existing.user.id,
    email: existing.user.email,
  });

  return {
    accessToken,
    refreshToken: newRawRefreshToken,
    user: formatUserProfile(existing.user),
  };
}

/**
 * Revoke the provided refresh token on logout.
 * @param {string | undefined} rawRefreshToken
 */
export async function logoutStaff(rawRefreshToken) {
  if (!rawRefreshToken) {
    return;
  }

  const prisma = getPrismaClient();
  const tokenHash = hashRefreshToken(rawRefreshToken);

  await prisma.staffRefreshToken.updateMany({
    where: {
      tokenHash,
      revokedAt: null,
    },
    data: {
      revokedAt: new Date(),
    },
  });
}
