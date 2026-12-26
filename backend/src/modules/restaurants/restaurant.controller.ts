import {
  Request,
  Response,
  NextFunction,
} from 'express';

import {
  restaurantQuerySchema,
  restaurantIdSchema,
} from '@unideliver/shared';

import * as restaurantService from './restaurant.service';

// GET /restaurants
export const getRestaurants = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    const result = restaurantQuerySchema.safeParse(req.query);

    if (!result.success) {
      return res.status(422).json({
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Invalid query parameters',
          details: result.error.issues,
        },
      });
    }

    const { page, limit } = result.data;

    const { restaurants, total } =
      await restaurantService.getRestaurants(result.data);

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
    const result = restaurantIdSchema.safeParse(req.params);

    if (!result.success) {
      return res.status(422).json({
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Invalid restaurant ID',
          details: result.error.issues,
        },
      });
    }

    const restaurant =
      await restaurantService.getRestaurantById(
        result.data.id
      );

    if (!restaurant) {
      return res.status(404).json({
        error: {
          code: 'NOT_FOUND',
          message: 'Restaurant not found',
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

// GET /restaurants/:id/menu
export const getRestaurantMenu = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    const result = restaurantIdSchema.safeParse(req.params);

    if (!result.success) {
      return res.status(422).json({
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Invalid restaurant ID',
          details: result.error.issues,
        },
      });
    }

    const menu =
      await restaurantService.getRestaurantMenu(
        result.data.id
      );

    if (menu === null) {
      return res.status(404).json({
        error: {
          code: 'NOT_FOUND',
          message: 'Restaurant not found',
        },
      });
    }

    return res.status(200).json({
      data: menu,
    });
  } catch (error) {
    next(error);
  }
};