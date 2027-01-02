
import { z } from 'zod';

const objectIdSchema = z.string().regex(
  /^[a-fA-F0-9]{24}$/,
  'Invalid ID'
);

const categoryNameSchema = z.string()
  .trim()
  .min(1)
  .max(100);

const cloudinaryImageUrlSchema = (
  folder: 'restaurants' | 'menu-items'
) => z.string().url().refine((value) => {
  const url = new URL(value);
  return url.protocol === 'https:'
    && url.hostname === 'res.cloudinary.com'
    && url.pathname.includes(`/uni-delivery/${folder}/`);
}, 'Image URL must be a secure Cloudinary URL in the expected folder');

const cloudinaryPublicIdSchema = (
  folder: 'restaurants' | 'menu-items'
) => z.string().trim().min(1).max(255).refine((value) => (
  value.startsWith(`uni-delivery/${folder}/`)
    && /^[A-Za-z0-9_./-]+$/.test(value)
    && value.split('/').every(segment => segment !== '.' && segment !== '..')
), 'Invalid Cloudinary public ID');


// RESTAURANT SCHEMAS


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

  categories: z.array(categoryNameSchema)
    .refine(
      (items) => new Set(items).size === items.length,
      { message: 'Duplicate categories are not allowed' }
    )
    .default([]),

  imageUrl: cloudinaryImageUrlSchema('restaurants').optional(),
  imagePublicId: cloudinaryPublicIdSchema('restaurants').optional(),
  isActive: z.boolean().default(true),
  isOpen: z.boolean().default(false),
  sortOrder: z.number().int().nonnegative().default(0),
}).refine(
  data => data.imagePublicId === undefined || data.imageUrl !== undefined,
  {
    message: 'imageUrl is required when imagePublicId is provided',
    path: ['imagePublicId'],
  }
);

export const updateRestaurantSchema = z.strictObject({
  name: z.string().trim().min(1).max(100).optional(),
  phone: z.string().trim().min(1).max(20).optional(),
  address: z.string().trim().min(1).max(250).optional(),
  area: z.string().trim().min(1).max(100).optional(),
  imageUrl: cloudinaryImageUrlSchema('restaurants').nullable().optional(),
  imagePublicId: cloudinaryPublicIdSchema('restaurants').optional(),
  isActive: z.boolean().optional(),
  sortOrder: z.number().int().nonnegative().optional(),
}).refine(
  (data) => Object.keys(data).length > 0,
  {
    message: 'At least one field must be provided',
  }
).refine(
  data => data.imagePublicId === undefined || typeof data.imageUrl === 'string',
  {
    message: 'imageUrl is required when imagePublicId is provided',
    path: ['imagePublicId'],
  }
);

export const restaurantAvailabilitySchema = z.object({
  isOpen: z.boolean(),
});


// MENU ITEM SCHEMAS


export const menuItemParamsSchema = z.object({
  id: objectIdSchema,
  itemId: objectIdSchema,
});

export const createMenuItemSchema = z.object({
  name: z.string().trim().min(1).max(100),
  description: z.string().trim().max(500).optional(),
  category: categoryNameSchema,
  price: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
  imageUrl: cloudinaryImageUrlSchema('menu-items').optional(),
  imagePublicId: cloudinaryPublicIdSchema('menu-items').optional(),
  isAvailable: z.boolean().default(true),
}).refine(
  data => data.imagePublicId === undefined || data.imageUrl !== undefined,
  {
    message: 'imageUrl is required when imagePublicId is provided',
    path: ['imagePublicId'],
  }
);

export const updateMenuItemSchema = z.strictObject({
  name: z.string().trim().min(1).max(100).optional(),
  description: z.string().trim().max(500).optional(),
  category: categoryNameSchema.optional(),
  price: z.number().int().positive().max(Number.MAX_SAFE_INTEGER).optional(),
  imageUrl: cloudinaryImageUrlSchema('menu-items').nullable().optional(),
  imagePublicId: cloudinaryPublicIdSchema('menu-items').optional(),
  isAvailable: z.boolean().optional(),
}).refine(
  (data) => Object.keys(data).length > 0,
  {
    message: 'At least one field must be provided',
  }
).refine(
  data => data.imagePublicId === undefined || typeof data.imageUrl === 'string',
  {
    message: 'imageUrl is required when imagePublicId is provided',
    path: ['imagePublicId'],
  }
);

export const menuItemAvailabilitySchema = z.object({
  isAvailable: z.boolean(),
});


// CATEGORY MANAGEMENT SCHEMAS
export const categoryParamsSchema = z.object({
  id: objectIdSchema,
  category: categoryNameSchema,
});

export const createCategorySchema = z.object({
  name: categoryNameSchema,
});

export const updateCategorySchema = z.object({
  name: categoryNameSchema,
});


// INFERRED TYPES


export type RestaurantQuery = z.infer<
  typeof restaurantQuerySchema
>;

export type CreateRestaurantInput = z.infer<
  typeof createRestaurantSchema
>;

export type UpdateRestaurantInput = z.infer<
  typeof updateRestaurantSchema
>;

export type RestaurantAvailabilityInput = z.infer<
  typeof restaurantAvailabilitySchema
>;

export type CreateMenuItemInput = z.infer<
  typeof createMenuItemSchema
>;

export type UpdateMenuItemInput = z.infer<
  typeof updateMenuItemSchema
>;

export type MenuItemAvailabilityInput = z.infer<
  typeof menuItemAvailabilitySchema
>;

export type CreateCategoryInput = z.infer<
  typeof createCategorySchema
>;

export type UpdateCategoryInput = z.infer<
  typeof updateCategorySchema
>;
