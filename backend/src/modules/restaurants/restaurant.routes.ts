import { Router } from 'express';
import * as restaurantController from './restaurant.controller';

const router = Router();

// Customer & public catalogue read routes (DIL-2 / SAR-3)
router.get('/', restaurantController.getRestaurants);
router.get('/:id', restaurantController.getRestaurantById);
router.get('/:id/menu', restaurantController.getRestaurantMenu);

export default router;
