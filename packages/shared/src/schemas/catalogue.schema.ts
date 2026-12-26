import { z } from 'zod';

const objectIdSchema = z.string().regex(
  /^[a-fA-F0-9]{24}$/,
  'Invalid ID'
);

export const restaurantQuerySchema = z.object({
  search: z.string().trim().max(100).optional(),
  category: z.string().trim().max(100).optional(),
  page: z.coerce.number().int().min(1).max(10000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const restaurantIdSchema = z.object({
  id: objectIdSchema,
});

export const createRestaurantSchema = z.object({
  name: z.string().trim().min(1).max(100),
  phone: z.string().trim().min(1).max(20),
  address: z.string().trim().min(1).max(250),
  area: z.string().trim().min(1).max(100),
  categories: z.array(
    z.string().trim().min(1).max(100)
  ).default([]),
  imageUrl: z.string().url().optional(),
  isActive: z.boolean().default(true),
  isOpen: z.boolean().default(false),
  sortOrder: z.number().int().nonnegative().default(0),
});

export const updateRestaurantSchema =
  createRestaurantSchema.partial();

export const createMenuItemSchema = z.object({
  name: z.string().trim().min(1).max(100),
  description: z.string().trim().max(500).optional(),
  category: z.string().trim().min(1).max(100),
  price: z.number().int().nonnegative(),
  imageUrl: z.string().url().optional(),
  isAvailable: z.boolean().default(true),
});

export const updateMenuItemSchema =
  createMenuItemSchema.partial();

export const restaurantAvailabilitySchema = z.object({
  isOpen: z.boolean(),
});

export type RestaurantQuery = z.infer<
  typeof restaurantQuerySchema
>;

export type CreateRestaurantInput = z.infer<
  typeof createRestaurantSchema
>;

export type CreateMenuItemInput = z.infer<
  typeof createMenuItemSchema
>;