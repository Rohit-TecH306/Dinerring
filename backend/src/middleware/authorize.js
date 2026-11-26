import { AppError } from '../utils/app-error.js';

/**
 * Require that the authenticated staff member holds at least one of the allowed roles.
 * Must run after authenticateStaff.
 * @param {...string} allowedRoles
 */
export function requireRole(...allowedRoles) {
  return function (request, response, next) {
    if (!request.auth) {
      return next(
        new AppError(401, 'UNAUTHORIZED', 'Authentication is required.')
      );
    }

    const hasRole = request.auth.assignments.some((assignment) =>
      allowedRoles.includes(assignment.role)
    );

    if (!hasRole) {
      return next(
        new AppError(
          403,
          'FORBIDDEN',
          'You do not have permission to perform this action.'
        )
      );
    }

    return next();
  };
}

/**
 * Enforce restaurant and optional branch tenant isolation using StaffAssignment.
 * Must run after authenticateStaff.
 * @param {{ restaurantParam?: string, branchParam?: string, allowPlatformAdmin?: boolean }} [options]
 */
export function requireTenantScope(options = {}) {
  const {
    restaurantParam = 'restaurantId',
    branchParam = 'branchId',
    allowPlatformAdmin = true,
  } = options;

  return function (request, response, next) {
    if (!request.auth) {
      return next(
        new AppError(401, 'UNAUTHORIZED', 'Authentication is required.')
      );
    }

    const isPlatformAdmin = request.auth.assignments.some(
      (assignment) => assignment.role === 'PLATFORM_ADMIN'
    );

    if (allowPlatformAdmin && isPlatformAdmin) {
      request.tenantScope = {
        isPlatformAdmin: true,
        restaurantId: null,
        branchId: null,
      };
      return next();
    }

    const restaurantId =
      request.params?.[restaurantParam] || request.body?.[restaurantParam];
    const branchId =
      request.params?.[branchParam] || request.body?.[branchParam];

    if (!restaurantId) {
      return next(
        new AppError(400, 'MISSING_TENANT_SCOPE', 'Restaurant scope is required.')
      );
    }

    const matchingAssignment = request.auth.assignments.find((assignment) => {
      if (assignment.restaurantId !== restaurantId) {
        return false;
      }

      if (branchId && assignment.branchId !== null) {
        return assignment.branchId === branchId;
      }

      return true;
    });

    if (!matchingAssignment) {
      return next(
        new AppError(
          403,
          'FORBIDDEN',
          'You do not have access to this restaurant or branch.'
        )
      );
    }

    request.tenantScope = {
      isPlatformAdmin: false,
      restaurantId,
      branchId: branchId || null,
      role: matchingAssignment.role,
    };

    return next();
  };
}
