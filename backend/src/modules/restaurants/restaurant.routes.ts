
import { Router } from 'express';
import { Role } from '@unideliver/shared';

import { authenticate } from '../../middleware/authenticate';
import { authorize } from '../../middleware/authorize';

import * as restaurantController from './restaurant.controller';

const router = Router();

// Admin-only access
router.use(
  authenticate,
  authorize(Role.ADMIN)
);

// ==========================================
// RESTAURANT MANAGEMENT ROUTES
// ==========================================

router.get(
  '/',
  restaurantController.getAllRestaurants
);

router.get(
  '/:id',
  restaurantController.getAdminRestaurantById
);

router.post(
  '/',
  restaurantController.createRestaurant
);

router.patch(
  '/:id/availability',
  restaurantController.updateAvailability
);

router.patch(
  '/:id',
  restaurantController.updateRestaurant
);

router.delete(
  '/:id',
  restaurantController.deactivateRestaurant
);

// ==========================================
// MENU ITEM MANAGEMENT ROUTES
// ==========================================

router.get(
  '/:id/menu-items',
  restaurantController.getAllMenuItems
);

router.get(
  '/:id/menu-items/:itemId',
  restaurantController.getMenuItemById
);

router.post(
  '/:id/menu-items',
  restaurantController.createMenuItem
);

router.patch(
  '/:id/menu-items/:itemId/availability',
  restaurantController.updateMenuItemAvailability
);

router.patch(
  '/:id/menu-items/:itemId',
  restaurantController.updateMenuItem
);

router.delete(
  '/:id/menu-items/:itemId',
  restaurantController.deactivateMenuItem
);

// ==========================================
// CATEGORY MANAGEMENT ROUTES
// ==========================================

router.get(
  '/:id/categories',
  restaurantController.getCategories
);

router.post(
  '/:id/categories',
  restaurantController.addCategory
);

router.patch(
  '/:id/categories/:category',
  restaurantController.renameCategory
);

router.delete(
  '/:id/categories/:category',
  restaurantController.deleteCategory
);

export default router;
