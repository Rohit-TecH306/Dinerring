import { z } from 'zod';

export const restaurantParamSchema = z.object({
  restaurantId: z.string().uuid('Invalid restaurantId.'),
});

export const staffUserParamSchema = z.object({
  restaurantId: z.string().uuid('Invalid restaurantId.'),
  userId: z.string().uuid('Invalid userId.'),
});

export const createStaffSchema = z.object({
  name: z.string().trim().min(2, 'Staff name is too short.').max(200),
  email: z.string().trim().toLowerCase().email('Must be a valid email address.'),
  password: z.string().min(8, 'Password must be at least 8 characters.'),
  role: z.enum(['RESTAURANT_MANAGER', 'KITCHEN_STAFF', 'SERVICE_STAFF']),
  branchId: z.string().uuid('Invalid branchId.'),
});

export const updateStaffStatusSchema = z.object({
  status: z.enum(['ACTIVE', 'DISABLED']),
});
