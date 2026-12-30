
import { Router } from 'express';
import * as restaurantController from './restaurant.controller';

const router = Router();

router.get(
  '/',
  restaurantController.getRestaurants
);

router.get(
  '/:id',
  restaurantController.getRestaurantById
);

router.get(
  '/:id/menu',
  restaurantController.getRestaurantMenu
);

export default router;
