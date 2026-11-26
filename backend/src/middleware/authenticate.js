import { getPrismaClient } from '../config/prisma.js';
import { AppError } from '../utils/app-error.js';
import { verifyAccessToken } from '../utils/jwt.js';

/**
 * Authenticate a staff request via Authorization: Bearer <accessToken>.
 * Attaches trusted identity and active assignments to request.auth.
 */
export async function authenticateStaff(request, response, next) {
  const authHeader = request.headers.authorization;

  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return next(
      new AppError(401, 'UNAUTHORIZED', 'Missing or invalid authorization header.')
    );
  }

  const token = authHeader.slice(7).trim();
  if (!token) {
    return next(
      new AppError(401, 'UNAUTHORIZED', 'Access token is required.')
    );
  }

  let claims;
  try {
    claims = verifyAccessToken(token);
  } catch {
    return next(
      new AppError(401, 'INVALID_TOKEN', 'Access token is invalid or expired.')
    );
  }

  const userId = claims.sub;
  if (!userId) {
    return next(
      new AppError(401, 'INVALID_TOKEN', 'Access token is missing subject.')
    );
  }

  const prisma = getPrismaClient();
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      name: true,
      email: true,
      status: true,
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
    return next(
      new AppError(401, 'UNAUTHORIZED', 'Staff account not found.')
    );
  }

  if (user.status !== 'ACTIVE') {
    return next(
      new AppError(403, 'ACCOUNT_DISABLED', 'Staff account is disabled.')
    );
  }

  request.auth = {
    userId: user.id,
    name: user.name,
    email: user.email,
    status: user.status,
    assignments: user.assignments,
  };

  return next();
}
