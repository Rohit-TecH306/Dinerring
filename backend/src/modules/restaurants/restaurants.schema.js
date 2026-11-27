import { z } from 'zod';

export const createRestaurantSchema = z.object({
  name: z.string().trim().min(2, 'Restaurant name is too short.').max(200),
  branch: z.object({
    name: z.string().trim().min(2, 'Branch name is too short.').max(200),
    timezone: z.string().trim().min(2, 'Timezone is required.').max(64),
    address: z.string().trim().max(500).optional(),
  }),
  manager: z.object({
    name: z.string().trim().min(2, 'Manager name is too short.').max(200),
    email: z.string().trim().toLowerCase().email('Must be a valid email address.'),
    password: z.string().min(8, 'Password must be at least 8 characters.'),
  }),
});

export const restaurantIdParamSchema = z.object({
  restaurantId: z.string().uuid('Invalid restaurantId.'),
});

export const branchScopeParamSchema = z.object({
  restaurantId: z.string().uuid('Invalid restaurantId.'),
  branchId: z.string().uuid('Invalid branchId.'),
});

export const updateRestaurantStatusSchema = z.object({
  status: z.enum(['PENDING', 'ACTIVE', 'SUSPENDED', 'ARCHIVED']),
});

export const updateOrderingPauseSchema = z.object({
  orderingPaused: z.boolean(),
});
