
import {
  Request,
  Response,
  RequestHandler,
} from 'express';

import {
  restaurantQuerySchema,
  restaurantIdSchema,
  createRestaurantSchema,
  updateRestaurantSchema,
  restaurantAvailabilitySchema,
  createMenuItemSchema,
  updateMenuItemSchema,
  menuItemParamsSchema,
  menuItemAvailabilitySchema,
  categoryParamsSchema,
  createCategorySchema,
  updateCategorySchema,
} from '@unideliver/shared';

import type { IUser } from '../../models/user.model';
import type { IRestaurant } from '../../models/restaurant.model';
import type { IMenuItem } from '../../models/menu-item.model';

import { AuditService } from '../audit/audit.service';

import * as restaurantService from './restaurant.service';

// ==========================================
// SHARED ERROR RESPONSES
// ==========================================

const errorResponse = (
  res: Response,
  status: number,
  code: string,
  message: string,
  details: unknown = null
) => {
  return res.status(status).json({
    error: {
      code,
      message,
      details,
    },
  });
};

const validationError = (
  res: Response,
  details: unknown
) => {
  return errorResponse(
    res,
    422,
    'VALIDATION_ERROR',
    'Invalid request data',
    details
  );
};

const notFound = (res: Response) => {
  return errorResponse(
    res,
    404,
    'NOT_FOUND',
    'Restaurant not found'
  );
};

const menuItemNotFound = (res: Response) => {
  return errorResponse(
    res,
    404,
    'NOT_FOUND',
    'Menu item not found'
  );
};

const invalidCategory = (res: Response) => {
  return errorResponse(
    res,
    422,
    'VALIDATION_ERROR',
    'Category does not belong to this restaurant'
  );
};

const categoryError = (
  res: Response,
  status: string
) => {

  switch (status) {

    case 'restaurant_not_found':
      return notFound(res);

    case 'category_not_found':
      return errorResponse(
        res,
        404,
        'NOT_FOUND',
        'Category not found'
      );

    case 'duplicate_category':
      return errorResponse(
        res,
        409,
        'CATEGORY_ALREADY_EXISTS',
        'Category already exists'
      );

    case 'category_in_use':
      return errorResponse(
        res,
        409,
        'CATEGORY_IN_USE',
        'Reassign menu items before renaming or deleting this category'
      );

    case 'category_conflict':
      return errorResponse(
        res,
        409,
        'CATEGORY_CONFLICT',
        'Categories have changed. Refresh and try again'
      );

    default:
      return errorResponse(
        res,
        500,
        'INTERNAL',
        'Unable to manage category'
      );
  }
};

// ==========================================
// HANDLER HELPERS
// ==========================================

// Forward asynchronous errors to errorHandler
const handle = (
  fn: (req: Request, res: Response) => Promise<unknown>
): RequestHandler => {

  return (req, res, next) => {
    void fn(req, res).catch(next);
  };
};

// Require an authenticated actor for audited operations.
// Admin role authorization remains in admin-restaurant.routes.ts.
const adminMutation = (
  fn: (
    req: Request,
    res: Response,
    actor: IUser
  ) => Promise<unknown>
): RequestHandler => {

  return handle(async (req, res) => {

    if (!req.user) {
      return errorResponse(
        res,
        401,
        'UNAUTHENTICATED',
        'Authentication required'
      );
    }

    return fn(req, res, req.user);
  });
};

// ==========================================
// AUDIT HELPERS
// ==========================================

// Select only relevant, non-secret fields
const restaurantSnapshot = (
  restaurant: Pick<
    IRestaurant,
    'name' |
    'phone' |
    'address' |
    'area' |
    'categories' |
    'imageUrl' |
    'imagePublicId' |
    'isActive' |
    'isOpen' |
    'sortOrder'
  >
): Record<string, unknown> => ({
  name: restaurant.name,
  phone: restaurant.phone,
  address: restaurant.address,
  area: restaurant.area,
  categories: [...restaurant.categories],
  imageUrl: restaurant.imageUrl,
  imagePublicId: restaurant.imagePublicId,
  isActive: restaurant.isActive,
  isOpen: restaurant.isOpen,
  sortOrder: restaurant.sortOrder,
});

const menuItemSnapshot = (
  item: Pick<
    IMenuItem,
    'restaurantId' |
    'name' |
    'description' |
    'category' |
    'price' |
    'imageUrl' |
    'imagePublicId' |
    'isAvailable'
  >
): Record<string, unknown> => ({
  restaurantId: String(item.restaurantId),
  name: item.name,
  description: item.description,
  category: item.category,
  price: item.price,
  imageUrl: item.imageUrl,
  imagePublicId: item.imagePublicId,
  isAvailable: item.isAvailable,
});

const recordAudit = async (
  req: Request,
  actor: IUser,
  action: string,
  entity: string,
  entityId: string,
  before?: Record<string, unknown>,
  after?: Record<string, unknown>
) => {

  await AuditService.record({
    actor,
    action,
    entity,
    entityId,
    before,
    after,
    ip: req.ip,
  });
};

// ==========================================
// CUSTOMER CATALOGUE CONTROLLERS
// ==========================================

export const getRestaurants = handle(
  async (req, res) => {

    const result =
      restaurantQuerySchema.safeParse(req.query);

    if (!result.success) {
      return validationError(res, result.error.issues);
    }

    const { page, limit } = result.data;

    const { restaurants, total } =
      await restaurantService.getRestaurants(result.data);

    return res.status(200).json({
      data: restaurants,
      meta: { page, limit, total },
    });
  }
);

export const getRestaurantById = handle(
  async (req, res) => {

    const result =
      restaurantIdSchema.safeParse(req.params);

    if (!result.success) {
      return validationError(res, result.error.issues);
    }

    const restaurant =
      await restaurantService.getRestaurantById(
        result.data.id
      );

    if (!restaurant) {
      return notFound(res);
    }

    return res.status(200).json({
      data: restaurant,
    });
  }
);

export const getRestaurantMenu = handle(
  async (req, res) => {

    const result =
      restaurantIdSchema.safeParse(req.params);

    if (!result.success) {
      return validationError(res, result.error.issues);
    }

    const menu =
      await restaurantService.getRestaurantMenu(
        result.data.id
      );

    if (menu === null) {
      return notFound(res);
    }

    return res.status(200).json({
      data: menu,
    });
  }
);

// ==========================================
// ADMIN RESTAURANT CRUD CONTROLLERS
// ==========================================

export const getAllRestaurants = handle(
  async (req, res) => {

    const result =
      restaurantQuerySchema.safeParse(req.query);

    if (!result.success) {
      return validationError(res, result.error.issues);
    }

    const { page, limit } = result.data;

    const { restaurants, total } =
      await restaurantService.getAllRestaurants(
        result.data
      );

    return res.status(200).json({
      data: restaurants,
      meta: { page, limit, total },
    });
  }
);

export const getAdminRestaurantById = handle(
  async (req, res) => {

    const result =
      restaurantIdSchema.safeParse(req.params);

    if (!result.success) {
      return validationError(res, result.error.issues);
    }

    const restaurant =
      await restaurantService.getAdminRestaurantById(
        result.data.id
      );

    if (!restaurant) {
      return notFound(res);
    }

    return res.status(200).json({
      data: restaurant,
    });
  }
);

// Create restaurant with audit logging
export const createRestaurant = adminMutation(
  async (req, res, actor) => {

    const result =
      createRestaurantSchema.safeParse(req.body);

    if (!result.success) {
      return validationError(res, result.error.issues);
    }

    const restaurant =
      await restaurantService.createRestaurant(
        result.data
      );

    await recordAudit(
      req,
      actor,
      'restaurant.create',
      'restaurant',
      String(restaurant._id),
      undefined,
      restaurantSnapshot(restaurant)
    );

    return res.status(201).json({
      data: restaurant,
    });
  }
);

// Update restaurant with audit logging
export const updateRestaurant = adminMutation(
  async (req, res, actor) => {

    const params =
      restaurantIdSchema.safeParse(req.params);

    const body =
      updateRestaurantSchema.safeParse(req.body);

    if (!params.success) {
      return validationError(res, params.error.issues);
    }

    if (!body.success) {
      return validationError(res, body.error.issues);
    }

    const id = params.data.id;

    const before =
      await restaurantService.getAdminRestaurantById(id);

    if (!before) {
      return notFound(res);
    }

    const restaurant =
      await restaurantService.updateRestaurant(
        id,
        body.data
      );

    if (!restaurant) {
      return notFound(res);
    }

    const action =
      !before.isActive && restaurant.isActive
        ? 'restaurant.reactivate'
        : before.isActive && !restaurant.isActive
          ? 'restaurant.deactivate'
          : 'restaurant.update';

    await recordAudit(
      req,
      actor,
      action,
      'restaurant',
      id,
      restaurantSnapshot(before),
      restaurantSnapshot(restaurant)
    );

    return res.status(200).json({
      data: restaurant,
    });
  }
);

// Soft deactivate restaurant with audit logging
export const deactivateRestaurant = adminMutation(
  async (req, res, actor) => {

    const params =
      restaurantIdSchema.safeParse(req.params);

    if (!params.success) {
      return validationError(res, params.error.issues);
    }

    const id = params.data.id;

    const before =
      await restaurantService.getAdminRestaurantById(id);

    if (!before) {
      return notFound(res);
    }

    const restaurant =
      await restaurantService.deactivateRestaurant(id);

    if (!restaurant) {
      return notFound(res);
    }

    await recordAudit(
      req,
      actor,
      'restaurant.deactivate',
      'restaurant',
      id,
      restaurantSnapshot(before),
      restaurantSnapshot(restaurant)
    );

    return res.status(200).json({
      data: restaurant,
      message: 'Restaurant deactivated successfully',
    });
  }
);

// Open/close restaurant with audit logging
export const updateAvailability = adminMutation(
  async (req, res, actor) => {

    const params =
      restaurantIdSchema.safeParse(req.params);

    const body =
      restaurantAvailabilitySchema.safeParse(req.body);

    if (!params.success) {
      return validationError(res, params.error.issues);
    }

    if (!body.success) {
      return validationError(res, body.error.issues);
    }

    const id = params.data.id;

    const before =
      await restaurantService.getAdminRestaurantById(id);

    if (!before) {
      return notFound(res);
    }

    const restaurant =
      await restaurantService.updateAvailability(
        id,
        body.data.isOpen
      );

    if (!restaurant) {
      return errorResponse(
        res,
        409,
        'RESTAURANT_UNAVAILABLE',
        'Inactive restaurant cannot be opened'
      );
    }

    await recordAudit(
      req,
      actor,
      'restaurant.availability.update',
      'restaurant',
      id,
      { isOpen: before.isOpen },
      { isOpen: restaurant.isOpen }
    );

    return res.status(200).json({
      data: restaurant,
    });
  }
);

// ==========================================
// ADMIN MENU ITEM CRUD CONTROLLERS
// ==========================================

export const getAllMenuItems = handle(
  async (req, res) => {

    const params =
      restaurantIdSchema.safeParse(req.params);

    if (!params.success) {
      return validationError(res, params.error.issues);
    }

    const items =
      await restaurantService.getAllMenuItems(
        params.data.id
      );

    if (items === null) {
      return notFound(res);
    }

    return res.status(200).json({
      data: items,
    });
  }
);

export const getMenuItemById = handle(
  async (req, res) => {

    const params =
      menuItemParamsSchema.safeParse(req.params);

    if (!params.success) {
      return validationError(res, params.error.issues);
    }

    const { id, itemId } = params.data;

    const item =
      await restaurantService.getMenuItemById(
        id,
        itemId
      );

    if (!item) {
      return menuItemNotFound(res);
    }

    return res.status(200).json({
      data: item,
    });
  }
);

// Create menu item with audit logging
export const createMenuItem = adminMutation(
  async (req, res, actor) => {

    const params =
      restaurantIdSchema.safeParse(req.params);

    const body =
      createMenuItemSchema.safeParse(req.body);

    if (!params.success) {
      return validationError(res, params.error.issues);
    }

    if (!body.success) {
      return validationError(res, body.error.issues);
    }

    const result =
      await restaurantService.createMenuItem(
        params.data.id,
        body.data
      );

    if (result.status === 'restaurant_not_found') {
      return notFound(res);
    }

    if (result.status === 'invalid_category') {
      return invalidCategory(res);
    }

    await recordAudit(
      req,
      actor,
      'menu_item.create',
      'menu_item',
      String(result.item._id),
      undefined,
      menuItemSnapshot(result.item)
    );

    return res.status(201).json({
      data: result.item,
    });
  }
);

// Update menu item with audit logging
export const updateMenuItem = adminMutation(
  async (req, res, actor) => {

    const params =
      menuItemParamsSchema.safeParse(req.params);

    const body =
      updateMenuItemSchema.safeParse(req.body);

    if (!params.success) {
      return validationError(res, params.error.issues);
    }

    if (!body.success) {
      return validationError(res, body.error.issues);
    }

    const { id, itemId } = params.data;

    const before =
      await restaurantService.getMenuItemById(
        id,
        itemId
      );

    if (!before) {
      return menuItemNotFound(res);
    }

    const result =
      await restaurantService.updateMenuItem(
        id,
        itemId,
        body.data
      );

    if (result.status === 'restaurant_not_found') {
      return notFound(res);
    }

    if (result.status === 'invalid_category') {
      return invalidCategory(res);
    }

    if (result.status === 'item_not_found') {
      return menuItemNotFound(res);
    }

    const action =
      before.price !== result.item.price
        ? 'menu_item.price.update'
        : 'menu_item.update';

    await recordAudit(
      req,
      actor,
      action,
      'menu_item',
      itemId,
      menuItemSnapshot(before),
      menuItemSnapshot(result.item)
    );

    return res.status(200).json({
      data: result.item,
    });
  }
);

// Soft deactivate menu item with audit logging
export const deactivateMenuItem = adminMutation(
  async (req, res, actor) => {

    const params =
      menuItemParamsSchema.safeParse(req.params);

    if (!params.success) {
      return validationError(res, params.error.issues);
    }

    const { id, itemId } = params.data;

    const before =
      await restaurantService.getMenuItemById(
        id,
        itemId
      );

    if (!before) {
      return menuItemNotFound(res);
    }

    const item =
      await restaurantService.deactivateMenuItem(
        id,
        itemId
      );

    if (!item) {
      return menuItemNotFound(res);
    }

    await recordAudit(
      req,
      actor,
      'menu_item.deactivate',
      'menu_item',
      itemId,
      menuItemSnapshot(before),
      menuItemSnapshot(item)
    );

    return res.status(200).json({
      data: item,
      message: 'Menu item deactivated successfully',
    });
  }
);

// Change menu availability with audit logging
export const updateMenuItemAvailability = adminMutation(
  async (req, res, actor) => {

    const params =
      menuItemParamsSchema.safeParse(req.params);

    const body =
      menuItemAvailabilitySchema.safeParse(req.body);

    if (!params.success) {
      return validationError(res, params.error.issues);
    }

    if (!body.success) {
      return validationError(res, body.error.issues);
    }

    const { id, itemId } = params.data;

    const before =
      await restaurantService.getMenuItemById(
        id,
        itemId
      );

    if (!before) {
      return menuItemNotFound(res);
    }

    const item =
      await restaurantService.updateMenuItemAvailability(
        id,
        itemId,
        body.data.isAvailable
      );

    if (!item) {
      return menuItemNotFound(res);
    }

    await recordAudit(
      req,
      actor,
      'menu_item.availability.update',
      'menu_item',
      itemId,
      {
        restaurantId: id,
        isAvailable: before.isAvailable,
      },
      {
        restaurantId: id,
        isAvailable: item.isAvailable,
      }
    );

    return res.status(200).json({
      data: item,
    });
  }
);

// ==========================================
// ADMIN CATEGORY MANAGEMENT CONTROLLERS
// ==========================================

export const getCategories = handle(
  async (req, res) => {

    const params =
      restaurantIdSchema.safeParse(req.params);

    if (!params.success) {
      return validationError(res, params.error.issues);
    }

    const categories =
      await restaurantService.getCategories(
        params.data.id
      );

    if (categories === null) {
      return notFound(res);
    }

    return res.status(200).json({
      data: categories,
    });
  }
);

// Add category with audit logging
export const addCategory = adminMutation(
  async (req, res, actor) => {

    const params =
      restaurantIdSchema.safeParse(req.params);

    const body =
      createCategorySchema.safeParse(req.body);

    if (!params.success) {
      return validationError(res, params.error.issues);
    }

    if (!body.success) {
      return validationError(res, body.error.issues);
    }

    const id = params.data.id;

    const before =
      await restaurantService.getCategories(id);

    if (before === null) {
      return notFound(res);
    }

    const result =
      await restaurantService.addCategory(
        id,
        body.data.name
      );

    if (result.status !== 'success') {
      return categoryError(res, result.status);
    }

    await recordAudit(
      req,
      actor,
      'category.create',
      'restaurant',
      id,
      {
        categories: before,
      },
      {
        addedCategory: body.data.name,
        categories: result.categories,
      }
    );

    return res.status(201).json({
      data: result.categories,
      message: 'Category added successfully',
    });
  }
);

// Rename category with audit logging
export const renameCategory = adminMutation(
  async (req, res, actor) => {

    const params =
      categoryParamsSchema.safeParse(req.params);

    const body =
      updateCategorySchema.safeParse(req.body);

    if (!params.success) {
      return validationError(res, params.error.issues);
    }

    if (!body.success) {
      return validationError(res, body.error.issues);
    }

    const { id, category } = params.data;

    const before =
      await restaurantService.getCategories(id);

    if (before === null) {
      return notFound(res);
    }

    const result =
      await restaurantService.renameCategory(
        id,
        category,
        body.data.name
      );

    if (result.status !== 'success') {
      return categoryError(res, result.status);
    }

    await recordAudit(
      req,
      actor,
      'category.update',
      'restaurant',
      id,
      {
        category,
        categories: before,
      },
      {
        category: body.data.name,
        categories: result.categories,
      }
    );

    return res.status(200).json({
      data: result.categories,
      message: 'Category renamed successfully',
    });
  }
);

// Delete category with audit logging
export const deleteCategory = adminMutation(
  async (req, res, actor) => {

    const params =
      categoryParamsSchema.safeParse(req.params);

    if (!params.success) {
      return validationError(res, params.error.issues);
    }

    const { id, category } = params.data;

    const before =
      await restaurantService.getCategories(id);

    if (before === null) {
      return notFound(res);
    }

    const result =
      await restaurantService.deleteCategory(
        id,
        category
      );

    if (result.status !== 'success') {
      return categoryError(res, result.status);
    }

    await recordAudit(
      req,
      actor,
      'category.delete',
      'restaurant',
      id,
      {
        category,
        categories: before,
      },
      {
        categories: result.categories,
      }
    );

    return res.status(200).json({
      data: result.categories,
      message: 'Category deleted successfully',
    });
  }
);
