import {
  Request,
  Response,
  NextFunction,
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
} from '@unideliver/shared';

import * as restaurantService
  from './restaurant.service';

// ==========================================
// SHARED ERROR RESPONSES
// ==========================================

const validationError = (
  res: Response,
  details: unknown
) => {
  return res.status(422).json({
    error: {
      code: 'VALIDATION_ERROR',
      message: 'Invalid request data',
      details,
    },
  });
};

const notFound = (res: Response) => {
  return res.status(404).json({
    error: {
      code: 'NOT_FOUND',
      message: 'Restaurant not found',
      details: null,
    },
  });
};

const menuItemNotFound = (res: Response) => {
  return res.status(404).json({
    error: {
      code: 'NOT_FOUND',
      message: 'Menu item not found',
      details: null,
    },
  });
};

const invalidCategory = (res: Response) => {
  return res.status(422).json({
    error: {
      code: 'VALIDATION_ERROR',
      message: 'Category does not belong to this restaurant',
      details: null,
    },
  });
};

// ==========================================
// CUSTOMER CATALOGUE CONTROLLERS
// ==========================================

// GET /restaurants
export const getRestaurants = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {

    const result =
      restaurantQuerySchema.safeParse(req.query);

    if (!result.success) {
      return validationError(
        res,
        result.error.issues
      );
    }

    const { page, limit } = result.data;

    const { restaurants, total } =
      await restaurantService.getRestaurants(
        result.data
      );

    return res.status(200).json({
      data: restaurants,
      meta: {
        page,
        limit,
        total,
      },
    });

  } catch (error) {
    next(error);
  }
};

// GET /restaurants/:id
export const getRestaurantById = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {

    const result =
      restaurantIdSchema.safeParse(req.params);

    if (!result.success) {
      return validationError(
        res,
        result.error.issues
      );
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

  } catch (error) {
    next(error);
  }
};

// GET /restaurants/:id/menu
export const getRestaurantMenu = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {

    const result =
      restaurantIdSchema.safeParse(req.params);

    if (!result.success) {
      return validationError(
        res,
        result.error.issues
      );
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

  } catch (error) {
    next(error);
  }
};

// ==========================================
// ADMIN RESTAURANT CRUD CONTROLLERS
// ==========================================

// GET /admin/restaurants
export const getAllRestaurants = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {

    const result =
      restaurantQuerySchema.safeParse(req.query);

    if (!result.success) {
      return validationError(
        res,
        result.error.issues
      );
    }

    const { page, limit } = result.data;

    const { restaurants, total } =
      await restaurantService.getAllRestaurants(
        result.data
      );

    return res.status(200).json({
      data: restaurants,
      meta: {
        page,
        limit,
        total,
      },
    });

  } catch (error) {
    next(error);
  }
};

// GET /admin/restaurants/:id
export const getAdminRestaurantById = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {

    const result =
      restaurantIdSchema.safeParse(req.params);

    if (!result.success) {
      return validationError(
        res,
        result.error.issues
      );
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

  } catch (error) {
    next(error);
  }
};

// POST /admin/restaurants
export const createRestaurant = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {

    const result =
      createRestaurantSchema.safeParse(req.body);

    if (!result.success) {
      return validationError(
        res,
        result.error.issues
      );
    }

    const restaurant =
      await restaurantService.createRestaurant(
        result.data
      );

    return res.status(201).json({
      data: restaurant,
    });

  } catch (error) {
    next(error);
  }
};

// PATCH /admin/restaurants/:id
export const updateRestaurant = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {

    const params =
      restaurantIdSchema.safeParse(req.params);

    const body =
      updateRestaurantSchema.safeParse(req.body);

    if (!params.success) {
      return validationError(
        res,
        params.error.issues
      );
    }

    if (!body.success) {
      return validationError(
        res,
        body.error.issues
      );
    }

    const restaurant =
      await restaurantService.updateRestaurant(
        params.data.id,
        body.data
      );

    if (!restaurant) {
      return notFound(res);
    }

    return res.status(200).json({
      data: restaurant,
    });

  } catch (error) {
    next(error);
  }
};

// DELETE /admin/restaurants/:id
export const deactivateRestaurant = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {

    const result =
      restaurantIdSchema.safeParse(req.params);

    if (!result.success) {
      return validationError(
        res,
        result.error.issues
      );
    }

    const restaurant =
      await restaurantService.deactivateRestaurant(
        result.data.id
      );

    if (!restaurant) {
      return notFound(res);
    }

    return res.status(200).json({
      data: restaurant,
      message: 'Restaurant deactivated successfully',
    });

  } catch (error) {
    next(error);
  }
};

// PATCH /admin/restaurants/:id/availability
export const updateAvailability = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {

    const params =
      restaurantIdSchema.safeParse(req.params);

    const body =
      restaurantAvailabilitySchema.safeParse(
        req.body
      );

    if (!params.success) {
      return validationError(
        res,
        params.error.issues
      );
    }

    if (!body.success) {
      return validationError(
        res,
        body.error.issues
      );
    }

    const restaurant =
      await restaurantService.updateAvailability(
        params.data.id,
        body.data.isOpen
      );

    if (!restaurant) {

      const existing =
        await restaurantService.getAdminRestaurantById(
          params.data.id
        );

      if (!existing) {
        return notFound(res);
      }

      return res.status(409).json({
        error: {
          code: 'RESTAURANT_UNAVAILABLE',
          message: 'Inactive restaurant cannot be opened',
          details: null,
        },
      });
    }

    return res.status(200).json({
      data: restaurant,
    });

  } catch (error) {
    next(error);
  }
};

// ==========================================
// ADMIN MENU ITEM CRUD CONTROLLERS
// ==========================================

// GET all menu items
export const getAllMenuItems = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {

    const params =
      restaurantIdSchema.safeParse(req.params);

    if (!params.success) {
      return validationError(
        res,
        params.error.issues
      );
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

  } catch (error) {
    next(error);
  }
};

// GET menu item by ID
export const getMenuItemById = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {

    const params =
      menuItemParamsSchema.safeParse(req.params);

    if (!params.success) {
      return validationError(
        res,
        params.error.issues
      );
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

  } catch (error) {
    next(error);
  }
};

// POST create menu item
export const createMenuItem = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {

    const params =
      restaurantIdSchema.safeParse(req.params);

    const body =
      createMenuItemSchema.safeParse(req.body);

    if (!params.success) {
      return validationError(
        res,
        params.error.issues
      );
    }

    if (!body.success) {
      return validationError(
        res,
        body.error.issues
      );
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

    return res.status(201).json({
      data: result.item,
    });

  } catch (error) {
    next(error);
  }
};

// PATCH update menu item
export const updateMenuItem = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {

    const params =
      menuItemParamsSchema.safeParse(req.params);

    const body =
      updateMenuItemSchema.safeParse(req.body);

    if (!params.success) {
      return validationError(
        res,
        params.error.issues
      );
    }

    if (!body.success) {
      return validationError(
        res,
        body.error.issues
      );
    }

    const { id, itemId } = params.data;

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

    return res.status(200).json({
      data: result.item,
    });

  } catch (error) {
    next(error);
  }
};

// DELETE soft deactivate menu item
export const deactivateMenuItem = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {

    const params =
      menuItemParamsSchema.safeParse(req.params);

    if (!params.success) {
      return validationError(
        res,
        params.error.issues
      );
    }

    const { id, itemId } = params.data;

    const item =
      await restaurantService.deactivateMenuItem(
        id,
        itemId
      );

    if (!item) {
      return menuItemNotFound(res);
    }

    return res.status(200).json({
      data: item,
      message: 'Menu item deactivated successfully',
    });

  } catch (error) {
    next(error);
  }
};

// PATCH menu item availability
export const updateMenuItemAvailability = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {

    const params =
      menuItemParamsSchema.safeParse(req.params);

    const body =
      menuItemAvailabilitySchema.safeParse(
        req.body
      );

    if (!params.success) {
      return validationError(
        res,
        params.error.issues
      );
    }

    if (!body.success) {
      return validationError(
        res,
        body.error.issues
      );
    }

    const { id, itemId } = params.data;

    const item =
      await restaurantService.updateMenuItemAvailability(
        id,
        itemId,
        body.data.isAvailable
      );

    if (!item) {
      return menuItemNotFound(res);
    }

    return res.status(200).json({
      data: item,
    });

  } catch (error) {
    next(error);
  }
};