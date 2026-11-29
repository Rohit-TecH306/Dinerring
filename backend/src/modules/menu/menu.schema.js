import { z } from 'zod';

export const branchScopeParamSchema = z.object({
  restaurantId: z.string().uuid('Invalid restaurantId.'),
  branchId: z.string().uuid('Invalid branchId.'),
});

export const itemScopeParamSchema = z.object({
  restaurantId: z.string().uuid('Invalid restaurantId.'),
  branchId: z.string().uuid('Invalid branchId.'),
  itemId: z.string().uuid('Invalid itemId.'),
});

export const createCategorySchema = z.object({
  name: z.string().trim().min(2, 'Category name is too short.').max(120),
  sortOrder: z.number().int().min(0).max(10000).optional(),
});

export const createItemSchema = z.object({
  categoryId: z.string().uuid('Invalid categoryId.'),
  name: z.string().trim().min(2, 'Item name is too short.').max(200),
  description: z.string().trim().max(1000).optional(),
  price: z.number().positive('Price must be greater than 0.').max(999999.99),
  imageUrl: z.string().trim().url('Must be a valid image URL.').optional(),
  isAvailable: z.boolean().optional(),
});

export const updateItemSchema = z
  .object({
    categoryId: z.string().uuid('Invalid categoryId.').optional(),
    name: z.string().trim().min(2, 'Item name is too short.').max(200).optional(),
    description: z.string().trim().max(1000).nullable().optional(),
    price: z.number().positive('Price must be greater than 0.').max(999999.99).optional(),
    imageUrl: z.string().trim().url('Must be a valid image URL.').nullable().optional(),
    isAvailable: z.boolean().optional(),
    isActive: z.boolean().optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided.',
  });

export const updateAvailabilitySchema = z.object({
  isAvailable: z.boolean(),
});
